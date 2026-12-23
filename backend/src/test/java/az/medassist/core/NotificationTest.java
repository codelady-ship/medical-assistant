package az.medassist.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.medassist.core.notify.MedicationService;
import az.medassist.core.notify.NotificationService;
import az.medassist.core.notify.SandboxGateway;
import com.jayway.jsonpath.JsonPath;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Issue #10 — notifications, escalation, sandbox delivery, medication reminders and adherence. Synthetic only. */
@IntegrationTest
@TestPropertySource(properties = {"medassist.features.flags.dialysis=true", "medassist.features.flags.notifications=true",
    "medassist.features.flags.clinical-alerts=true"})
class NotificationTest {

    @Autowired MockMvc mvc;
    @Autowired JdbcClient jdbc;
    @Autowired NotificationService notifications;
    @Autowired MedicationService medications;
    @Autowired SandboxGateway gateway;

    @AfterEach
    void resetGateway() { gateway.setBehaviour((c, b) -> { }); }

    record P(UUID userId, UUID patientId, RequestPostProcessor auth, UUID doctorId, RequestPostProcessor doctor) {}

    P patient() {
        UUID u = UUID.randomUUID(), p = UUID.randomUUID(), d = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, 'patient', 'Demo Bildiriş')").param(u).update();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, 'doctor', 'Demo Həkim B')").param(d).update();
        jdbc.sql("insert into patient (id, user_id, display_name) values (?, ?, 'Demo Bildiriş')").params(p, u).update();
        jdbc.sql("insert into care_relationship (practitioner_id, patient_id, kind) values (?, ?, 'dialysis-team')").params(d, p).update();
        return new P(u, p, user(u.toString()).roles("PATIENT"), d, user(d.toString()).roles("DOCTOR"));
    }

    UUID caregiver(P p, String... scopes) {
        UUID c = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, 'caregiver', 'Demo Baxıcı B')").param(c).update();
        jdbc.sql("""
            insert into consent (id, patient_id, grantee_id, scopes, purpose, expires_at, granted_by)
            values (?, ?, ?, ?, 'family-monitoring', now() + interval '30 days', ?)""")
            .params(UUID.randomUUID(), p.patientId(), c, scopes, p.userId()).update();
        return c;
    }

    ResultActions postJson(String url, RequestPostProcessor who, String body) throws Exception {
        return mvc.perform(post(url).with(who).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    void emergencySession(P p) throws Exception {
        postJson("/api/v1/patients/" + p.patientId() + "/dialysis-sessions", p.auth(), """
            {"date":"%s","preWeightKg":60,"postWeightKg":58,"symptoms":["chest-pain"]}""".formatted(LocalDate.now(MedicationService.ZONE)))
            .andExpect(status().isCreated());
    }

    int count(String sql, Object... params) { return jdbc.sql(sql).params(params).query(Integer.class).single(); }

    @Test
    void alertReachesPatientDoctorAndConsentedFamilyOnlyWithGenericSms() throws Exception {
        P p = patient();
        UUID family = caregiver(p, "alerts");
        UUID noAlertsScope = caregiver(p, "summary");
        mvc.perform(put("/api/v1/notifications/preferences").with(user(family.toString()).roles("CAREGIVER"))
            .contentType(MediaType.APPLICATION_JSON).content("{\"smsConsent\":true,\"pushConsent\":false}")).andExpect(status().isOk());
        emergencySession(p);
        for (UUID r : List.of(p.userId(), p.doctorId(), family)) {
            assertThat(count("select count(*) from notification where recipient_id = ? and kind = 'alert'", r)).as(r.toString()).isEqualTo(1);
        }
        assertThat(count("select count(*) from notification where recipient_id = ?", noAlertsScope)).isZero();
        mvc.perform(get("/api/v1/notifications").with(p.auth())).andExpect(jsonPath("$[0].severity", is("critical")))
            .andExpect(jsonPath("$[0].title", containsString("TƏCİLİ")));
        // only the family member opted into SMS; the body has no health content
        List<String> bodies = jdbc.sql("""
            select d.body from notification_delivery d join notification n on n.id = d.notification_id where n.patient_id = ?""")
            .param(p.patientId()).query(String.class).list();
        assertThat(bodies).hasSize(1).allSatisfy(b -> {
            assertThat(b).doesNotContain("chest", "sinə", "Demo Bildiriş", "dializ");
            assertThat(b).contains("103");
        });
    }

    @Test
    void sandboxDeliveryRetriesWithBackoffThenFails() throws Exception {
        P p = patient();
        mvc.perform(put("/api/v1/notifications/preferences").with(p.auth()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"smsConsent\":true,\"pushConsent\":true}")).andExpect(status().isOk());
        List<String> sent = new CopyOnWriteArrayList<>();
        gateway.setBehaviour((c, b) -> { throw new IllegalStateException("sandbox down"); });
        emergencySession(p);
        OffsetDateTime t = OffsetDateTime.now().plusSeconds(1);
        notifications.dispatch(t);
        assertThat(count("select count(*) from notification_delivery d join notification n on n.id = d.notification_id where n.patient_id = ? and d.attempts = 1 and d.status = 'pending'", p.patientId())).isEqualTo(2);
        notifications.dispatch(t.plusMinutes(1)); // backoff: not due yet
        assertThat(count("select count(*) from notification_delivery d join notification n on n.id = d.notification_id where n.patient_id = ? and d.attempts = 1", p.patientId())).isEqualTo(2);
        gateway.setBehaviour((c, b) -> sent.add(c));
        notifications.dispatch(t.plusMinutes(3));
        assertThat(sent).containsExactlyInAnyOrder("sms", "push");
        assertThat(count("select count(*) from notification_delivery d join notification n on n.id = d.notification_id where n.patient_id = ? and d.status = 'sent'", p.patientId())).isEqualTo(2);
    }

    @Test
    void unacknowledgedCriticalAlertIsEscalatedOnceToTheTreatingTeam() throws Exception {
        P p = patient();
        emergencySession(p);
        notifications.escalate(OffsetDateTime.now(), 15); // too early
        assertThat(count("select count(*) from notification where kind = 'alert-escalation' and patient_id = ?", p.patientId())).isZero();
        notifications.escalate(OffsetDateTime.now().plusMinutes(16), 15);
        notifications.escalate(OffsetDateTime.now().plusMinutes(30), 15);
        assertThat(count("select count(*) from notification where kind = 'alert-escalation' and recipient_id = ?", p.doctorId())).isEqualTo(1);
        assertThat(count("select count(*) from notification where kind = 'alert-escalation' and recipient_id = ?", p.userId())).isZero();
    }

    @Test
    void inboxIsPrivateToTheRecipient() throws Exception {
        P p = patient();
        emergencySession(p);
        String id = JsonPath.read(mvc.perform(get("/api/v1/notifications").with(p.auth())).andReturn().getResponse().getContentAsString(), "$[0].id");
        mvc.perform(post("/api/v1/notifications/" + id + "/read").with(p.doctor())).andExpect(status().isNotFound());
        mvc.perform(post("/api/v1/notifications/" + id + "/acknowledge").with(p.auth())).andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/notifications?unread=true").with(p.auth())).andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void missedMeasurementsNotifyOncePerDay() {
        P p = patient();
        LocalDate today = LocalDate.now(MedicationService.ZONE);
        notifications.missedMeasurements(today, 3);
        notifications.missedMeasurements(today, 3);
        assertThat(count("select count(*) from notification where kind = 'measurements-missed' and patient_id = ?", p.patientId())).isEqualTo(2); // patient + doctor
    }

    @Test
    void medicationScheduleRemindersSelfReportAndAdherence() throws Exception {
        P p = patient();
        // yesterday, so both doses are in the past whatever time the test runs
        LocalDate today = LocalDate.now(MedicationService.ZONE).minusDays(1);
        String base = "/api/v1/patients/" + p.patientId();
        postJson(base + "/medication-schedules", p.auth(), "{\"medication\":\"Demo dərman\",\"doseText\":\"1 tablet\",\"times\":[\"08:00\"],\"startDate\":\"" + today + "\"}")
            .andExpect(status().isNotFound()); // patients cannot prescribe schedules
        postJson(base + "/medication-schedules", p.doctor(), "{\"medication\":\"Demo dərman\",\"doseText\":\"1 tablet\",\"times\":[\"20:00\",\"08:00\"],\"startDate\":\"" + today + "\"}")
            .andExpect(status().isCreated()).andExpect(jsonPath("$.times[0]", is("08:00:00")));
        // doses: day view materializes two doses
        OffsetDateTime eightPm = today.atTime(LocalTime.of(20, 0)).atZone(MedicationService.ZONE).toOffsetDateTime();
        var day = medications.day(az.medassist.core.access.CurrentUser.from(
            new org.springframework.security.authentication.TestingAuthenticationToken(p.userId().toString(), null, "ROLE_PATIENT")),
            p.patientId(), today, eightPm.minusMinutes(1));
        assertThat(day.doses()).hasSize(2);
        assertThat(day.overdueOrMissed()).extracting(MedicationService.Dose::dueAt).singleElement()
            .satisfies(d -> assertThat(d.toLocalTime()).isNotNull()); // 08:00 is overdue at 19:59
        // reminder 10 minutes before 20:00, only once
        medications.remind(eightPm.minusMinutes(10), 15);
        medications.remind(eightPm.minusMinutes(5), 15);
        assertThat(count("select count(*) from notification where kind = 'medication-reminder' and recipient_id = ?", p.userId())).isEqualTo(1);

        String morning = day.doses().get(0).id().toString(), evening = day.doses().get(1).id().toString();
        postJson(base + "/medication-doses/" + evening + "/taken", p.auth(), "").andExpect(status().isOk())
            .andExpect(jsonPath("$.status", is("taken"))).andExpect(jsonPath("$.selfReported", is(true)));
        postJson(base + "/medication-doses/" + evening + "/taken", p.auth(), "").andExpect(status().isConflict());
        postJson(base + "/medication-doses/" + morning + "/missed", p.auth(), "{\"reason\":\"Unutdum (demo)\"}")
            .andExpect(jsonPath("$.note", is("Unutdum (demo)")));
        assertThat(count("select count(*) from notification where kind = 'dose-missed' and recipient_id = ?", p.doctorId())).isEqualTo(1);
        // family needs an explicit write scope; other doctors see nothing
        UUID viewer = caregiver(p, "medications");
        postJson(base + "/medication-doses/" + morning + "/taken", user(viewer.toString()).roles("CAREGIVER"), "").andExpect(status().isNotFound());
        mvc.perform(get(base + "/adherence?from=" + today + "&to=" + today).with(p.doctor())).andExpect(status().isOk())
            .andExpect(jsonPath("$.scheduled", is(2))).andExpect(jsonPath("$.reportedTaken", is(1))).andExpect(jsonPath("$.missed", is(1)))
            .andExpect(jsonPath("$.note", containsString("sübut deyil")));
        mvc.perform(get(base + "/adherence?from=" + today + "&to=" + today).with(user(UUID.randomUUID().toString()).roles("DOCTOR")))
            .andExpect(status().isNotFound());
        mvc.perform(get(base + "/adherence?from=" + today + "&to=" + today).with(p.auth())).andExpect(status().isNotFound());
    }

    @Test
    void revokedConsentHidesEarlierAlertsAndStopsQueuedMessages() throws Exception {
        P p = patient();
        UUID family = caregiver(p, "alerts");
        RequestPostProcessor carer = user(family.toString()).roles("CAREGIVER");
        mvc.perform(put("/api/v1/notifications/preferences").with(carer).contentType(MediaType.APPLICATION_JSON)
            .content("{\"smsConsent\":true,\"pushConsent\":false}")).andExpect(status().isOk());
        emergencySession(p);
        String id = JsonPath.read(mvc.perform(get("/api/v1/notifications").with(carer)).andExpect(jsonPath("$", hasSize(1)))
            .andReturn().getResponse().getContentAsString(), "$[0].id");

        jdbc.sql("update consent set revoked_at = now() where grantee_id = ?").param(family).update();
        mvc.perform(get("/api/v1/notifications").with(carer)).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(get("/api/v1/notifications?unread=true").with(carer)).andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(post("/api/v1/notifications/" + id + "/read").with(carer)).andExpect(status().isNotFound());
        mvc.perform(post("/api/v1/notifications/" + id + "/acknowledge").with(carer)).andExpect(status().isNotFound());
        notifications.dispatch(OffsetDateTime.now().plusSeconds(1));
        assertThat(jdbc.sql("select status from notification_delivery where notification_id = ?::uuid").param(id).query(String.class).single())
            .isEqualTo("failed");
        // the patient and the treating doctor still see theirs
        mvc.perform(get("/api/v1/notifications").with(p.auth())).andExpect(jsonPath("$", hasSize(1)));
        mvc.perform(get("/api/v1/notifications").with(p.doctor())).andExpect(jsonPath("$", hasSize(1)));
    }

    @Test
    void newSymptomOnAnEditedSessionNotifiesAgain() throws Exception {
        P p = patient();
        emergencySession(p);
        String s = jdbc.sql("select id from dialysis_session where patient_id = ?").param(p.patientId()).query(String.class).single();
        int version = count("select version from dialysis_session where id = ?::uuid", s);
        mvc.perform(put("/api/v1/patients/" + p.patientId() + "/dialysis-sessions/" + s).with(p.auth()).contentType(MediaType.APPLICATION_JSON).content("""
            {"version":%d,"session":{"date":"%s","preWeightKg":60,"postWeightKg":58,"symptoms":["chest-pain","seizure"]}}"""
            .formatted(version, LocalDate.now(MedicationService.ZONE)))).andExpect(status().isOk());
        assertThat(count("select count(*) from notification where kind = 'alert' and recipient_id = ?", p.doctorId())).isEqualTo(2);
    }
}
