package az.medassist.core.dialysis;

import az.medassist.core.access.AccessPolicy;
import az.medassist.core.access.AccessPolicy.Basis;
import az.medassist.core.access.CurrentUser;
import az.medassist.core.alerts.AlertService;
import az.medassist.core.config.FeatureFlags;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.web.ConflictException;
import az.medassist.core.web.ForbiddenException;
import az.medassist.core.web.NotFoundException;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Manually entered dialysis sessions (B130–B136). This service only records what people enter or
 * what a MOCK import supplies; it never talks to, configures or controls a dialysis machine (B135).
 * Weight change is reported as weight change; fluid removal is only what was measured (B136).
 */
@Service
public class DialysisService {

    /** Units are fixed by the API so a value can never be read in the wrong unit. */
    public static final Map<String, String> UNITS = Map.of(
        "weight", "kg", "bloodPressure", "mmHg", "pulse", "/min", "duration", "min", "fluidRemoval", "mL");

    public record Entry(LocalDate date, OffsetDateTime startedAt, BigDecimal preWeightKg, BigDecimal postWeightKg,
                        Integer preSystolic, Integer preDiastolic, Integer postSystolic, Integer postDiastolic,
                        Integer prePulse, Integer postPulse, Integer measuredFluidRemovalMl, Integer durationMin,
                        List<String> symptoms, String notes) {}

    public record Session(UUID id, UUID patientId, LocalDate date, OffsetDateTime startedAt,
                          BigDecimal preWeightKg, BigDecimal postWeightKg,
                          /** Simple difference pre − post. NOT fluid removal (B136). */
                          BigDecimal weightChangeKg,
                          Integer preSystolic, Integer preDiastolic, Integer postSystolic, Integer postDiastolic,
                          Integer prePulse, Integer postPulse,
                          /** Only what was measured; null when not measured — never estimated. */
                          Integer measuredFluidRemovalMl,
                          Integer durationMin, List<String> symptoms, String notes,
                          String source, String verification, String deviceRef, UUID enteredBy,
                          OffsetDateTime enteredAt, OffsetDateTime updatedAt, int version, Map<String, String> units) {}

    public record HistoryEntry(String operation, OffsetDateTime changedAt, int version, Map<String, Object> previous) {}

    private final JdbcClient jdbc;
    private final AccessPolicy access;
    private final AuditLog audit;
    private final com.fasterxml.jackson.databind.ObjectMapper json;
    private final AlertService alerts;
    private final FeatureFlags flags;

    public DialysisService(JdbcClient jdbc, AccessPolicy access, AuditLog audit,
                           com.fasterxml.jackson.databind.ObjectMapper json, AlertService alerts, FeatureFlags flags) {
        this.jdbc = jdbc;
        this.access = access;
        this.audit = audit;
        this.json = json;
        this.alerts = alerts;
        this.flags = flags;
    }

    /** #8: every stored or changed session is checked against the patient's approved rules. */
    private void evaluate(UUID sessionId) {
        if (flags.isEnabled("clinical-alerts")) alerts.evaluateDialysisSession(sessionId);
    }

    @Transactional(readOnly = true)
    public List<Session> list(CurrentUser user, UUID patientId, LocalDate from, LocalDate to) {
        Basis basis = read(user, patientId);
        audit.record(user, "view", "dialysis_session", null, patientId, true, basis.name());
        return jdbc.sql("""
                select * from dialysis_session where patient_id = ?
                  and (cast(? as date) is null or session_date >= ?) and (cast(? as date) is null or session_date <= ?)
                order by session_date desc, started_at desc nulls last, id""")
            .params(patientId, from, from, to, to).query(this::session).list();
    }

