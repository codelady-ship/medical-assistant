package az.medassist.core.psychology;

import az.medassist.core.access.AccessPolicy;
import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.web.ConflictException;
import az.medassist.core.web.NotFoundException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * #12 psychology workspace. All data lives in the mental_health schema (B200).
 * <ul>
 *   <li>A psychologist works with a patient only under the patient's explicit "psychology" consent.</li>
 *   <li>Note tiers (A162): private = author only; shared-summary = patient + consented psychologists;
 *       safety = also a doctor holding an explicit "mental-health-safety" consent (a care relationship is not enough).</li>
 *   <li>Screening stores a raw score only — no label, no cut-off, no diagnosis (B202) — and only for an
 *       instrument with an AZ validation and licence reference (B199).</li>
 *   <li>Admins, researchers, caregivers and family members never see any of it.</li>
 * </ul>
 */
@Service
public class PsychologyService {

    public static final String SCREENING_NOTE = "Skrininq nəticəsi diaqnoz deyil; mütəxəssis qiymətləndirir. "
        + "/ A screening result is not a diagnosis; a specialist assesses it.";

    public record Session(UUID id, UUID patientId, UUID psychologistId, String psychologistName, String kind,
                          OffsetDateTime scheduledAt, String status, String sharedSummary) {}
    public record Note(UUID id, UUID sessionId, String tier, String body, UUID authorId, OffsetDateTime createdAt) {}
    public record Homework(UUID id, String title, String instructions, LocalDate dueOn, OffsetDateTime doneAt, UUID psychologistId) {}
    public record Instrument(String code, String name, int items, boolean validated) {}
    public record Screening(UUID id, String instrument, int rawScore, int answered, int skipped, String interpretation, String note) {}
    public record DashboardRow(UUID patientId, String displayName, OffsetDateTime nextSession, int attended, int missed, int openHomework) {}

    static final Set<String> TIERS = Set.of("private", "shared-summary", "safety");
    static final Set<String> SESSION_STATUSES = Set.of("attended", "missed", "cancelled");

    private final JdbcClient jdbc;
    private final AccessPolicy access;
    private final AuditLog audit;

    public PsychologyService(JdbcClient jdbc, AccessPolicy access, AuditLog audit) {
        this.jdbc = jdbc;
        this.access = access;
        this.audit = audit;
    }

    // ---- sessions (A156, A159, A180) ----------------------------------------------------------

    @Transactional
    public Session schedule(CurrentUser user, UUID patientId, OffsetDateTime at) {
        requirePsychologist(user, patientId, "schedule");
        if (at == null || at.isBefore(OffsetDateTime.now().minusDays(1))) throw new IllegalArgumentException("scheduledAt must not be in the past");
        boolean seenBefore = jdbc.sql("""
                select count(*) from mental_health.psych_session
                where patient_id = ? and psychologist_id = ? and status <> 'cancelled'""")
            .params(patientId, user.id()).query(Integer.class).single() > 0;
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into mental_health.psych_session (id, patient_id, psychologist_id, kind, scheduled_at) values (?,?,?,?,?)")
            .params(id, patientId, user.id(), seenBefore ? "repeat" : "first", at).update();
        audit.record(user, "create", "psych_session", id, patientId, true, "CONSENT");
        return session(id);
    }

    /** The patient sees all of their sessions; a psychologist sees only the sessions they run. */
    @Transactional(readOnly = true)
    public List<Session> sessions(CurrentUser user, UUID patientId) {
        if (access.isPatientSelf(user, patientId)) {
            audit.record(user, "view", "psych_session", null, patientId, true, "SELF");
            return sessionQuery("s.patient_id = ?", patientId);
        }
        requirePsychologist(user, patientId, "view");
        audit.record(user, "view", "psych_session", null, patientId, true, "CONSENT");
        return sessionQuery("s.patient_id = ? and s.psychologist_id = ?", patientId, user.id());
    }

    /** The psychologist records attendance; the patient may only cancel an upcoming session. */
    @Transactional
    public Session setStatus(CurrentUser user, UUID sessionId, String status) {
        if (!SESSION_STATUSES.contains(status)) throw new IllegalArgumentException("Unknown status");
        Session s = session(sessionId);
        boolean owner = user.id().equals(s.psychologistId()) && access.hasExplicitConsent(user, s.patientId(), "psychology");
        boolean patientCancels = access.isPatientSelf(user, s.patientId()) && "cancelled".equals(status);
        if (!owner && !patientCancels) {
            audit.record(user, "update", "psych_session", sessionId, s.patientId(), false, "NONE");
            throw new NotFoundException();
        }
        if (!"scheduled".equals(s.status())) throw new ConflictException("Session is already " + s.status());
        jdbc.sql("update mental_health.psych_session set status = ?, updated_at = now() where id = ?").params(status, sessionId).update();
        audit.record(user, "status-" + status, "psych_session", sessionId, s.patientId(), true, owner ? "CONSENT" : "SELF");
        return session(sessionId);
    }

