package az.medassist.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Issue #6 — dialysis sessions and daily readings (A082–A092, B130–B136). Synthetic data only. */
@IntegrationTest
@TestPropertySource(properties = "medassist.features.flags.dialysis=true")
class DialysisTest {

    static final String DOCTOR_ID = "00000000-0000-4000-8000-00000000d001";
    static final RequestPostProcessor DOCTOR = user(DOCTOR_ID).roles("DOCTOR");
    static final RequestPostProcessor OTHER_DOCTOR = user("00000000-0000-4000-8000-00000000d002").roles("DOCTOR");
    static final RequestPostProcessor ADMIN = user("00000000-0000-4000-8000-00000000e001").roles("ADMIN");
    static final String TODAY = LocalDate.now(ZoneId.of("Asia/Baku")).toString();
    static final String YESTERDAY = LocalDate.now(ZoneId.of("Asia/Baku")).minusDays(1).toString();

    @Autowired MockMvc mvc;
    @Autowired JdbcClient jdbc;

    record Person(UUID userId, UUID patientId, RequestPostProcessor auth) {}

    /** A fresh synthetic patient treated by the demo doctor. */
    Person newPatient() {
        UUID u = UUID.randomUUID(), p = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, 'patient', 'Demo Dializ')").param(u).update();
        jdbc.sql("insert into patient (id, user_id, display_name) values (?, ?, 'Demo Dializ')").params(p, u).update();
        jdbc.sql("insert into care_relationship (practitioner_id, patient_id, kind) values (?::uuid, ?, 'dialysis-team')")
            .params(DOCTOR_ID, p).update();
        return new Person(u, p, user(u.toString()).roles("PATIENT"));
    }

    Person caregiverWith(Person patient, String... scopes) {
        UUID u = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, 'caregiver', 'Demo Baxıcı')").param(u).update();
        jdbc.sql("""
            insert into consent (id, patient_id, grantee_id, scopes, purpose, expires_at, granted_by)
            values (?, ?, ?, ?, 'family-monitoring', now() + interval '30 days', ?)""")
            .params(UUID.randomUUID(), patient.patientId(), u, scopes, patient.userId()).update();
        return new Person(u, null, user(u.toString()).roles("CAREGIVER"));
    }

    static String session(String date, String extra) {
        return """
            {"date":"%s","preWeightKg":64.2,"postWeightKg":62.0,"preSystolic":145,"preDiastolic":88,
             "postSystolic":128,"postDiastolic":79,"prePulse":78,"postPulse":72,"durationMin":240,
             "symptoms":["cramps"],"notes":"demo"%s}""".formatted(date, extra);
    }

    String url(Person p) { return "/api/v1/patients/" + p.patientId() + "/dialysis-sessions"; }

    ResultActions postJson(String url, RequestPostProcessor who, String body) throws Exception {
        return mvc.perform(post(url).with(who).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    ResultActions putJson(String url, RequestPostProcessor who, String body) throws Exception {
        return mvc.perform(put(url).with(who).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    String id(ResultActions r) throws Exception { return JsonPath.read(r.andReturn().getResponse().getContentAsString(), "$.id"); }

    // ---- entry and provenance -----------------------------------------------

    @Test
    void patientEntryIsPatientSourcedWithAllFieldsAndUnits() throws Exception {
        Person p = newPatient();
        postJson(url(p), p.auth(), session(TODAY, ",\"source\":\"DEVICE\",\"verification\":\"SOURCE_VERIFIED\""))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.source").value("PATIENT"))
            .andExpect(jsonPath("$.verification").value("UNVERIFIED"))
            .andExpect(jsonPath("$.deviceRef").value(nullValue()))
            .andExpect(jsonPath("$.prePulse").value(78))
            .andExpect(jsonPath("$.symptoms[0]").value("cramps"))
            .andExpect(jsonPath("$.units.weight").value("kg"))
            .andExpect(jsonPath("$.units.fluidRemoval").value("mL"))
            .andExpect(jsonPath("$.version").value(0));
    }

    @Test
    void weightDifferenceIsNeverReportedAsFluidRemoval() throws Exception {
        Person p = newPatient();
        postJson(url(p), p.auth(), session(TODAY, "")).andExpect(status().isCreated())
            .andExpect(jsonPath("$.weightChangeKg").value(2.2))
            .andExpect(jsonPath("$.measuredFluidRemovalMl").value(nullValue()));
        postJson(url(p), DOCTOR, session(YESTERDAY, ",\"measuredFluidRemovalMl\":1900")).andExpect(status().isCreated())
            .andExpect(jsonPath("$.measuredFluidRemovalMl").value(1900))
            .andExpect(jsonPath("$.weightChangeKg").value(2.2))
            .andExpect(jsonPath("$.source").value("CLINIC"))
            .andExpect(jsonPath("$.verification").value("CLINICIAN_CONFIRMED"));
    }

    @Test
    void sessionsAreListedNewestFirstAndFilteredByDate() throws Exception {
        Person p = newPatient();
        postJson(url(p), p.auth(), session(YESTERDAY, "")).andExpect(status().isCreated());
        postJson(url(p), p.auth(), session(TODAY, "")).andExpect(status().isCreated());
        mvc.perform(get(url(p)).with(DOCTOR)).andExpect(status().isOk())
            .andExpect(jsonPath("$[*].date").value(contains(TODAY, YESTERDAY)));
        mvc.perform(get(url(p)).param("from", TODAY).with(p.auth())).andExpect(jsonPath("$", hasSize(1)));
        mvc.perform(get(url(p)).param("to", YESTERDAY).with(p.auth())).andExpect(jsonPath("$[0].date").value(YESTERDAY));
    }

    // ---- validation (B132) ---------------------------------------------------

    @Test
    void invalidInputIsRejectedByTheServer() throws Exception {
        Person p = newPatient();
        String tomorrow = LocalDate.now(ZoneId.of("Asia/Baku")).plusDays(1).toString();
        postJson(url(p), p.auth(), session(tomorrow, "")).andExpect(status().isBadRequest());
        postJson(url(p), p.auth(), "{\"date\":\"" + TODAY + "\",\"preWeightKg\":640,\"postWeightKg\":62}").andExpect(status().isBadRequest());
        postJson(url(p), p.auth(), "{\"date\":\"" + TODAY + "\",\"postWeightKg\":62}").andExpect(status().isBadRequest());
        postJson(url(p), p.auth(), "{\"date\":\"" + TODAY + "\",\"preWeightKg\":64,\"postWeightKg\":62,\"preSystolic\":80,\"preDiastolic\":90}")
            .andExpect(status().isBadRequest());
        postJson(url(p), p.auth(), "{\"date\":\"" + TODAY + "\",\"preWeightKg\":64,\"postWeightKg\":62,\"preSystolic\":140}")
            .andExpect(status().isBadRequest());
        postJson(url(p), p.auth(), session(TODAY, ",\"durationMin\":900").replace("\"durationMin\":240,", "")).andExpect(status().isBadRequest());
        postJson(url(p), p.auth(), session(TODAY, ",\"measuredFluidRemovalMl\":-5")).andExpect(status().isBadRequest());
        postJson(url(p), p.auth(), session(YESTERDAY, ",\"startedAt\":\"" + TODAY + "T08:00:00+04:00\"")).andExpect(status().isBadRequest());
        postJson(url(p), p.auth(), session(TODAY, "").replace("[\"cramps\"]", "[\"\"]")).andExpect(status().isBadRequest());
        mvc.perform(get(url(p)).with(p.auth())).andExpect(jsonPath("$", hasSize(0)));
        // The database enforces the same ranges (defence in depth).
        assertThatThrownBy(() -> jdbc.sql("""
            insert into dialysis_session (id, patient_id, session_date, pre_weight_kg, post_weight_kg, source, entered_by)
            values (?, ?, current_date, 900, 62, 'PATIENT', ?)""").params(UUID.randomUUID(), p.patientId(), p.userId()).update())
            .hasMessageContaining("dialysis_weight_range");
    }

    // ---- access (B130) -------------------------------------------------------

    @Test
    void caregiverEntersOnlyWithWriteConsent() throws Exception {
        Person p = newPatient();
        Person readOnly = caregiverWith(p, "dialysis");
        Person writer = caregiverWith(p, "dialysis", "dialysis-entry");

        postJson(url(p), readOnly.auth(), session(TODAY, "")).andExpect(status().isNotFound());
        mvc.perform(get(url(p)).with(readOnly.auth())).andExpect(status().isOk());

        postJson(url(p), writer.auth(), session(TODAY, "")).andExpect(status().isCreated())
            .andExpect(jsonPath("$.source").value("PATIENT"))
            .andExpect(jsonPath("$.verification").value("UNVERIFIED"))
            .andExpect(jsonPath("$.enteredBy").value(writer.userId().toString()));

        // Revoked → no more entries.
        jdbc.sql("update consent set revoked_at = now() where grantee_id = ?").param(writer.userId()).update();
        postJson(url(p), writer.auth(), session(YESTERDAY, "")).andExpect(status().isNotFound());
    }

    @Test
    void strangersAdminAndUntreatingDoctorsAreDeniedAndAudited() throws Exception {
        Person p = newPatient();
        Person other = newPatient();
        int before = jdbc.sql("select count(*) from audit_event where outcome = 'denied' and patient_id = ?")
            .param(p.patientId()).query(Integer.class).single();
        mvc.perform(get(url(p)).with(other.auth())).andExpect(status().isNotFound());
        mvc.perform(get(url(p)).with(OTHER_DOCTOR)).andExpect(status().isNotFound());
        mvc.perform(get(url(p)).with(ADMIN)).andExpect(status().isNotFound());
        postJson(url(p), other.auth(), session(TODAY, "")).andExpect(status().isNotFound());
        postJson(url(p), OTHER_DOCTOR, session(TODAY, "")).andExpect(status().isNotFound());
        int after = jdbc.sql("select count(*) from audit_event where outcome = 'denied' and patient_id = ?")
            .param(p.patientId()).query(Integer.class).single();
        assertThat(after).isEqualTo(before + 5);
    }

    // ---- edit history (B133) -------------------------------------------------

    @Test
    void editsKeepHistoryAndUseOptimisticLocking() throws Exception {
        Person p = newPatient();
        String id = id(postJson(url(p), p.auth(), session(TODAY, "")).andExpect(status().isCreated()));
        String edit = "{\"version\":%d,\"session\":" + session(TODAY, ",\"notes\":\"corrected\"").replace("\"notes\":\"demo\",", "") + "}";

        putJson(url(p) + "/" + id, p.auth(), edit.formatted(0)).andExpect(status().isOk())
            .andExpect(jsonPath("$.version").value(1))
            .andExpect(jsonPath("$.notes").value("corrected"));
        // stale version
        putJson(url(p) + "/" + id, p.auth(), edit.formatted(0)).andExpect(status().isConflict());

        mvc.perform(get(url(p) + "/" + id + "/history").with(DOCTOR)).andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].operation").value("U"))
            .andExpect(jsonPath("$[0].previous.notes").value("demo"))
            .andExpect(jsonPath("$[0].version").value(0));
        int audited = jdbc.sql("select count(*) from audit_event where resource_id = ?::uuid and action = 'update' and outcome = 'allowed'")
            .param(id).query(Integer.class).single();
        assertThat(audited).isEqualTo(1);
    }

    @Test
    void patientCannotRewriteClinicOrDeviceEntriesButDoctorCan() throws Exception {
        Person p = newPatient();
        String clinicId = id(postJson(url(p), DOCTOR, session(TODAY, "")).andExpect(status().isCreated()));
        String edit = "{\"version\":0,\"session\":" + session(TODAY, "") + "}";
        putJson(url(p) + "/" + clinicId, p.auth(), edit).andExpect(status().isForbidden());
        putJson(url(p) + "/" + clinicId, DOCTOR, edit).andExpect(status().isOk());

        // A caregiver cannot edit the patient's own entry.
        Person writer = caregiverWith(p, "dialysis", "dialysis-entry");
        String patientId = id(postJson(url(p), p.auth(), session(YESTERDAY, "")).andExpect(status().isCreated()));
        putJson(url(p) + "/" + patientId, writer.auth(), "{\"version\":0,\"session\":" + session(YESTERDAY, "") + "}")
            .andExpect(status().isForbidden());
        // Unknown session → 404
        putJson(url(p) + "/" + UUID.randomUUID(), DOCTOR, edit).andExpect(status().isNotFound());
    }

    // ---- mock device import (B134) and no device control (B135) -------------

    @Test
    void mockImportIsStoredAsDeviceAndKeptDistinct() throws Exception {
        Person p = newPatient();
        postJson(url(p), p.auth(), session(TODAY, "")).andExpect(status().isCreated());
        postJson(url(p) + "/mock-import", DOCTOR,
                "{\"batch\":\"demo-1\",\"sessions\":[" + session(YESTERDAY, ",\"measuredFluidRemovalMl\":2000") + "]}")
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$[0].source").value("DEVICE"))
            .andExpect(jsonPath("$[0].verification").value("UNVERIFIED"))
            .andExpect(jsonPath("$[0].deviceRef").value("mock:demo-1"));
        mvc.perform(get(url(p)).with(p.auth()))
            .andExpect(jsonPath("$[?(@.source=='DEVICE')]", hasSize(1)))
            .andExpect(jsonPath("$[?(@.source=='PATIENT')]", hasSize(1)));
        // A patient cannot rewrite a device record.
        String deviceId = JsonPath.read(mvc.perform(get(url(p)).param("to", YESTERDAY).with(p.auth()))
            .andReturn().getResponse().getContentAsString(), "$[0].id");
        putJson(url(p) + "/" + deviceId, p.auth(), "{\"version\":0,\"session\":" + session(YESTERDAY, "") + "}")
            .andExpect(status().isForbidden());
        // Caregivers cannot import; bad batch names and empty imports are rejected.
        Person writer = caregiverWith(p, "dialysis", "dialysis-entry");
        postJson(url(p) + "/mock-import", writer.auth(), "{\"batch\":\"x\",\"sessions\":[" + session(TODAY, "") + "]}")
            .andExpect(status().isNotFound());
        postJson(url(p) + "/mock-import", DOCTOR, "{\"batch\":\"Real Device 1\",\"sessions\":[" + session(TODAY, "") + "]}")
            .andExpect(status().isBadRequest());
        postJson(url(p) + "/mock-import", DOCTOR, "{\"batch\":\"demo-2\",\"sessions\":[]}").andExpect(status().isBadRequest());
        // A DEVICE row without a batch reference is impossible.
        assertThatThrownBy(() -> jdbc.sql("""
            insert into dialysis_session (id, patient_id, session_date, pre_weight_kg, post_weight_kg, source, entered_by)
            values (?, ?, current_date, 64, 62, 'DEVICE', ?)""").params(UUID.randomUUID(), p.patientId(), p.userId()).update())
            .hasMessageContaining("dialysis_device_ref");
    }

    @Test
    void thereIsNoDeviceControlEndpoint() throws Exception {
        Person p = newPatient();
        for (String path : new String[] {"/start", "/stop", "/commands", "/settings"}) {
            postJson(url(p) + path, DOCTOR, "{}").andExpect(result -> assertThat(result.getResponse().getStatus()).isIn(404, 405));
        }
    }

    // ---- daily readings (A082–A091) -----------------------------------------

    @Test
    void dailyReadingsSeveralPerDayListedByDateAndCode() throws Exception {
        Person p = newPatient();
        String obs = "/api/v1/patients/" + p.patientId() + "/observations";
        String morning = TODAY + "T08:00:00+04:00", evening = TODAY + "T20:00:00+04:00";
        String[][] readings = {
            {"vital", "systolic-bp", "138", "mmHg", morning}, {"vital", "systolic-bp", "131", "mmHg", evening},
            {"vital", "heart-rate", "76", "/min", morning}, {"vital", "blood-glucose", "6.1", "mmol/L", morning},
            {"vital", "body-weight", "63.4", "kg", morning}, {"vital", "body-temperature", "36.7", "Cel", morning},
            {"symptom", "pain-score", "3", "/10", evening}};
        for (String[] r : readings) {
            postJson(obs, p.auth(), "{\"category\":\"%s\",\"code\":\"%s\",\"valueNum\":%s,\"unit\":\"%s\",\"effectiveAt\":\"%s\"}"
                .formatted((Object[]) r)).andExpect(status().isCreated()).andExpect(jsonPath("$.needsReview").value(false));
        }
        postJson(obs, p.auth(), "{\"category\":\"wellbeing\",\"code\":\"how-i-feel\",\"valueText\":\"tired\",\"effectiveAt\":\"" + evening + "\"}")
            .andExpect(status().isCreated());
        // Out-of-range pain or glucose typo is flagged for review, not rejected and not an alert.
        postJson(obs, p.auth(), "{\"category\":\"symptom\",\"code\":\"pain-score\",\"valueNum\":14,\"unit\":\"/10\",\"effectiveAt\":\"" + evening + "\"}")
            .andExpect(jsonPath("$.needsReview").value(true));

        mvc.perform(get(obs).param("code", "systolic-bp").with(DOCTOR)).andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(2)))
            .andExpect(jsonPath("$[0].valueNum").value(131)) // newest first
            .andExpect(jsonPath("$[*].source", everyItem(is("PATIENT"))));
        mvc.perform(get(obs).param("from", TODAY + "T12:00:00+04:00").with(p.auth())).andExpect(jsonPath("$", hasSize(4)));
        mvc.perform(get(obs).with(p.auth())).andExpect(jsonPath("$", hasSize(9)));
    }

    @Test
    void readingsNeedTheVitalsScope() throws Exception {
        Person p = newPatient();
        String obs = "/api/v1/patients/" + p.patientId() + "/observations";
        mvc.perform(get(obs).with(caregiverWith(p, "dialysis").auth())).andExpect(status().isNotFound());
        mvc.perform(get(obs).with(caregiverWith(p, "vitals").auth())).andExpect(status().isOk());
        mvc.perform(get(obs).with(OTHER_DOCTOR)).andExpect(status().isNotFound());
        mvc.perform(get(obs).param("code", "DROP TABLE").with(p.auth())).andExpect(status().isBadRequest());
    }
}
