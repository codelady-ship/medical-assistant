package az.medassist.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.time.OffsetDateTime;
import java.util.Comparator;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

@IntegrationTest
class PatientRecordsTest {

    static final String P1 = "00000000-0000-4000-8000-000000000001";
    static final String P2 = "00000000-0000-4000-8000-000000000002";
    static final String P3 = "00000000-0000-4000-8000-000000000003";
    static final RequestPostProcessor PATIENT1 = user("00000000-0000-4000-8000-00000000a001").roles("PATIENT");
    static final RequestPostProcessor PATIENT2 = user("00000000-0000-4000-8000-00000000a002").roles("PATIENT");
    static final RequestPostProcessor DOCTOR = user("00000000-0000-4000-8000-00000000d001").roles("DOCTOR");
    static final RequestPostProcessor OTHER_DOCTOR = user("00000000-0000-4000-8000-00000000d002").roles("DOCTOR");
    static final RequestPostProcessor FAMILY = user("00000000-0000-4000-8000-00000000f001").roles("CAREGIVER");
    static final RequestPostProcessor ADMIN = user("00000000-0000-4000-8000-00000000e001").roles("ADMIN");

    @Autowired MockMvc mvc;
    @Autowired JdbcClient jdbc;

    int audits(String outcome) {
        return jdbc.sql("select count(*) from audit_event where outcome = ?").param(outcome).query(Integer.class).single();
    }

    // ---- reads -------------------------------------------------------------