    @Transactional
    public Session create(CurrentUser user, UUID patientId, Entry e) {
        Basis basis = write(user, patientId, null);
        Validation.check(e);
        boolean clinician = basis == Basis.TREATMENT_RELATIONSHIP;
        UUID id = UUID.randomUUID();
        // #68: centre staff entries are shown as "CENTRE" (AZ "mərkəz") and stay unverified until the treating team confirms.
        String source = clinician ? "CLINIC" : user.is("centre_staff") ? "CENTRE" : "PATIENT";
        insert(id, patientId, e, source, clinician ? "CLINICIAN_CONFIRMED" : "UNVERIFIED", null, user.id());
        audit.record(user, "create", "dialysis_session", id, patientId, true, basis.name(), centreSource(user));
        evaluate(id);
        return get(id);
    }

    /** Edits keep the previous row in record_history (trigger) and need the version the client saw. */
    @Transactional
    public Session update(CurrentUser user, UUID patientId, UUID sessionId, int expectedVersion, Entry e) {
        Session current = jdbc.sql("select * from dialysis_session where id = ? and patient_id = ?")
            .params(sessionId, patientId).query(this::session).optional().orElse(null);
        Basis basis = write(user, patientId, sessionId);
        if (current == null) throw new NotFoundException();
        // Patients and family may correct only their own, unverified entries; device and clinic
        // records are corrected by the treating team.
        if (basis != Basis.TREATMENT_RELATIONSHIP
            && (!user.id().equals(current.enteredBy()) || !"UNVERIFIED".equals(current.verification())
                || "DEVICE".equals(current.source()))) {
            audit.record(user, "update", "dialysis_session", sessionId, patientId, false, basis.name(), centreSource(user));
            throw new ForbiddenException("Only the treating team can change this session");
        }
        Validation.check(e);
        int n = jdbc.sql("""
                update dialysis_session set session_date = ?, started_at = ?, pre_weight_kg = ?, post_weight_kg = ?,
                  pre_systolic = ?, pre_diastolic = ?, post_systolic = ?, post_diastolic = ?, pre_pulse = ?, post_pulse = ?,
                  measured_fluid_removal_ml = ?, duration_min = ?, symptoms = ?, notes = ?
                where id = ? and version = ?""")
            .params(e.date(), e.startedAt(), e.preWeightKg(), e.postWeightKg(), e.preSystolic(), e.preDiastolic(),
                e.postSystolic(), e.postDiastolic(), e.prePulse(), e.postPulse(), e.measuredFluidRemovalMl(),
                e.durationMin(), symptoms(e), e.notes(), sessionId, expectedVersion)
            .update();
        if (n == 0) throw new ConflictException("The session was changed by someone else; reload it");
        audit.record(user, "update", "dialysis_session", sessionId, patientId, true, basis.name(), centreSource(user));
        evaluate(sessionId);
        return get(sessionId);
    }

    @Transactional(readOnly = true)
    public List<HistoryEntry> history(CurrentUser user, UUID patientId, UUID sessionId) {
        Basis basis = read(user, patientId);
        int exists = jdbc.sql("select count(*) from dialysis_session where id = ? and patient_id = ?")
            .params(sessionId, patientId).query(Integer.class).single();
        if (exists == 0) throw new NotFoundException();
        audit.record(user, "view", "dialysis_history", sessionId, patientId, true, basis.name());
        return jdbc.sql("""
                select operation, changed_at, old_row from record_history
                where table_name = 'dialysis_session' and record_id = ? order by id desc""")
            .param(sessionId)
            .query((rs, i) -> {
                Map<String, Object> old = readJson(rs.getString("old_row"));
                return new HistoryEntry(rs.getString("operation"), rs.getObject("changed_at", OffsetDateTime.class),
                    ((Number) old.getOrDefault("version", 0)).intValue(), old);
            })
            .list();
    }

    /**
     * MOCK device import (B134): synthetic readings in a fixed JSON shape, stored as source DEVICE,
     * unverified, tagged with a batch reference. There is no connection to any real device.
     */
    @Transactional
    public List<Session> mockImport(CurrentUser user, UUID patientId, String batchLabel, List<Entry> entries) {
        Basis basis = access.canWrite(user, patientId).orElseThrow(() -> {
            audit.record(user, "import", "dialysis_session", null, patientId, false, null, centreSource(user));
            return new NotFoundException();
        });
        if (entries.isEmpty() || entries.size() > 50) throw new IllegalArgumentException("1–50 sessions per import");
        entries.forEach(Validation::check);
        String ref = "mock:" + batchLabel;
        List<UUID> ids = entries.stream().map(e -> {
            UUID id = UUID.randomUUID();
            insert(id, patientId, e, "DEVICE", "UNVERIFIED", ref, user.id());
            evaluate(id);
            return id;
        }).toList();
        audit.record(user, "import", "dialysis_session", null, patientId, true, basis.name());
        return ids.stream().map(this::get).toList();
    }

