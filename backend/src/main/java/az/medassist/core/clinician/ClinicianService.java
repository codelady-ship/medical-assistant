package az.medassist.core.clinician;

import az.medassist.core.access.AccessPolicy;
import az.medassist.core.access.AccessPolicy.Basis;
import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.web.ForbiddenException;
import az.medassist.core.web.NotFoundException;
import az.medassist.core.web.TooManyRequestsException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * #9 doctor workspace: FIN lookup (B150, A122), "my patients" dashboard (A110, A111, B157) and
 * clinician notes (B153, A127). Every result is masked and every action is audited.
 */
@Service
public class ClinicianService {

    public static final Set<String> PURPOSES = Set.of("treatment", "emergency-care", "follow-up");

    public record LookupResult(UUID patientId, String displayName, String finMasked, Integer birthYear, String basis) {}

    public record PatientRow(UUID patientId, String displayName, String finMasked, String relationship,
                             LocalDate lastDialysis, boolean missingData, int openCritical, int openHigh, int openOther) {}

    public record Note(UUID id, UUID authorId, String encounterType, String text, OffsetDateTime encounterAt,
                       OffsetDateTime createdAt, int version) {}

    /** Gap (days) after which a dialysis patient's data is flagged as missing — a data-quality flag, not clinical. */
    static final int MISSING_DATA_DAYS = 4;

    private final JdbcClient jdbc;
    private final AccessPolicy access;
    private final AuditLog audit;
    private final FinHasher fins;
    private final int lookupsPerHour;

    public ClinicianService(JdbcClient jdbc, AccessPolicy access, AuditLog audit, FinHasher fins,
                            @Value("${medassist.fin.lookups-per-hour:30}") int lookupsPerHour) {
        this.jdbc = jdbc;
        this.access = access;
        this.audit = audit;
        this.fins = fins;
        this.lookupsPerHour = lookupsPerHour;
    }

    /**
     * A verified clinician looks a patient up by FIN for a stated purpose. Found only when this
     * clinician has a treatment relationship or the patient's consent; otherwise 404, exactly as if
     * the FIN did not exist. The FIN itself is never stored in the audit trail.
     */
    @Transactional
    public LookupResult lookup(CurrentUser user, String fin, String purpose) {
        if (!user.is("doctor")) {
            audit.record(user, "fin-lookup", "patient", null, null, false, null);
            throw new NotFoundException();
        }
        if (!PURPOSES.contains(purpose)) throw new IllegalArgumentException("Unknown purpose");
        int recent = jdbc.sql("""
                select count(*) from audit_event where actor_id = ? and action = 'fin-lookup'
                  and at > now() - interval '1 hour'""")
            .param(user.id()).query(Integer.class).single();
        if (recent >= lookupsPerHour) {
            audit.record(user, "fin-lookup", "patient", null, null, false, "rate-limited");
            throw new TooManyRequestsException("Too many lookups; try again later");
        }
        byte[] h = fins.hmac(fin);
        UUID patientId = jdbc.sql("select id from patient where fin_hmac = ?").param(h).query(UUID.class).optional().orElse(null);
        Basis basis = patientId == null ? null : access.canRead(user, patientId, "summary").orElse(null);
        if (basis == null) {
            audit.record(user, "fin-lookup", "patient", null, patientId, false, "|" + purpose);
            throw new NotFoundException();
        }
        // legal_basis is varchar(32): short basis code + purpose
        String code = basis == Basis.TREATMENT_RELATIONSHIP ? "TREATMENT" : basis.name();
        audit.record(user, "fin-lookup", "patient", patientId, patientId, true, code + "|" + purpose);
        return jdbc.sql("select id, display_name, fin_masked, birth_year from patient where id = ?").param(patientId)
            .query((rs, i) -> new LookupResult(patientId, rs.getString("display_name"), rs.getString("fin_masked"),
                (Integer) rs.getObject("birth_year"), basis.name()))
            .single();
    }

