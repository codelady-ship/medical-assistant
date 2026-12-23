package az.medassist.core.notify;

import az.medassist.core.access.CurrentUser;
import az.medassist.core.alerts.AlertRaised;
import az.medassist.core.config.FeatureFlags;
import az.medassist.core.web.NotFoundException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * #10 Clinical notification engine (A140, B163–B167): in-app inbox, sandbox SMS/push outbox with
 * generic text only, retries, escalation of unacknowledged critical alerts, missed-measurement notices.
 * Recipients are exactly the people who may see the patient's alerts: the patient, treating clinicians
 * and those the patient consented to with scope "alerts" (B163). Nobody else.
 */
@Service
public class NotificationService {

    public record Item(UUID id, UUID patientId, String kind, String severity, String title, String refType, UUID refId,
                       OffsetDateTime createdAt, OffsetDateTime readAt, OffsetDateTime acknowledgedAt) {}

    public record Preferences(boolean smsConsent, boolean pushConsent) {}

    /** The only text that ever leaves the server: no names, values or diagnoses (B166). */
    static final String GENERIC_SMS = "Medical Assistant: yeni bildiriş var. Tətbiqə daxil olun. Təcili halda 103.";
    static final int MAX_ATTEMPTS = 3;

    /**
     * Whether the recipient of notification {@code n} may still see it, checked on every read and send (B034): same
     * people as {@link #alertRecipients}, so a revoked or expired consent also hides notifications created before.
     */
    private static final String STILL_ALLOWED = """
        (n.patient_id is null
          or exists (select 1 from patient p where p.id = n.patient_id and p.user_id = n.recipient_id)
          or exists (select 1 from care_relationship r where r.patient_id = n.patient_id and r.practitioner_id = n.recipient_id and r.active)
          or (n.kind in ('alert','alert-escalation') and exists (select 1 from consent c where c.patient_id = n.patient_id
                and c.grantee_id = n.recipient_id and c.revoked_at is null and c.expires_at > now() and 'alerts' = any(c.scopes))))""";

    private final JdbcClient jdbc;
    private final FeatureFlags flags;
    private final SandboxGateway gateway;

    public NotificationService(JdbcClient jdbc, FeatureFlags flags, SandboxGateway gateway) {
        this.jdbc = jdbc;
        this.flags = flags;
        this.gateway = gateway;
    }

    // ---- fan-out ---------------------------------------------------------------

    @EventListener
    public void onAlert(AlertRaised a) {
        if (!flags.isEnabled("notifications")) return;
        String title = ("emergency-symptom".equals(a.kind()) ? "TƏCİLİ: " : "Xəbərdarlıq: ") + clip(a.reason(), 240);
        for (UUID r : alertRecipients(a.patientId())) {
            notify(r, a.patientId(), "alert", a.severity(), title, "clinical_alert", a.alertId());
        }
    }

    /** Patient, active treating clinicians, and grantees with an active "alerts" consent. */
    List<UUID> alertRecipients(UUID patientId) {
        Set<UUID> out = new LinkedHashSet<>();
        jdbc.sql("select user_id from patient where id = ? and user_id is not null").param(patientId).query(UUID.class).list().forEach(out::add);
        jdbc.sql("select practitioner_id from care_relationship where patient_id = ? and active").param(patientId).query(UUID.class).list().forEach(out::add);
        jdbc.sql("""
                select grantee_id from consent where patient_id = ? and revoked_at is null and expires_at > now()
                  and 'alerts' = any(scopes)""").param(patientId).query(UUID.class).list().forEach(out::add);
        return List.copyOf(out);
    }