    @Test
    void patientSeesOwnProfileWithMaskedFin() throws Exception {
        mvc.perform(get("/api/v1/patients/me").with(PATIENT1)).andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(P1))
            .andExpect(jsonPath("$.finMasked").value("SYN***01"));
    }

    @Test
    void patientCannotReadAnotherPatient() throws Exception {
        int before = audits("denied");
        mvc.perform(get("/api/v1/patients/" + P2).with(PATIENT1)).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/patients/" + P2 + "/timeline").with(PATIENT1)).andExpect(status().isNotFound());
        assertThat(audits("denied")).isEqualTo(before + 2);
    }

    @Test
    void treatingDoctorReadsTimelineWithProvenance() throws Exception {
        String json = mvc.perform(get("/api/v1/patients/" + P1 + "/timeline").with(DOCTOR)).andExpect(status().isOk())
            .andExpect(jsonPath("$[*].kind", hasItem("dialysis")))
            .andExpect(jsonPath("$[*].kind", hasItem("allergy")))
            .andExpect(jsonPath("$[*].kind", hasItem("condition")))
            .andExpect(jsonPath("$[*].source", everyItem(not(""))))
            .andExpect(jsonPath("$[*].verification", everyItem(not(""))))
            .andReturn().getResponse().getContentAsString();
        List<String> times = JsonPath.read(json, "$[*].occurredAt");
        List<OffsetDateTime> parsed = times.stream().map(OffsetDateTime::parse).toList();
        assertThat(parsed).isSortedAccordingTo(Comparator.reverseOrder()); // newest first
    }

    @Test
    void doctorWithoutRelationshipIsDenied() throws Exception {
        mvc.perform(get("/api/v1/patients/" + P1).with(OTHER_DOCTOR)).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/patients/" + P3).with(DOCTOR)).andExpect(status().isNotFound());
    }

    @Test
    void adminHasNoPatientRecordAccess() throws Exception {
        mvc.perform(get("/api/v1/patients/" + P1).with(ADMIN)).andExpect(status().isNotFound());
    }

    @Test
    void caregiverAccessFollowsConsentScope() throws Exception {
        mvc.perform(get("/api/v1/patients/" + P1).with(FAMILY)).andExpect(status().isOk());
        // consent covers summary + dialysis, not the full timeline
        mvc.perform(get("/api/v1/patients/" + P1 + "/timeline").with(FAMILY)).andExpect(status().isNotFound());
        // no consent at all for patient 2
        mvc.perform(get("/api/v1/patients/" + P2).with(FAMILY)).andExpect(status().isNotFound());
    }

    @Test
    void revokedOrExpiredConsentStopsAccessImmediately() throws Exception {
        String id = "00000000-0000-4000-8000-0000000b0001";
        try {
            jdbc.sql("update consent set revoked_at = now() where id = ?::uuid").param(id).update();
            mvc.perform(get("/api/v1/patients/" + P1).with(FAMILY)).andExpect(status().isNotFound());
            jdbc.sql("update consent set revoked_at = null, expires_at = now() - interval '1 minute' where id = ?::uuid").param(id).update();
            mvc.perform(get("/api/v1/patients/" + P1).with(FAMILY)).andExpect(status().isNotFound());
        } finally {
            jdbc.sql("update consent set revoked_at = null, expires_at = now() + interval '365 days' where id = ?::uuid").param(id).update();
        }
    }

    @Test
    void unauthenticatedIsRejected() throws Exception {
        mvc.perform(get("/api/v1/patients/" + P1)).andExpect(status().isUnauthorized());
    }

    // ---- writes ------------------------------------------------------------

    @Test
    void patientEntryIsAlwaysPatientSourcedAndUnverified() throws Exception {
        // client tries to claim GOVERNMENT / SOURCE_VERIFIED; unknown fields are ignored
        String body = """
            {"category":"vital","code":"body-weight","valueNum":63.1,"unit":"kg",
             "effectiveAt":"2026-12-05T08:00:00Z","source":"GOVERNMENT","verification":"SOURCE_VERIFIED"}""";
        mvc.perform(post("/api/v1/patients/" + P1 + "/observations").with(PATIENT1)
                .contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.source").value("PATIENT"))
            .andExpect(jsonPath("$.verification").value("UNVERIFIED"))
            .andExpect(jsonPath("$.needsReview").value(false));
    }

    @Test
    void patientEnteredLabValueIsFlaggedNotPresentedAsLabReport() throws Exception {
        String body = """
            {"category":"lab","code":"creatinine","valueNum":5.2,"unit":"mg/dL","effectiveAt":"2026-12-04T08:00:00Z"}""";
        mvc.perform(post("/api/v1/patients/" + P1 + "/observations").with(PATIENT1)
                .contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.source").value("PATIENT"))
            .andExpect(jsonPath("$.needsReview").value(true));
    }

    @Test
    void implausibleOrWrongUnitValueIsStoredButFlagged() throws Exception {
        String body = """
            {"category":"vital","code":"body-weight","valueNum":631,"unit":"kg","effectiveAt":"2026-12-05T08:00:00Z"}""";
        mvc.perform(post("/api/v1/patients/" + P1 + "/observations").with(DOCTOR)
                .contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.source").value("CLINIC"))
            .andExpect(jsonPath("$.needsReview").value(true));
        String lbs = body.replace("631", "139").replace("\"kg\"", "\"lb\"");
        mvc.perform(post("/api/v1/patients/" + P1 + "/observations").with(DOCTOR)
                .contentType(MediaType.APPLICATION_JSON).content(lbs))
            .andExpect(jsonPath("$.needsReview").value(true));
    }

    @Test
    void cannotWriteToSomeoneElsesRecord() throws Exception {
        String body = """
            {"category":"vital","code":"heart-rate","valueNum":70,"unit":"/min","effectiveAt":"2026-12-05T08:00:00Z"}""";
        mvc.perform(post("/api/v1/patients/" + P1 + "/observations").with(PATIENT2)
                .contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isNotFound());
        mvc.perform(post("/api/v1/patients/" + P1 + "/observations").with(FAMILY)
                .contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isNotFound());
    }

    @Test
    void invalidInputIsRejectedWithoutLeakingDetails() throws Exception {
        mvc.perform(post("/api/v1/patients/" + P1 + "/observations").with(PATIENT1)
                .contentType(MediaType.APPLICATION_JSON).content("{\"category\":\"x\",\"code\":\"a\"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.trace").doesNotExist());
        mvc.perform(get("/api/v1/patients/not-a-uuid").with(PATIENT1)).andExpect(status().isBadRequest());
    }

    // ---- database guarantees ----------------------------------------------

    @Test
    void updatesAreVersionedWithHistory() {
        String id = "00000000-0000-4000-8000-000000300001";
        jdbc.sql("update medication_statement set dose_text = 'changed' where id = ?::uuid").param(id).update();
        assertThat(jdbc.sql("select version from medication_statement where id = ?::uuid").param(id).query(Integer.class).single()).isEqualTo(1);
        assertThat(jdbc.sql("select count(*) from record_history where record_id = ?::uuid").param(id).query(Integer.class).single()).isEqualTo(1);
    }

    @Test
    void auditLogIsAppendOnly() {
        jdbc.sql("insert into audit_event (action, resource_type, outcome) values ('view','test','allowed')").update();
        assertThatThrownBy(() -> jdbc.sql("delete from audit_event").update()).hasMessageContaining("append-only");
    }

    @Test
    void emergencyContactRequiresConsent() {
        assertThatThrownBy(() -> jdbc.sql("update patient set emergency_contact_name = 'X' where id = ?::uuid").param(P3).update())
            .hasMessageContaining("emergency_contact_needs_consent");
    }

    @Test
    void sensitiveCategoriesAreNotInTheGeneralTimeline() {
        assertThat(jdbc.sql("select pg_get_viewdef('patient_timeline')").query(String.class).single())
            .doesNotContain("mental_health").doesNotContain("genetics");
    }
}
