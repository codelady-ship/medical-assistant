package az.medassist.core.patient;

import az.medassist.core.access.AccessPolicy;
import az.medassist.core.access.AccessPolicy.Basis;
import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.web.NotFoundException;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PatientService {

    public record Summary(UUID id, String displayName, Integer birthYear, String sex, String finMasked,
                          String emergencyContactName) {
        static Summary of(Patient p) {
            return new Summary(p.getId(), p.getDisplayName(), p.getBirthYear(), p.getSex(), p.getFinMasked(),
                p.getEmergencyContactName());
        }
    }

    public record TimelineEvent(UUID id, String kind, String title, OffsetDateTime occurredAt,
                                String source, String verification, UUID enteredBy) {}

    public record NewObservation(String category, String code, BigDecimal valueNum, String valueText,
                                 String unit, OffsetDateTime effectiveAt) {}

    private final PatientRepository patients;
    private final ObservationRepository observations;
    private final AccessPolicy access;
    private final AuditLog audit;
    private final JdbcClient jdbc;

    public PatientService(PatientRepository patients, ObservationRepository observations, AccessPolicy access,
                          AuditLog audit, JdbcClient jdbc) {
        this.patients = patients;
        this.observations = observations;
        this.access = access;
        this.audit = audit;
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public Summary me(CurrentUser user) {
        Patient p = patients.findByUserId(user.id()).orElseThrow(NotFoundException::new);
        audit.record(user, "view", "patient", p.getId(), p.getId(), true, Basis.SELF.name());
        return Summary.of(p);
    }

    @Transactional(readOnly = true)
    public Summary summary(CurrentUser user, UUID patientId) {
        Basis basis = authorizeRead(user, patientId, "summary", "patient");
        Patient p = patients.findById(patientId).orElseThrow(NotFoundException::new);
        audit.record(user, "view", "patient", patientId, patientId, true, basis.name());
        return Summary.of(p);
    }

    @Transactional(readOnly = true)
    public List<TimelineEvent> timeline(CurrentUser user, UUID patientId) {
        // The full timeline spans every clinical category, so a consent must include "timeline".
        Basis basis = authorizeRead(user, patientId, "timeline", "timeline");
        audit.record(user, "view", "timeline", patientId, patientId, true, basis.name());
        return jdbc.sql("""
                select id, kind, title, occurred_at, source, verification, entered_by
                from patient_timeline where patient_id = ? order by occurred_at desc, id""")
            .param(patientId)
            .query((rs, i) -> new TimelineEvent(rs.getObject("id", UUID.class), rs.getString("kind"),
                rs.getString("title"), rs.getObject("occurred_at", OffsetDateTime.class), rs.getString("source"),
                rs.getString("verification"), rs.getObject("entered_by", UUID.class)))
            .list();
    }

    @Transactional
    public Observation addObservation(CurrentUser user, UUID patientId, NewObservation in) {
        Basis basis = access.canWrite(user, patientId).orElse(null);
        if (basis == null) {
            audit.record(user, "create", "observation", null, patientId, false, null);
            throw new NotFoundException();
        }
        // Provenance is decided by the server, never by the client (A068): patient entries are
        // PATIENT/UNVERIFIED and can never look like lab or certified-device results.
        boolean byPatient = basis == Basis.SELF;
        Observation o = new Observation(patientId, in.category(), in.code(), in.valueNum(), in.valueText(), in.unit(),
            in.effectiveAt(), byPatient ? "PATIENT" : "CLINIC", byPatient ? "UNVERIFIED" : "CLINICIAN_CONFIRMED",
            user.id());
        if (byPatient && "lab".equals(in.category())) {
            o.flagForReview("patient-entered lab value; not a laboratory report");
        }
        DataQuality.problem(in.code(), in.valueNum(), in.unit()).ifPresent(o::flagForReview);
        Observation saved = observations.save(o);
        audit.record(user, "create", "observation", saved.getId(), patientId, true, basis.name());
        return saved;
    }

    private Basis authorizeRead(CurrentUser user, UUID patientId, String scope, String resource) {
        return access.canRead(user, patientId, scope).orElseThrow(() -> {
            audit.record(user, "view", resource, patientId, patientId, false, null);
            // 404, not 403: do not reveal whether a record exists (anti-enumeration).
            return new NotFoundException();
        });
    }
}