    @Transactional(readOnly = true)
    public List<PatientRow> myPatients(CurrentUser user) {
        if (!user.is("doctor")) throw new NotFoundException();
        audit.record(user, "view", "clinician_dashboard", null, null, true, Basis.TREATMENT_RELATIONSHIP.name());
        return jdbc.sql("""
                select p.id, p.display_name, p.fin_masked, cr.kind,
                  (select max(session_date) from dialysis_session d where d.patient_id = p.id) as last_dialysis,
                  (select count(*) from clinical_alert a where a.patient_id = p.id and a.status = 'open' and a.severity = 'critical') as crit,
                  (select count(*) from clinical_alert a where a.patient_id = p.id and a.status = 'open' and a.severity = 'high') as high,
                  (select count(*) from clinical_alert a where a.patient_id = p.id and a.status = 'open' and a.severity in ('low','medium')) as other
                from care_relationship cr join patient p on p.id = cr.patient_id
                where cr.practitioner_id = ? and cr.active
                order by crit desc, high desc, p.display_name""")
            .param(user.id())
            .query((rs, i) -> {
                LocalDate last = rs.getObject("last_dialysis", LocalDate.class);
                boolean dialysis = "dialysis-team".equals(rs.getString("kind")) || last != null;
                boolean missing = dialysis && (last == null || last.isBefore(LocalDate.now().minusDays(MISSING_DATA_DAYS)));
                return new PatientRow(rs.getObject("id", UUID.class), rs.getString("display_name"), rs.getString("fin_masked"),
                    rs.getString("kind"), last, missing, rs.getInt("crit"), rs.getInt("high"), rs.getInt("other"));
            })
            .list();
    }

    @Transactional(readOnly = true)
    public List<Note> notes(CurrentUser user, UUID patientId) {
        Basis b = clinicianRead(user, patientId);
        audit.record(user, "view", "clinical_note", null, patientId, true, b.name());
        return jdbc.sql("select * from clinical_note where patient_id = ? order by encounter_at desc, id").param(patientId)
            .query((rs, i) -> new Note(rs.getObject("id", UUID.class), rs.getObject("author_id", UUID.class),
                rs.getString("encounter_type"), rs.getString("note_text"), rs.getObject("encounter_at", OffsetDateTime.class),
                rs.getObject("created_at", OffsetDateTime.class), rs.getInt("version")))
            .list();
    }

    /** Notes are written by a treating clinician only (A127); only the author may later edit (A038). */
    @Transactional
    public Note addNote(CurrentUser user, UUID patientId, String type, String text, OffsetDateTime at) {
        Basis b = access.canWrite(user, patientId).orElse(null);
        if (b != Basis.TREATMENT_RELATIONSHIP) {
            audit.record(user, "create", "clinical_note", null, patientId, false, null);
            throw new NotFoundException();
        }
        if (at != null && at.isAfter(OffsetDateTime.now().plusMinutes(5))) throw new IllegalArgumentException("Encounter time cannot be in the future");
        UUID id = UUID.randomUUID();
        jdbc.sql("""
                insert into clinical_note (id, patient_id, author_id, encounter_type, note_text, encounter_at)
                values (?,?,?,?,?,?)""")
            .params(id, patientId, user.id(), type, text.strip(), at == null ? OffsetDateTime.now() : at).update();
        audit.record(user, "create", "clinical_note", id, patientId, true, b.name());
        return notes(user, patientId).stream().filter(n -> n.id().equals(id)).findFirst().orElseThrow();
    }

    @Transactional
    public Note editNote(CurrentUser user, UUID patientId, UUID noteId, int version, String text) {
        clinicianRead(user, patientId);
        UUID author = jdbc.sql("select author_id from clinical_note where id = ? and patient_id = ?").params(noteId, patientId)
            .query(UUID.class).optional().orElseThrow(NotFoundException::new);
        if (!author.equals(user.id())) {
            audit.record(user, "update", "clinical_note", noteId, patientId, false, "not-author");
            throw new ForbiddenException("Only the author can edit this note");
        }
        int n = jdbc.sql("update clinical_note set note_text = ? where id = ? and version = ?")
            .params(text.strip(), noteId, version).update();
        if (n == 0) throw new az.medassist.core.web.ConflictException("The note was changed; reload it");
        audit.record(user, "update", "clinical_note", noteId, patientId, true, Basis.TREATMENT_RELATIONSHIP.name());
        return notes(user, patientId).stream().filter(x -> x.id().equals(noteId)).findFirst().orElseThrow();
    }

    private Basis clinicianRead(CurrentUser user, UUID patientId) {
        if (!user.is("doctor")) {
            audit.record(user, "view", "clinical_note", null, patientId, false, null);
            throw new NotFoundException();
        }
        return access.canRead(user, patientId, "notes").orElseThrow(() -> {
            audit.record(user, "view", "clinical_note", null, patientId, false, null);
            return new NotFoundException();
        });
    }
}
