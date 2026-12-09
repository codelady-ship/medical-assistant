package az.medassist.core.chronic;

import az.medassist.core.access.AccessPolicy;
import az.medassist.core.access.AccessPolicy.Basis;
import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.web.ConflictException;
import az.medassist.core.web.NotFoundException;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * #12 chronic-disease tracking templates (B203–B205). A template only says WHAT is tracked; readings are
 * ordinary observations (POST /patients/{id}/observations) with the existing data-entry checks. A template
 * never contains a clinical threshold and never produces a score: risk calculators (SCORE2, FINDRISC, KDIGO)
 * stay disabled until validated and approved in the #19 model registry.
 */
@Service
public class ChronicService {

    public record Metric(String code, String unit, String labelAz, String labelEn) {}
    public record Template(String key, String titleAz, String titleEn, List<Metric> metrics) {}
    public record Calculator(String key, String name, boolean enabled, String reason) {}
    public record Catalogue(List<Template> templates, List<Calculator> calculators) {}
    public record Latest(String code, String unit, BigDecimal value, OffsetDateTime at, boolean needsReview) {}
    public record Program(String template, OffsetDateTime enrolledAt, List<Latest> latest) {}

    static final Metric SYS = new Metric("systolic-bp", "mmHg", "Sistolik təzyiq", "Systolic pressure");
    static final Metric DIA = new Metric("diastolic-bp", "mmHg", "Diastolik təzyiq", "Diastolic pressure");
    static final Metric HR = new Metric("heart-rate", "/min", "Nəbz", "Heart rate");
    static final Metric WT = new Metric("body-weight", "kg", "Çəki", "Weight");
    static final Metric GLU = new Metric("blood-glucose", "mmol/L", "Qan şəkəri", "Blood glucose");

    static final Map<String, Template> TEMPLATES = new LinkedHashMap<>();
    static {
        TEMPLATES.put("hypertension", new Template("hypertension", "Hipertoniya", "Hypertension", List.of(SYS, DIA, HR, WT)));
        TEMPLATES.put("diabetes", new Template("diabetes", "Diabet", "Diabetes", List.of(GLU, WT)));
        TEMPLATES.put("cardiac", new Template("cardiac", "Ürək xəstəlikləri", "Cardiac", List.of(HR, SYS, DIA, WT)));
    }

    static final String NOT_VALIDATED = "Disabled: not validated for this population and not approved in the model registry (#19)";
    static final List<Calculator> CALCULATORS = List.of(
        new Calculator("SCORE2", "SCORE2 cardiovascular risk", false, NOT_VALIDATED),
        new Calculator("FINDRISC", "FINDRISC diabetes risk", false, NOT_VALIDATED),
        new Calculator("KDIGO", "KDIGO CKD risk category", false, NOT_VALIDATED));

    private final JdbcClient jdbc;
    private final AccessPolicy access;
    private final AuditLog audit;

    public ChronicService(JdbcClient jdbc, AccessPolicy access, AuditLog audit) {
        this.jdbc = jdbc;
        this.access = access;
        this.audit = audit;
    }

    public Catalogue catalogue() { return new Catalogue(List.copyOf(TEMPLATES.values()), CALCULATORS); }

    /** The patient or a treating clinician starts a template. */
    @Transactional
    public Program enroll(CurrentUser user, UUID patientId, String key) {
        if (!TEMPLATES.containsKey(key)) throw new IllegalArgumentException("Unknown template");
        Basis b = access.canWrite(user, patientId).orElseThrow(() -> deny(user, "enroll", patientId));
        int n = jdbc.sql("insert into chronic_program (patient_id, template_key, enrolled_by) values (?,?,?) on conflict do nothing")
            .params(patientId, key, user.id()).update();
        if (n == 0) throw new ConflictException("Already enrolled");
        audit.record(user, "enroll", "chronic_program", null, patientId, true, b.name() + "|" + key);
        return programs(patientId).stream().filter(p -> p.template().equals(key)).findFirst().orElseThrow();
    }

    @Transactional(readOnly = true)
    public List<Program> programs(CurrentUser user, UUID patientId) {
        Basis b = access.canRead(user, patientId, "vitals").orElseThrow(() -> deny(user, "view", patientId));
        audit.record(user, "view", "chronic_program", null, patientId, true, b.name());
        return programs(patientId);
    }

    /** Always refused while no calculator is validated — the refusal itself is audited. */
    public void riskScore(CurrentUser user, UUID patientId, String calculator) {
        Calculator c = CALCULATORS.stream().filter(x -> x.key().equals(calculator)).findFirst()
            .orElseThrow(() -> new IllegalArgumentException("Unknown calculator"));
        audit.record(user, "risk-score", "calculator", null, patientId, false, "NOT-VALIDATED|" + c.key());
        throw new ConflictException(c.reason());
    }

    private List<Program> programs(UUID patientId) {
        record Row(String key, OffsetDateTime at) {}
        List<Row> rows = jdbc.sql("select template_key, enrolled_at from chronic_program where patient_id = ? order by enrolled_at")
            .param(patientId).query((rs, i) -> new Row(rs.getString(1), rs.getObject(2, OffsetDateTime.class))).list();
        return rows.stream().map(r -> new Program(r.key(), r.at(), TEMPLATES.get(r.key()).metrics().stream()
            .map(m -> jdbc.sql("""
                    select value_num, unit, effective_at, needs_review from observation
                    where patient_id = ? and code = ? order by effective_at desc limit 1""")
                .params(patientId, m.code())
                .query((rs, i) -> new Latest(m.code(), rs.getString(2), rs.getBigDecimal(1), rs.getObject(3, OffsetDateTime.class), rs.getBoolean(4)))
                .optional().orElse(new Latest(m.code(), m.unit(), null, null, false)))
            .toList())).toList();
    }

    private RuntimeException deny(CurrentUser user, String action, UUID patientId) {
        audit.record(user, action, "chronic_program", null, patientId, false, "NONE");
        return new NotFoundException();
    }
}