    /** Creates one in-app notification (idempotent per recipient/kind/ref) and queues sandbox deliveries. */
    @Transactional
    public void notify(UUID recipient, UUID patientId, String kind, String severity, String title, String refType, UUID refId) {
        UUID id = UUID.randomUUID();
        int n = jdbc.sql("""
                insert into notification (id, recipient_id, patient_id, kind, severity, title, ref_type, ref_id)
                values (?,?,?,?,?,?,?,?) on conflict do nothing""")
            .params(id, recipient, patientId, kind, severity, title, refType, refId).update();
        if (n == 0) return;
        if (!Set.of("high", "critical").contains(severity) && !"medication-reminder".equals(kind)) return;
        Preferences p = prefs(recipient);
        if (p.smsConsent()) queue(id, "sms");
        if (p.pushConsent()) queue(id, "push");
    }

    private void queue(UUID notificationId, String channel) {
        jdbc.sql("insert into notification_delivery (id, notification_id, channel, body) values (?,?,?,?)")
            .params(UUID.randomUUID(), notificationId, channel, GENERIC_SMS).update();
    }

    // ---- background work (called by NotificationScheduler, or directly in tests) -----

    /** Sends due sandbox deliveries; failures retry with backoff (2, 4 min) and fail after 3 attempts. */
    @Transactional
    public int dispatch(OffsetDateTime now) {
        record Due(UUID id, String channel, String body, int attempts, boolean allowed) {}
        List<Due> due = jdbc.sql("""
                select d.id, d.channel, d.body, d.attempts, """ + STILL_ALLOWED + """
                 as allowed from notification_delivery d join notification n on n.id = d.notification_id
                where d.status = 'pending' and d.next_attempt_at <= ? order by d.next_attempt_at limit 200 for update of d skip locked""")
            .param(now).query((rs, i) -> new Due(rs.getObject("id", UUID.class), rs.getString("channel"), rs.getString("body"),
                rs.getInt("attempts"), rs.getBoolean("allowed"))).list();
        int sent = 0;
        for (Due d : due) {
            if (!d.allowed()) {
                jdbc.sql("update notification_delivery set status = 'failed', last_error = 'recipient no longer has access' where id = ?")
                    .param(d.id()).update();
                continue;
            }
            try {
                gateway.send(d.channel(), d.body());
                jdbc.sql("update notification_delivery set status = 'sent', attempts = attempts + 1, sent_at = ? where id = ?")
                    .params(now, d.id()).update();
                sent++;
            } catch (RuntimeException e) {
                int attempts = d.attempts() + 1;
                jdbc.sql("""
                        update notification_delivery set attempts = ?, last_error = ?, status = ?, next_attempt_at = ?
                        where id = ?""")
                    .params(attempts, clip(String.valueOf(e.getMessage()), 200), attempts >= MAX_ATTEMPTS ? "failed" : "pending",
                        now.plusMinutes(1L << attempts), d.id()).update();
            }
        }
        return sent;
    }

    /** Critical alerts nobody acknowledged within {@code minutes} are escalated to every treating clinician (B164). */
    @Transactional
    public int escalate(OffsetDateTime now, int minutes) {
        record Open(UUID id, UUID patientId, String reason) {}
        List<Open> open = jdbc.sql("""
                select id, patient_id, reason from clinical_alert
                where status = 'open' and severity = 'critical' and escalated_at is null and created_at <= ?
                for update""")
            .param(now.minusMinutes(minutes)).query((rs, i) -> new Open(rs.getObject("id", UUID.class),
                rs.getObject("patient_id", UUID.class), rs.getString("reason"))).list();
        for (Open o : open) {
            jdbc.sql("select practitioner_id from care_relationship where patient_id = ? and active").param(o.patientId())
                .query(UUID.class).list()
                .forEach(d -> notify(d, o.patientId(), "alert-escalation", "critical",
                    "Cavabsız TƏCİLİ xəbərdarlıq (" + minutes + "+ dəq): " + clip(o.reason(), 200), "clinical_alert", o.id()));
            jdbc.sql("update clinical_alert set escalated_at = ? where id = ?").params(now, o.id()).update();
        }
        return open.size();
    }

