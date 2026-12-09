package az.medassist.core.notify;

import az.medassist.core.access.AccessPolicy;
import az.medassist.core.access.AccessPolicy.Basis;
import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.web.ConflictException;
import az.medassist.core.web.NotFoundException;
import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Time;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * #10 medication reminders and adherence (A128–A134). Schedules come from a treating clinician;
 * the patient (or a carer with "medication-entry" consent) reports taken / missed. A report is the
 * patient's own statement — never shown as proof the drug was taken (A134).
 */
@Service
public class MedicationService {

    public static final ZoneId ZONE = ZoneId.of("Asia/Baku");
    /** A due dose this long past its time is listed separately as overdue (A131). */
    static final Duration OVERDUE_AFTER = Duration.ofHours(2);

    public record Schedule(UUID id, String medication, String doseText, List<LocalTime> times, LocalDate startDate,
                           LocalDate endDate, boolean active, UUID createdBy) {}

    public record Dose(UUID id, UUID scheduleId, String medication, String doseText, OffsetDateTime dueAt, String status,
                       boolean overdue, OffsetDateTime reportedAt, Integer delayMinutes, String note, boolean selfReported) {}

    public record Day(LocalDate date, List<Dose> doses, List<Dose> overdueOrMissed) {}

    public record Adherence(LocalDate from, LocalDate to, int scheduled, int reportedTaken, int reportedLate, int missed,
                            int noReport, String note) {}

    static final String SELF_REPORT_NOTE = "Pasiyentin öz bildirişidir, dərmanın qəbul edildiyinə sübut deyil / Self-reported, not proof of intake";

    private final JdbcClient jdbc;
    private final AccessPolicy access;
    private final AuditLog audit;
    private final NotificationService notifications;

    public MedicationService(JdbcClient jdbc, AccessPolicy access, AuditLog audit, NotificationService notifications) {
        this.jdbc = jdbc;
        this.access = access;
        this.audit = audit;
        this.notifications = notifications;
    }

    @Transactional
    public Schedule create(CurrentUser user, UUID patientId, String medication, String doseText, List<LocalTime> times,
                           LocalDate start, LocalDate end) {
        if (access.canWrite(user, patientId).orElse(null) != Basis.TREATMENT_RELATIONSHIP) {
            audit.record(user, "create", "medication_schedule", null, patientId, false, null);
            throw new NotFoundException();
        }
        if (times.isEmpty() || times.size() > 8 || times.stream().distinct().count() != times.size()) {
            throw new IllegalArgumentException("1–8 distinct times");
        }
        if (end != null && end.isBefore(start)) throw new IllegalArgumentException("End date before start date");
        UUID id = UUID.randomUUID();
        jdbc.sql("""
                insert into medication_schedule (id, patient_id, medication, dose_text, times, start_date, end_date, created_by)
                values (?,?,?,?,?::time[],?,?,?)""")
            .params(id, patientId, medication.strip(), doseText.strip(), times.stream().sorted().map(LocalTime::toString).toList()
                    .toString().replace('[', '{').replace(']', '}').replace(" ", ""), start, end, user.id())
            .update();
        audit.record(user, "create", "medication_schedule", id, patientId, true, Basis.TREATMENT_RELATIONSHIP.name());
        return schedules(patientId).stream().filter(s -> s.id().equals(id)).findFirst().orElseThrow();
    }

    /** The day's task list (A129). Doses are materialized from active schedules on first view. */
    @Transactional
    public Day day(CurrentUser user, UUID patientId, LocalDate date, OffsetDateTime now) {
        Basis b = access.canRead(user, patientId, "medications").orElseThrow(() -> {
            audit.record(user, "view", "medication_dose", null, patientId, false, null);
            return new NotFoundException();
        });
        materialize(patientId, date);
        audit.record(user, "view", "medication_dose", null, patientId, true, b.name());
        List<Dose> all = doses(patientId, date, now);
        return new Day(date, all, all.stream().filter(d -> d.overdue() || "missed".equals(d.status())).toList());
    }