    // ---- helpers -------------------------------------------------------------

    private Basis read(CurrentUser user, UUID patientId) {
        return access.canRead(user, patientId, "dialysis").orElseThrow(() -> {
            audit.record(user, "view", "dialysis_session", null, patientId, false, null);
            return new NotFoundException();
        });
    }

    private Basis write(CurrentUser user, UUID patientId, UUID sessionId) {
        return access.canWriteFor(user, patientId, "dialysis-entry").orElseThrow(() -> {
            audit.record(user, sessionId == null ? "create" : "update", "dialysis_session", sessionId, patientId, false, null,
                centreSource(user));
            return new NotFoundException();
        });
    }

    /** #68: the audit/entry source of a centre-staff write, or null for anyone else. */
    private static String centreSource(CurrentUser user) {
        return user.is("centre_staff") ? "CENTRE" : null;
    }

    private void insert(UUID id, UUID patientId, Entry e, String source, String verification, String deviceRef,
                        UUID enteredBy) {
        jdbc.sql("""
                insert into dialysis_session (id, patient_id, session_date, started_at, pre_weight_kg, post_weight_kg,
                  pre_systolic, pre_diastolic, post_systolic, post_diastolic, pre_pulse, post_pulse,
                  measured_fluid_removal_ml, duration_min, symptoms, notes, source, verification, device_ref, entered_by)
                values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""")
            .params(id, patientId, e.date(), e.startedAt(), e.preWeightKg(), e.postWeightKg(), e.preSystolic(),
                e.preDiastolic(), e.postSystolic(), e.postDiastolic(), e.prePulse(), e.postPulse(),
                e.measuredFluidRemovalMl(), e.durationMin(), symptoms(e), e.notes(), source, verification, deviceRef,
                enteredBy)
            .update();
    }

    private static String[] symptoms(Entry e) {
        return e.symptoms() == null ? new String[0] : e.symptoms().stream().map(String::strip).distinct().toArray(String[]::new);
    }

    private Session get(UUID id) {
        return jdbc.sql("select * from dialysis_session where id = ?").param(id).query(this::session).single();
    }

    private Session session(ResultSet rs, int i) throws SQLException {
        BigDecimal pre = rs.getBigDecimal("pre_weight_kg");
        BigDecimal post = rs.getBigDecimal("post_weight_kg");
        return new Session(rs.getObject("id", UUID.class), rs.getObject("patient_id", UUID.class),
            rs.getObject("session_date", LocalDate.class), rs.getObject("started_at", OffsetDateTime.class), pre, post,
            pre != null && post != null ? pre.subtract(post) : null,
            (Integer) rs.getObject("pre_systolic"), (Integer) rs.getObject("pre_diastolic"),
            (Integer) rs.getObject("post_systolic"), (Integer) rs.getObject("post_diastolic"),
            (Integer) rs.getObject("pre_pulse"), (Integer) rs.getObject("post_pulse"),
            (Integer) rs.getObject("measured_fluid_removal_ml"), (Integer) rs.getObject("duration_min"),
            List.of((String[]) rs.getArray("symptoms").getArray()), rs.getString("notes"), rs.getString("source"),
            rs.getString("verification"), rs.getString("device_ref"), rs.getObject("entered_by", UUID.class),
            rs.getObject("created_at", OffsetDateTime.class), rs.getObject("updated_at", OffsetDateTime.class),
            rs.getInt("version"), UNITS);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> readJson(String s) {
        try { return json.readValue(s, Map.class); } catch (Exception ex) { throw new IllegalStateException(ex); }
    }
}