    /** Dialysis patients without a session for {@code days}+ days (A135/A136): patient and treating team, once per day. */
    @Transactional
    public int missedMeasurements(LocalDate today, int days) {
        record Gap(UUID patientId, LocalDate last) {}
        List<Gap> gaps = jdbc.sql("""
                select p.id, (select max(session_date) from dialysis_session d where d.patient_id = p.id) as last
                from patient p where exists (select 1 from care_relationship c where c.patient_id = p.id and c.active and c.kind = 'dialysis-team')""")
            .query((rs, i) -> new Gap(rs.getObject("id", UUID.class), rs.getObject("last", LocalDate.class))).list()
            .stream().filter(g -> g.last() == null || g.last().isBefore(today.minusDays(days))).toList();
        for (Gap g : gaps) {
            UUID ref = UUID.nameUUIDFromBytes((g.patientId() + "|" + today).getBytes(StandardCharsets.UTF_8));
            String title = g.last() == null ? "Dializ ölçməsi hələ daxil edilməyib" : "Son dializ ölçməsi: " + g.last() + " — yeni ölçmə gözlənilir";
            Set<UUID> to = new LinkedHashSet<>();
            jdbc.sql("select user_id from patient where id = ? and user_id is not null").param(g.patientId()).query(UUID.class).list().forEach(to::add);
            jdbc.sql("select practitioner_id from care_relationship where patient_id = ? and active").param(g.patientId()).query(UUID.class).list().forEach(to::add);
            to.forEach(r -> notify(r, g.patientId(), "measurements-missed", "medium", title, "patient-day", ref));
        }
        return gaps.size();
    }

    // ---- inbox -------------------------------------------------------------------

    @Transactional(readOnly = true)
    public List<Item> inbox(CurrentUser user, boolean unreadOnly) {
        return jdbc.sql("""
                select n.* from notification n where n.recipient_id = ? and (not ? or n.read_at is null) and\s""" + STILL_ALLOWED + """

                order by case severity when 'critical' then 0 when 'high' then 1 else 2 end, created_at desc limit 200""")
            .params(user.id(), unreadOnly).query((rs, i) -> new Item(rs.getObject("id", UUID.class),
                rs.getObject("patient_id", UUID.class), rs.getString("kind"), rs.getString("severity"), rs.getString("title"),
                rs.getString("ref_type"), rs.getObject("ref_id", UUID.class), rs.getObject("created_at", OffsetDateTime.class),
                rs.getObject("read_at", OffsetDateTime.class), rs.getObject("acknowledged_at", OffsetDateTime.class)))
            .list();
    }

    /** Only the recipient can mark their own notification; anyone else, or a recipient whose access ended, gets 404. */
    @Transactional
    public void mark(CurrentUser user, UUID id, boolean acknowledge) {
        int n = jdbc.sql("update notification n set read_at = coalesce(read_at, now())"
                + (acknowledge ? ", acknowledged_at = coalesce(acknowledged_at, now())" : "")
                + " where n.id = ? and n.recipient_id = ? and " + STILL_ALLOWED)
            .params(id, user.id()).update();
        if (n == 0) throw new NotFoundException();
    }

    @Transactional(readOnly = true)
    public Preferences prefs(UUID userId) {
        return jdbc.sql("select sms_consent, push_consent from notification_preference where user_id = ?").param(userId)
            .query((rs, i) -> new Preferences(rs.getBoolean(1), rs.getBoolean(2))).optional().orElse(new Preferences(false, false));
    }

    @Transactional
    public Preferences setPrefs(CurrentUser user, Preferences p) {
        jdbc.sql("""
                insert into notification_preference (user_id, sms_consent, push_consent) values (?,?,?)
                on conflict (user_id) do update set sms_consent = excluded.sms_consent, push_consent = excluded.push_consent, updated_at = now()""")
            .params(user.id(), p.smsConsent(), p.pushConsent()).update();
        return prefs(user.id());
    }

    static String clip(String s, int max) { return s == null ? "" : s.length() <= max ? s : s.substring(0, max - 1) + "…"; }
}