    @Transactional
    public Dose reportTaken(CurrentUser user, UUID patientId, UUID doseId, OffsetDateTime now) {
        Basis b = writer(user, patientId, doseId);
        OffsetDateTime due = dueAt(patientId, doseId);
        if (due.isAfter(now.plusHours(1))) throw new IllegalArgumentException("Too early to report this dose");
        int delay = (int) Math.max(0, Math.min(1440, Duration.between(due, now).toMinutes()));
        int n = jdbc.sql("""
                update medication_dose set status = 'taken', reported_at = ?, reported_by = ?, delay_minutes = ?
                where id = ? and patient_id = ? and status = 'due'""")
            .params(now, user.id(), delay, doseId, patientId).update();
        if (n == 0) throw new ConflictException("Already reported");
        audit.record(user, "report-taken", "medication_dose", doseId, patientId, true, b.name());
        return dose(doseId, now);
    }

    /** A132: reason and optional delay are stored with the report. */
    @Transactional
    public Dose reportMissed(CurrentUser user, UUID patientId, UUID doseId, String reason, OffsetDateTime now) {
        Basis b = writer(user, patientId, doseId);
        int n = jdbc.sql("""
                update medication_dose set status = 'missed', reported_at = ?, reported_by = ?, note = ?
                where id = ? and patient_id = ? and status = 'due'""")
            .params(now, user.id(), reason == null || reason.isBlank() ? null : reason.strip(), doseId, patientId).update();
        if (n == 0) throw new ConflictException("Already reported");
        audit.record(user, "report-missed", "medication_dose", doseId, patientId, true, b.name());
        // the treating team sees missed doses in their inbox
        jdbc.sql("select practitioner_id from care_relationship where patient_id = ? and active").param(patientId).query(UUID.class).list()
            .forEach(d -> notifications.notify(d, patientId, "dose-missed", "low", "Dərman qəbul edilməyib (pasiyentin bildirişi)",
                "medication_dose", doseId));
        return dose(doseId, now);
    }

    /** A133: adherence for the clinician; always labelled as self-reported. */
    @Transactional(readOnly = true)
    public Adherence adherence(CurrentUser user, UUID patientId, LocalDate from, LocalDate to) {
        if (!user.is("doctor")) throw new NotFoundException();
        Basis b = access.canRead(user, patientId, "medications").orElseThrow(NotFoundException::new);
        if (to.isBefore(from) || from.plusDays(366).isBefore(to)) throw new IllegalArgumentException("Range must be 0–366 days");
        record Row(String status, Integer delay) {}
        List<Row> rows = jdbc.sql("""
                select status, delay_minutes from medication_dose where patient_id = ? and due_at >= ? and due_at < ?""")
            .params(patientId, from.atStartOfDay(ZONE).toOffsetDateTime(), to.plusDays(1).atStartOfDay(ZONE).toOffsetDateTime())
            .query((rs, i) -> new Row(rs.getString(1), (Integer) rs.getObject(2))).list();
        audit.record(user, "view", "adherence", null, patientId, true, b.name());
        int taken = (int) rows.stream().filter(r -> "taken".equals(r.status())).count();
        int late = (int) rows.stream().filter(r -> "taken".equals(r.status()) && r.delay() != null && r.delay() > 60).count();
        int missed = (int) rows.stream().filter(r -> "missed".equals(r.status())).count();
        return new Adherence(from, to, rows.size(), taken, late, missed, rows.size() - taken - missed, SELF_REPORT_NOTE);
    }

