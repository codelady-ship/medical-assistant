package az.medassist.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Issue #11 — pedigree, restricted genetics, lab results. Synthetic data only. */
@IntegrationTest
@TestPropertySource(properties = {"medassist.features.flags.cpip=true", "medassist.features.flags.notifications=true"})
class CpipTest {

    @Autowired MockMvc mvc;
    @Autowired JdbcClient jdbc;

    record P(UUID userId, UUID patientId, RequestPostProcessor auth, RequestPostProcessor doctor) {}

    P patient() {
        UUID u = UUID.randomUUID(), p = UUID.randomUUID(), d = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, 'patient', 'Demo CPIP')").param(u).update();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, 'doctor', 'Demo Həkim C')").param(d).update();
        jdbc.sql("insert into patient (id, user_id, display_name) values (?, ?, 'Demo CPIP')").params(p, u).update();
        jdbc.sql("insert into care_relationship (practitioner_id, patient_id, kind) values (?, ?, 'treating')").params(d, p).update();
        return new P(u, p, user(u.toString()).roles("PATIENT"), user(d.toString()).roles("DOCTOR"));
    }

    RequestPostProcessor grantee(P p, String role, String purpose, String... scopes) {
        UUID g = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, ?, 'Demo Grantee')").params(g, role).update();
        jdbc.sql("""
            insert into consent (id, patient_id, grantee_id, scopes, purpose, expires_at, granted_by)
            values (?, ?, ?, ?, ?, now() + interval '30 days', ?)""")
            .params(UUID.randomUUID(), p.patientId(), g, scopes, purpose, p.userId()).update();
        return user(g.toString()).roles(role.toUpperCase());
    }

    ResultActions postJson(String url, RequestPostProcessor who, String body) throws Exception {
        return mvc.perform(post(url).with(who).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    String rel(String relative, String side, int degree, int gen, String condition) {
        return """
            {"relative":"%s","side":"%s","degree":%d,"generation":%d,"condition":"%s","ageAtDiagnosis":52}"""
            .formatted(relative, side, degree, gen, condition);
    }

    @Test
    void threeGenerationPedigreeWithCaveatAndDegreeCheck() throws Exception {
        P p = patient();
        String url = "/api/v1/patients/" + p.patientId() + "/family-history";
        postJson(url, p.auth(), rel("mother", "maternal", 1, -1, "Demo xəstəlik A")).andExpect(status().isCreated())
            .andExpect(jsonPath("$.verification", is("UNVERIFIED")));
        postJson(url, p.doctor(), rel("maternal-grandmother", "maternal", 2, -2, "Demo xəstəlik A")).andExpect(status().isCreated())
            .andExpect(jsonPath("$.verification", is("CLINICIAN_CONFIRMED")));
        postJson(url, p.auth(), rel("mother", "maternal", 2, -1, "uyğunsuz dərəcə")).andExpect(status().isBadRequest());
        mvc.perform(get(url).with(p.doctor())).andExpect(status().isOk())
            .andExpect(jsonPath("$.generations", is(3)))
            .andExpect(jsonPath("$.byGeneration['-2']", hasSize(1)))
            .andExpect(jsonPath("$.caveat", containsString("sübut etmir")))
            // structured data only: no risk score or inferred mutation anywhere in the response
            .andExpect(jsonPath("$.risk").doesNotExist());
        mvc.perform(get(url).with(user(UUID.randomUUID().toString()).roles("DOCTOR"))).andExpect(status().isNotFound());
    }

    @Test
    void geneticsAreRestrictedVusIsNeverPathogenicAndGermlineIsSeparate() throws Exception {
        P p = patient();
        String url = "/api/v1/patients/" + p.patientId() + "/genetic-results";
        postJson(url, p.auth(), "{\"testName\":\"Demo panel\",\"origin\":\"germline\"}").andExpect(status().isNotFound());
        postJson(url, p.doctor(), "{\"testName\":\"Demo panel\",\"origin\":\"germline\",\"gene\":\"BRCA2\",\"variant\":\"c.demo\",\"classification\":\"vus\"}")
            .andExpect(status().isBadRequest()); // classification without source
        postJson(url, p.doctor(), """
            {"testName":"Demo panel","origin":"germline","gene":"BRCA2","variant":"c.demo","classification":"vus",
             "interpretationSource":"ClinVar (demo)"}""")
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.displayClassification", containsString("patogen sayılmır")));
        postJson(url, p.doctor(), "{\"testName\":\"Demo tumour panel\",\"origin\":\"somatic\",\"gene\":\"TP53\"}").andExpect(status().isCreated());
        mvc.perform(get(url + "?origin=germline").with(p.auth())).andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].origin", is("germline")));
        // a family member with every other scope still cannot see genetics
        RequestPostProcessor family = grantee(p, "caregiver", "family-monitoring", "summary", "labs", "family-history", "alerts");
        mvc.perform(get(url).with(family)).andExpect(status().isNotFound());
        // genetics never appear in the shared timeline
        assertThat(jdbc.sql("select count(*) from patient_timeline where patient_id = ? and title like '%panel%'")
            .param(p.patientId()).query(Integer.class).single()).isZero();
    }

    @Test
    void geneticsConsentOnlyForCare() throws Exception {
        P p = patient();
        UUID fam = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, 'caregiver', 'Demo')").param(fam).update();
        postJson("/api/v1/consents", p.auth(), """
            {"granteeId":"%s","scopes":["genetics"],"purpose":"family-monitoring","expiresAt":"%s"}""".formatted(fam, java.time.OffsetDateTime.now().plusDays(30)))
            .andExpect(status().isForbidden());
    }

    static final String LAB = """
        {"testCode":"%s","testName":"Kreatinin (demo)","valueNum":%s,"unit":"%s","refLow":45,"refHigh":90,
         "collectedAt":"2026-12-01T08:00:00Z","status":"%s","labName":"Demo Lab","entry":"%s"%s}""";

    @Test
    void labResultsProvenanceUnitsConfirmationImmutabilityAndRangeFlags() throws Exception {
        P p = patient();
        String url = "/api/v1/patients/" + p.patientId() + "/lab-results";
        // PDF extraction must be confirmed by the user before saving (B182)
        postJson(url, p.auth(), LAB.formatted("creatinine", "120", "µmol/L", "confirmed", "pdf-confirmed", "")).andExpect(status().isBadRequest());
        String id = JsonPath.read(postJson(url, p.auth(), LAB.formatted("creatinine", "120", "µmol/L", "confirmed", "pdf-confirmed", ",\"userConfirmed\":true"))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.rangeFlag", is("above-range")))
            .andExpect(jsonPath("$.source", is("PATIENT"))).andExpect(jsonPath("$.verification", is("UNVERIFIED")))
            .andReturn().getResponse().getContentAsString(), "$.id");
        // wrong unit for a known code (B183)
        postJson(url, p.doctor(), LAB.formatted("creatinine", "1.2", "mmol/L", "confirmed", "manual", "")).andExpect(status().isBadRequest());
        // patients cannot type values manually; labs cannot pretend to be manual
        postJson(url, p.auth(), LAB.formatted("creatinine", "80", "µmol/L", "confirmed", "manual", "")).andExpect(status().isBadRequest());
        // a laboratory with lab-entry consent pushes a source-verified amendment
        RequestPostProcessor lab = grantee(p, "lab", "care", "lab-entry");
        postJson(url, lab, LAB.formatted("creatinine", "80", "µmol/L", "amended", "lab-push", ",\"amends\":\"" + id + "\""))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.verification", is("SOURCE_VERIFIED")))
            .andExpect(jsonPath("$.rangeFlag", is("in-range")));
        // the lab never reads the record
        mvc.perform(get(url).with(lab)).andExpect(status().isNotFound());
        // an unknown test code is accepted but flagged for review
        postJson(url, p.doctor(), LAB.formatted("demo-marker", "3", "U/L", "preliminary", "manual", ""))
            .andExpect(jsonPath("$.needsReview", is(true)));
        mvc.perform(get(url + "?code=creatinine").with(p.auth())).andExpect(jsonPath("$", hasSize(2)))
            .andExpect(jsonPath("$[1].amends", is(id)));
        // values are never altered (A152)
        assertThatThrownBy(() -> jdbc.sql("update lab_result set value_num = 1 where id = ?::uuid").param(id).update())
            .hasMessageContaining("immutable");
        // A137: the patient got a "new result" notification for the lab's push (not for their own upload)
        assertThat(jdbc.sql("select count(*) from notification where recipient_id = ? and kind = 'lab-result'").param(p.userId())
            .query(Integer.class).single()).isEqualTo(2); // lab push + doctor's manual entry
    }

    @Test
    void labConsentCannotIncludeReadScopes() throws Exception {
        P p = patient();
        UUID lab = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, 'lab', 'Demo Lab')").param(lab).update();
        postJson("/api/v1/consents", p.auth(), """
            {"granteeId":"%s","scopes":["lab-entry","labs"],"purpose":"care","expiresAt":"%s"}""".formatted(lab, java.time.OffsetDateTime.now().plusDays(30)))
            .andExpect(status().isForbidden());
    }
}