    @Transactional(readOnly = true)
    public List<DashboardRow> dashboard(CurrentUser user) {
        if (!user.is("psychologist")) throw new NotFoundException();
        return jdbc.sql("""
                select p.id, p.display_name,
                  (select min(s.scheduled_at) from mental_health.psych_session s where s.patient_id = p.id and s.psychologist_id = :me
                     and s.status = 'scheduled' and s.scheduled_at > now()) as next_session,
                  (select count(*) from mental_health.psych_session s where s.patient_id = p.id and s.psychologist_id = :me and s.status = 'attended') as attended,
                  (select count(*) from mental_health.psych_session s where s.patient_id = p.id and s.psychologist_id = :me and s.status = 'missed') as missed,
                  (select count(*) from mental_health.homework h where h.patient_id = p.id and h.psychologist_id = :me and h.done_at is null) as open_hw
                from patient p
                where exists (select 1 from consent c where c.patient_id = p.id and c.grantee_id = :me and c.revoked_at is null
                              and c.expires_at > now() and 'psychology' = any(c.scopes))
                order by next_session nulls last, p.display_name""")
            .param("me", user.id())
            .query((rs, i) -> new DashboardRow(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, OffsetDateTime.class),
                rs.getInt(4), rs.getInt(5), rs.getInt(6)))
            .list();
    }

    // ---- notes (A157, A162) -------------------------------------------------------------------

    @Transactional
    public Note addNote(CurrentUser user, UUID patientId, UUID sessionId, String tier, String body) {
        requirePsychologist(user, patientId, "create");
        if (!TIERS.contains(tier)) throw new IllegalArgumentException("Unknown tier");
        if (body == null || body.isBlank()) throw new IllegalArgumentException("body is required");
        if (sessionId != null) {
            Session s = session(sessionId);
            if (!s.patientId().equals(patientId) || !s.psychologistId().equals(user.id())) throw new NotFoundException();
        }
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into mental_health.psych_note (id, patient_id, session_id, author_id, tier, body) values (?,?,?,?,?,?)")
            .params(id, patientId, sessionId, user.id(), tier, body.strip()).update();
        audit.record(user, "create", "psych_note", id, patientId, true, "CONSENT|" + tier);
        return notes(patientId, "n.id = ?", id).get(0);
    }

    @Transactional(readOnly = true)
    public List<Note> notes(CurrentUser user, UUID patientId) {
        String filter;
        String basis;
        Object[] values = {};
        if (access.isPatientSelf(user, patientId)) {
            filter = "n.tier in ('shared-summary','safety')";
            basis = "SELF";
        } else if (user.is("psychologist") && access.hasExplicitConsent(user, patientId, "psychology")) {
            filter = "(n.tier <> 'private' or n.author_id = ?)";
            values = new Object[] {user.id()};
            basis = "CONSENT";
        } else if (user.is("doctor") && access.hasExplicitConsent(user, patientId, "mental-health-safety")) {
            filter = "n.tier = 'safety'";
            basis = "CONSENT|safety";
        } else {
            audit.record(user, "view", "psych_note", null, patientId, false, "NONE");
            throw new NotFoundException();
        }
        audit.record(user, "view", "psych_note", null, patientId, true, basis);
        return notes(patientId, filter, values);
    }

    // ---- homework (A160) ----------------------------------------------------------------------

    @Transactional
    public Homework assign(CurrentUser user, UUID patientId, String title, String instructions, LocalDate dueOn) {
        requirePsychologist(user, patientId, "create");
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into mental_health.homework (id, patient_id, psychologist_id, title, instructions, due_on) values (?,?,?,?,?,?)")
            .params(id, patientId, user.id(), title.strip(), instructions, dueOn).update();
        audit.record(user, "create", "homework", id, patientId, true, "CONSENT");
        return homework(patientId, "h.id = ?", id).get(0);
    }

    @Transactional(readOnly = true)
    public List<Homework> homework(CurrentUser user, UUID patientId) {
        if (access.isPatientSelf(user, patientId)) return homework(patientId, "true");
        requirePsychologist(user, patientId, "view");
        return homework(patientId, "h.psychologist_id = ?", user.id());
    }

    @Transactional
    public Homework markDone(CurrentUser user, UUID homeworkId) {
        UUID patientId = jdbc.sql("select patient_id from mental_health.homework where id = ?").param(homeworkId)
            .query(UUID.class).optional().orElseThrow(NotFoundException::new);
        if (!access.isPatientSelf(user, patientId)) throw new NotFoundException();
        int n = jdbc.sql("update mental_health.homework set done_at = now() where id = ? and done_at is null").param(homeworkId).update();
        if (n == 0) throw new ConflictException("Already done");
        audit.record(user, "homework-done", "homework", homeworkId, patientId, true, "SELF");
        return homework(patientId, "h.id = ?", homeworkId).get(0);
    }

    // ---- screening framework (B189–B191, B199, B202) -------------------------------------------

    public List<Instrument> instruments() {
        return jdbc.sql("select code, name, items, validated from mental_health.screening_instrument order by code")
            .query((rs, i) -> new Instrument(rs.getString(1), rs.getString(2), rs.getInt(3), rs.getBoolean(4))).list();
    }

    /** {@code answers}: one entry per item; null = skipped (A168). Skipped items are never imputed. */
    @Transactional
    public Screening screen(CurrentUser user, UUID patientId, String code, List<Integer> answers) {
        boolean self = access.isPatientSelf(user, patientId);
        if (!self) requirePsychologist(user, patientId, "screen");
        record Def(int items, int max, boolean validated) {}
        Def d = jdbc.sql("select items, max_item_score, validated from mental_health.screening_instrument where code = ?").param(code)
            .query((rs, i) -> new Def(rs.getInt(1), rs.getInt(2), rs.getBoolean(3))).optional()
            .orElseThrow(() -> new IllegalArgumentException("Unknown instrument"));
        if (!d.validated()) {
            audit.record(user, "screen", "screening_instrument", null, patientId, false, "NOT-VALIDATED|" + code);
            throw new ConflictException(code + " is disabled until an Azerbaijani validation and licence are recorded (B199)");
        }
        if (answers == null || answers.size() != d.items()) throw new IllegalArgumentException("Expected " + d.items() + " answers");
        int score = 0, answered = 0;
        for (Integer a : answers) {
            if (a == null) continue;
            if (a < 0 || a > d.max()) throw new IllegalArgumentException("Answer out of range");
            score += a;
            answered++;
        }
        if (answered == 0) throw new IllegalArgumentException("No answers");
        UUID id = UUID.randomUUID();
        jdbc.sql("""
                insert into mental_health.screening_result (id, patient_id, instrument, raw_score, answered, skipped, entered_by)
                values (?,?,?,?,?,?,?)""").params(id, patientId, code, score, answered, d.items() - answered, user.id()).update();
        audit.record(user, "screen", "screening_result", id, patientId, true, self ? "SELF" : "CONSENT");
        return new Screening(id, code, score, answered, d.items() - answered, null, SCREENING_NOTE);
    }

    // ---- helpers ------------------------------------------------------------------------------

    private void requirePsychologist(CurrentUser user, UUID patientId, String action) {
        if (!user.is("psychologist") || !access.hasExplicitConsent(user, patientId, "psychology")) {
            audit.record(user, action, "psychology", null, patientId, false, "NONE");
            throw new NotFoundException();
        }
    }

    private Session session(UUID id) {
        List<Session> l = sessionQuery("s.id = ?", id);
        if (l.isEmpty()) throw new NotFoundException();
        return l.get(0);
    }

    // `where`/`filter` are always constants; every value goes in as a bound parameter (B240)
    private List<Session> sessionQuery(String where, Object... params) {
        return jdbc.sql("""
                select s.id, s.patient_id, s.psychologist_id, u.display_name, s.kind, s.scheduled_at, s.status,
                  (select string_agg(n.body, E'\\n\\n' order by n.created_at) from mental_health.psych_note n
                     where n.session_id = s.id and n.tier = 'shared-summary') as shared
                from mental_health.psych_session s join app_user u on u.id = s.psychologist_id
                where %s order by s.scheduled_at desc""".formatted(where))
            .params(params)
            .query((rs, i) -> new Session(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class),
                rs.getString(4), rs.getString(5), rs.getObject(6, OffsetDateTime.class), rs.getString(7), rs.getString(8)))
            .list();
    }

    private List<Note> notes(UUID patientId, String filter, Object... values) {
        return new ArrayList<>(jdbc.sql("""
                select n.id, n.session_id, n.tier, n.body, n.author_id, n.created_at from mental_health.psych_note n
                where n.patient_id = ? and %s order by n.created_at desc""".formatted(filter))
            .param(patientId).params(values)
            .query((rs, i) -> new Note(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3), rs.getString(4),
                rs.getObject(5, UUID.class), rs.getObject(6, OffsetDateTime.class)))
            .list());
    }

    private List<Homework> homework(UUID patientId, String filter, Object... values) {
        return jdbc.sql("""
                select h.id, h.title, h.instructions, h.due_on, h.done_at, h.psychologist_id from mental_health.homework h
                where h.patient_id = ? and %s order by h.created_at desc""".formatted(filter))
            .param(patientId).params(values)
            .query((rs, i) -> new Homework(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getObject(4, LocalDate.class),
                rs.getObject(5, OffsetDateTime.class), rs.getObject(6, UUID.class)))
            .list();
    }
}