    /** A128: reminders for doses due in the next {@code minutes}. Idempotent (one per dose). */
    @Transactional
    public int remind(OffsetDateTime now, int minutes) {
        LocalDate today = now.atZoneSameInstant(ZONE).toLocalDate();
        jdbc.sql("select distinct patient_id from medication_schedule where active").query(UUID.class).list()
            .forEach(p -> materialize(p, today));
        record Due(UUID id, UUID patientId, UUID userId, String medication, OffsetDateTime at) {}
        List<Due> due = jdbc.sql("""
                select d.id, d.patient_id, p.user_id, s.medication, d.due_at from medication_dose d
                join medication_schedule s on s.id = d.schedule_id join patient p on p.id = d.patient_id
                where d.status = 'due' and d.due_at > ? and d.due_at <= ? and p.user_id is not null""")
            .params(now, now.plusMinutes(minutes))
            .query((rs, i) -> new Due(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class),
                rs.getString(4), rs.getObject(5, OffsetDateTime.class))).list();
        due.forEach(d -> notifications.notify(d.userId(), d.patientId(), "medication-reminder", "info",
            "Dərman vaxtı: " + d.medication() + " — " + d.at().atZoneSameInstant(ZONE).toLocalTime(), "medication_dose", d.id()));
        return due.size();
    }

    // ---- helpers ------------------------------------------------------------------

    private Basis writer(CurrentUser user, UUID patientId, UUID doseId) {
        return access.canWriteFor(user, patientId, "medication-entry").orElseThrow(() -> {
            audit.record(user, "report", "medication_dose", doseId, patientId, false, null);
            return new NotFoundException();
        });
    }

    private OffsetDateTime dueAt(UUID patientId, UUID doseId) {
        return jdbc.sql("select due_at from medication_dose where id = ? and patient_id = ?").params(doseId, patientId)
            .query(OffsetDateTime.class).optional().orElseThrow(NotFoundException::new);
    }

    private void materialize(UUID patientId, LocalDate date) {
        for (Schedule s : schedules(patientId)) {
            if (!s.active() || date.isBefore(s.startDate()) || (s.endDate() != null && date.isAfter(s.endDate()))) continue;
            for (LocalTime t : s.times()) {
                jdbc.sql("""
                        insert into medication_dose (id, schedule_id, patient_id, due_at) values (?,?,?,?)
                        on conflict (schedule_id, due_at) do nothing""")
                    .params(UUID.randomUUID(), s.id(), patientId, date.atTime(t).atZone(ZONE).toOffsetDateTime()).update();
            }
        }
    }

    private List<Schedule> schedules(UUID patientId) {
        return jdbc.sql("select * from medication_schedule where patient_id = ? order by created_at").param(patientId)
            .query(this::schedule).list();
    }

    private List<Dose> doses(UUID patientId, LocalDate date, OffsetDateTime now) {
        return jdbc.sql("""
                select d.*, s.medication, s.dose_text from medication_dose d join medication_schedule s on s.id = d.schedule_id
                where d.patient_id = ? and d.due_at >= ? and d.due_at < ? order by d.due_at, s.medication""")
            .params(patientId, date.atStartOfDay(ZONE).toOffsetDateTime(), date.plusDays(1).atStartOfDay(ZONE).toOffsetDateTime())
            .query((rs, i) -> dose(rs, now)).list();
    }

    private Dose dose(UUID id, OffsetDateTime now) {
        return jdbc.sql("""
                select d.*, s.medication, s.dose_text from medication_dose d join medication_schedule s on s.id = d.schedule_id
                where d.id = ?""").param(id).query((rs, i) -> dose(rs, now)).single();
    }

    private Dose dose(ResultSet rs, OffsetDateTime now) throws SQLException {
        OffsetDateTime due = rs.getObject("due_at", OffsetDateTime.class);
        String status = rs.getString("status");
        return new Dose(rs.getObject("id", UUID.class), rs.getObject("schedule_id", UUID.class), rs.getString("medication"),
            rs.getString("dose_text"), due, status, "due".equals(status) && due.plus(OVERDUE_AFTER).isBefore(now),
            rs.getObject("reported_at", OffsetDateTime.class), (Integer) rs.getObject("delay_minutes"), rs.getString("note"),
            !"due".equals(status));
    }

    private Schedule schedule(ResultSet rs, int i) throws SQLException {
        Array a = rs.getArray("times");
        List<LocalTime> times = new ArrayList<>();
        for (Object o : (Object[]) a.getArray()) times.add(o instanceof Time t ? t.toLocalTime() : LocalTime.parse(o.toString()));
        return new Schedule(rs.getObject("id", UUID.class), rs.getString("medication"), rs.getString("dose_text"), times,
            rs.getObject("start_date", LocalDate.class), rs.getObject("end_date", LocalDate.class), rs.getBoolean("active"),
            rs.getObject("created_by", UUID.class));
    }
}
