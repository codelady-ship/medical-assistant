package az.medassist.core.alerts;

import az.medassist.core.access.AccessPolicy;
import az.medassist.core.access.AccessPolicy.Basis;
import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.web.ConflictException;
import az.medassist.core.web.ForbiddenException;
import az.medassist.core.web.NotFoundException;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Patient-specific, versioned, clinician-approved alert rules and the alerts they raise (#8).
 * A rule is drafted by a treating clinician and becomes active only after a DIFFERENT treating
 * clinician approves it (four-eyes; DB constraint too). Approving a new version retires the old one.
 */
@Service
public class AlertService {

    public static final Set<String> METRICS = Set.of("pre_systolic", "post_systolic", "pre_diastolic", "post_diastolic",
        "pre_pulse", "post_pulse", "pre_weight_kg", "interdialytic_gain_kg");

    public record RuleInput(UUID ruleKey, String metric, String comparator, BigDecimal threshold, String severity,
                            String rationale, boolean demo) {}

    public record RuleView(UUID id, UUID ruleKey, int version, String metric, String comparator, BigDecimal threshold,
                           String severity, String rationale, boolean demo, String status, UUID createdBy,
                           OffsetDateTime createdAt, UUID approvedBy, OffsetDateTime approvedAt) {}

    public record AlertView(UUID id, String kind, UUID ruleId, Integer ruleVersion, String severity, String reason,
                            BigDecimal observedValue, String sourceType, UUID sourceId, String status,
                            OffsetDateTime createdAt, UUID acknowledgedBy, OffsetDateTime acknowledgedAt, String ackNote,
                            /** Always shown with an alert: it supports, never replaces, the clinician (A109). */
                            String disclaimer) {}

    public record Evaluation(int rulesEvaluated, List<UUID> skippedMissingData, List<AlertView> raised) {}

    static final String DISCLAIMER = "Xəbərdarlıqdır, diaqnoz deyil; qərar həkimindir / Warning only, not a diagnosis; the clinician decides";

    private final JdbcClient jdbc;
    private final AccessPolicy access;
    private final AuditLog audit;
    private final boolean demoRulesEnabled;
    private final ApplicationEventPublisher events;

    public AlertService(JdbcClient jdbc, AccessPolicy access, AuditLog audit,
                        @Value("${medassist.alerts.demo-rules-enabled:false}") boolean demoRulesEnabled,
                        ApplicationEventPublisher events) {
        this.jdbc = jdbc;
        this.access = access;
        this.audit = audit;
        this.demoRulesEnabled = demoRulesEnabled;
        this.events = events;
    }

    // ---- rules ---------------------------------------------------------------

    @Transactional(readOnly = true)
    public List<RuleView> rules(CurrentUser user, UUID patientId) {
        Basis b = read(user, patientId, "alert_rule");
        audit.record(user, "view", "alert_rule", null, patientId, true, b.name());
        return jdbc.sql("select * from alert_rule where patient_id = ? order by rule_key, version desc")
            .param(patientId).query(this::rule).list();
    }

    @Transactional
    public RuleView draft(CurrentUser user, UUID patientId, RuleInput in) {
        clinician(user, patientId, "draft");
        if (!METRICS.contains(in.metric())) throw new IllegalArgumentException("Unknown metric");
        if (!Set.of(">=", "<=").contains(in.comparator())) throw new IllegalArgumentException("Comparator must be >= or <=");
        if (!Set.of("low", "medium", "high", "critical").contains(in.severity())) throw new IllegalArgumentException("Unknown severity");
        UUID key = in.ruleKey() != null ? in.ruleKey() : UUID.randomUUID();
        int version = 1;
        if (in.ruleKey() != null) {
            Integer max = jdbc.sql("select max(version) from alert_rule where rule_key = ? and patient_id = ?")
                .params(key, patientId).query(Integer.class).single();
            if (max == null) throw new NotFoundException();
            version = max + 1;
        }
        UUID id = UUID.randomUUID();
        jdbc.sql("""
                insert into alert_rule (id, patient_id, rule_key, version, metric, comparator, threshold, severity,
                  rationale, demo, created_by) values (?,?,?,?,?,?,?,?,?,?,?)""")
            .params(id, patientId, key, version, in.metric(), in.comparator(), in.threshold(), in.severity(),
                in.rationale().strip(), in.demo(), user.id())
            .update();
        audit.record(user, "create", "alert_rule", id, patientId, true, Basis.TREATMENT_RELATIONSHIP.name());
        return getRule(id);
    }

    @Transactional
    public RuleView approve(CurrentUser user, UUID patientId, UUID ruleId) {
        clinician(user, patientId, "approve");
        RuleView r = ruleOf(patientId, ruleId);
        if (!"draft".equals(r.status())) throw new ConflictException("Only a draft can be approved");
        if (r.createdBy().equals(user.id())) {
            audit.record(user, "approve", "alert_rule", ruleId, patientId, false, "four-eyes");
            throw new ForbiddenException("A different clinician must approve this rule");
        }
        jdbc.sql("update alert_rule set status = 'retired', retired_at = now() where rule_key = ? and status = 'active'")
            .param(r.ruleKey()).update();
        jdbc.sql("update alert_rule set status = 'active', approved_by = ?, approved_at = now() where id = ?")
            .params(user.id(), ruleId).update();
        audit.record(user, "approve", "alert_rule", ruleId, patientId, true, Basis.TREATMENT_RELATIONSHIP.name());
        return getRule(ruleId);
    }

    @Transactional
    public RuleView retire(CurrentUser user, UUID patientId, UUID ruleId) {
        clinician(user, patientId, "retire");
        RuleView r = ruleOf(patientId, ruleId);
        if ("retired".equals(r.status())) throw new ConflictException("Already retired");
        jdbc.sql("update alert_rule set status = 'retired', retired_at = now() where id = ?").param(ruleId).update();
        audit.record(user, "retire", "alert_rule", ruleId, patientId, true, Basis.TREATMENT_RELATIONSHIP.name());
        return getRule(ruleId);
    }

    // ---- evaluation ----------------------------------------------------------

    /**
     * Evaluates a stored dialysis session against the patient's active rules and emergency symptoms.
     * Called by the dialysis module after the session is written (same transaction); idempotent.
     * After an edit only something new raises an alert: see {@link #alreadyAlerted}.
     */
    @Transactional
    public Evaluation evaluateDialysisSession(UUID sessionId) {
        Map<String, Object> s = jdbc.sql("select * from dialysis_session where id = ? for update").param(sessionId)
            .query((rs, i) -> sessionValues(rs)).single();
        UUID patientId = (UUID) s.get("patient_id");
        List<AlertEngine.Rule> rules = jdbc.sql("select * from alert_rule where patient_id = ? and status = 'active'")
            .param(patientId)
            .query((rs, i) -> new AlertEngine.Rule(rs.getObject("id", UUID.class), rs.getInt("version"),
                rs.getString("metric"), rs.getString("comparator"), rs.getBigDecimal("threshold"),
                rs.getString("severity"), rs.getBoolean("demo")))
            .list();
        @SuppressWarnings("unchecked")
        Map<String, BigDecimal> values = (Map<String, BigDecimal>) s.get("values");
        @SuppressWarnings("unchecked")
        List<String> symptoms = (List<String>) s.get("symptoms");
        AlertEngine.Result res = AlertEngine.evaluate(rules, values, symptoms, demoRulesEnabled);
        List<AlertView> raised = res.findings().stream().filter(f -> !alreadyAlerted(sessionId, f)).map(f -> {
            UUID id = UUID.randomUUID();
            int n = jdbc.sql("""
                    insert into clinical_alert (id, patient_id, kind, rule_id, rule_version, severity, reason,
                      observed_value, source_type, source_id) values (?,?,?,?,?,?,?,?,'dialysis_session',?)
                    on conflict do nothing""")
                .params(id, patientId, f.kind(), f.ruleId(), f.ruleVersion(), f.severity(), f.reason(), f.observed(),
                    sessionId)
                .update();
            if (n == 0) return null;
            events.publishEvent(new AlertRaised(id, patientId, f.kind(), f.severity(), f.reason()));
            return getAlert(id);
        }).filter(a -> a != null).toList();
        return new Evaluation(res.evaluated(), res.skippedMissingData(), raised);
    }

    /**
     * True when earlier alerts of this session (open or acknowledged) already cover the finding. A new emergency
     * symptom, or a value further past the threshold, gives a NEW open alert; the earlier one keeps its acknowledgement.
     * PROVISIONAL: the exact reopening rule (e.g. how much worse, or a symptom removed and entered again) waits for a clinician.
     */
    private boolean alreadyAlerted(UUID sessionId, AlertEngine.Finding f) {
        if ("emergency-symptom".equals(f.kind())) {
            Set<String> seen = new HashSet<>();
            jdbc.sql("select reason from clinical_alert where source_id = ? and kind = 'emergency-symptom'").param(sessionId)
                .query(String.class).list().forEach(r -> seen.addAll(AlertEngine.symptomsIn(r)));
            return seen.containsAll(AlertEngine.symptomsIn(f.reason()));
        }
        return jdbc.sql("""
                select count(*) from clinical_alert a join alert_rule r on r.id = a.rule_id
                where a.source_id = ? and a.rule_id = ?
                  and case r.comparator when '>=' then a.observed_value >= ? else a.observed_value <= ? end""")
            .params(sessionId, f.ruleId(), f.observed(), f.observed()).query(Integer.class).single() > 0;
    }

    // ---- alerts --------------------------------------------------------------

    @Transactional(readOnly = true)
    public List<AlertView> alerts(CurrentUser user, UUID patientId, String status) {
        Basis b = read(user, patientId, "clinical_alert");
        audit.record(user, "view", "clinical_alert", null, patientId, true, b.name());
        return jdbc.sql("""
                select * from clinical_alert where patient_id = ? and (cast(? as text) is null or status = ?)
                order by case severity when 'critical' then 0 when 'high' then 1 when 'medium' then 2 else 3 end,
                  created_at desc, id""")
            .params(patientId, status, status).query(this::alert).list();
    }

    /** Acknowledgement (B144): the treating clinician or the patient. Family members can view, not acknowledge. */
    @Transactional
    public AlertView acknowledge(CurrentUser user, UUID patientId, UUID alertId, String note) {
        Basis b = access.canWrite(user, patientId).orElseThrow(() -> {
            audit.record(user, "acknowledge", "clinical_alert", alertId, patientId, false, null);
            return new NotFoundException();
        });
        int n = jdbc.sql("""
                update clinical_alert set status = 'acknowledged', acknowledged_by = ?, acknowledged_at = now(), ack_note = ?
                where id = ? and patient_id = ? and status = 'open'""")
            .params(user.id(), note == null || note.isBlank() ? null : note.strip(), alertId, patientId).update();
        if (n == 0) {
            int exists = jdbc.sql("select count(*) from clinical_alert where id = ? and patient_id = ?")
                .params(alertId, patientId).query(Integer.class).single();
            if (exists == 0) throw new NotFoundException();
            throw new ConflictException("Already acknowledged");
        }
        audit.record(user, "acknowledge", "clinical_alert", alertId, patientId, true, b.name());
        return getAlert(alertId);
    }

    // ---- helpers -------------------------------------------------------------

    private Basis read(CurrentUser user, UUID patientId, String type) {
        return access.canRead(user, patientId, "alerts").orElseThrow(() -> {
            audit.record(user, "view", type, null, patientId, false, null);
            return new NotFoundException();
        });
    }

    /** Rules are a clinical decision: only a clinician with a treatment relationship (B155). */
    private void clinician(CurrentUser user, UUID patientId, String action) {
        Basis b = access.canWrite(user, patientId).orElse(null);
        if (b != Basis.TREATMENT_RELATIONSHIP) {
            audit.record(user, action, "alert_rule", null, patientId, false, null);
            throw new NotFoundException();
        }
    }

    private RuleView ruleOf(UUID patientId, UUID ruleId) {
        return jdbc.sql("select * from alert_rule where id = ? and patient_id = ?").params(ruleId, patientId)
            .query(this::rule).optional().orElseThrow(NotFoundException::new);
    }

    private RuleView getRule(UUID id) {
        return jdbc.sql("select * from alert_rule where id = ?").param(id).query(this::rule).single();
    }

    private AlertView getAlert(UUID id) {
        return jdbc.sql("select * from clinical_alert where id = ?").param(id).query(this::alert).single();
    }

    private Map<String, Object> sessionValues(ResultSet rs) throws SQLException {
        Map<String, BigDecimal> v = new HashMap<>();
        for (String c : List.of("pre_systolic", "post_systolic", "pre_diastolic", "post_diastolic", "pre_pulse", "post_pulse")) {
            Object o = rs.getObject(c);
            if (o != null) v.put(c, BigDecimal.valueOf(((Number) o).longValue()));
        }
        BigDecimal pre = rs.getBigDecimal("pre_weight_kg");
        if (pre != null) v.put("pre_weight_kg", pre);
        UUID patientId = rs.getObject("patient_id", UUID.class);
        // Interdialytic gain = this session's pre-weight − the previous session's post-weight (B136: not fluid removal).
        if (pre != null) {
            jdbc.sql("""
                    select post_weight_kg from dialysis_session
                    where patient_id = ? and id <> ? and post_weight_kg is not null
                      and (session_date, coalesce(started_at, session_date::timestamptz)) <
                          (?::date, coalesce(?::timestamptz, ?::date::timestamptz))
                    order by session_date desc, started_at desc nulls last limit 1""")
                .params(patientId, rs.getObject("id", UUID.class), rs.getObject("session_date"),
                    rs.getObject("started_at"), rs.getObject("session_date"))
                .query(BigDecimal.class).optional().ifPresent(prev -> v.put("interdialytic_gain_kg", pre.subtract(prev)));
        }
        Map<String, Object> out = new HashMap<>();
        out.put("patient_id", patientId);
        out.put("values", v);
        out.put("symptoms", Arrays.asList((String[]) rs.getArray("symptoms").getArray()));
        return out;
    }

    private RuleView rule(ResultSet rs, int i) throws SQLException {
        return new RuleView(rs.getObject("id", UUID.class), rs.getObject("rule_key", UUID.class), rs.getInt("version"),
            rs.getString("metric"), rs.getString("comparator"), rs.getBigDecimal("threshold"), rs.getString("severity"),
            rs.getString("rationale"), rs.getBoolean("demo"), rs.getString("status"),
            rs.getObject("created_by", UUID.class), rs.getObject("created_at", OffsetDateTime.class),
            rs.getObject("approved_by", UUID.class), rs.getObject("approved_at", OffsetDateTime.class));
    }

    private AlertView alert(ResultSet rs, int i) throws SQLException {
        return new AlertView(rs.getObject("id", UUID.class), rs.getString("kind"), rs.getObject("rule_id", UUID.class),
            (Integer) rs.getObject("rule_version"), rs.getString("severity"), rs.getString("reason"),
            rs.getBigDecimal("observed_value"), rs.getString("source_type"), rs.getObject("source_id", UUID.class),
            rs.getString("status"), rs.getObject("created_at", OffsetDateTime.class),
            rs.getObject("acknowledged_by", UUID.class), rs.getObject("acknowledged_at", OffsetDateTime.class),
            rs.getString("ack_note"), DISCLAIMER);
    }
}
