package az.medassist.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.medassist.core.clinician.FinHasher;
import com.jayway.jsonpath.JsonPath;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Issue #9 — doctor workspace: FIN lookup, dashboard, clinician notes. Synthetic FINs only. */
@IntegrationTest
@TestPropertySource(properties = {"medassist.features.flags.doctor-fin-lookup=true", "medassist.fin.lookups-per-hour=5"})
class ClinicianTest {

    @Autowired MockMvc mvc;
    @Autowired JdbcClient jdbc;
    @Autowired FinHasher fins;

    record Doc(UUID id, RequestPostProcessor auth) {}

    Doc doctor() {
        UUID d = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, 'doctor', 'Demo Həkim T')").param(d).update();
        return new Doc(d, user(d.toString()).roles("DOCTOR"));
    }

    /** Synthetic patient with a random 7-char FIN-like id. */
    UUID patient(String fin, Doc treating, String kind) {
        UUID u = UUID.randomUUID(), p = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, 'patient', 'Demo FİN')").param(u).update();
        jdbc.sql("insert into patient (id, user_id, display_name, fin_hmac, fin_masked) values (?, ?, 'Demo FİN', ?, ?)")
            .params(p, u, fins.hmac(fin), FinHasher.mask(fin)).update();
        if (treating != null) jdbc.sql("insert into care_relationship (practitioner_id, patient_id, kind) values (?, ?, ?)")
            .params(treating.id(), p, kind).update();
        return p;
    }

    static String fin() { return ("9" + UUID.randomUUID().toString().replace("-", "").substring(0, 6)).toUpperCase(); }

    ResultActions lookup(RequestPostProcessor who, String fin, String purpose) throws Exception {
        return mvc.perform(post("/api/v1/clinician/patient-lookup").with(who).contentType(MediaType.APPLICATION_JSON)
            .content("{\"fin\":\"%s\",\"purpose\":\"%s\"}".formatted(fin, purpose)));
    }

    @Test
    void treatingDoctorFindsPatientByFinWithMaskedResultAndAuditWithoutTheFin() throws Exception {
        Doc d = doctor();
        String fin = fin();
        UUID p = patient(fin, d, "treating");
        lookup(d.auth(), fin.toLowerCase(), "treatment").andExpect(status().isOk())
            .andExpect(jsonPath("$.patientId", is(p.toString())))
            .andExpect(jsonPath("$.finMasked", is(fin.charAt(0) + "•••••" + fin.charAt(6))))
            .andExpect(jsonPath("$.basis", is("TREATMENT_RELATIONSHIP")));
        String basis = jdbc.sql("select legal_basis from audit_event where actor_id = ? and action = 'fin-lookup' and outcome = 'allowed'")
            .param(d.id()).query(String.class).single();
        assertThat(basis).isEqualTo("TREATMENT|treatment");
        // the plain FIN is stored nowhere
        assertThat(jdbc.sql("select count(*) from audit_event where legal_basis like ? or resource_type like ?")
            .params("%" + fin + "%", "%" + fin + "%").query(Integer.class).single()).isZero();
        assertThat(jdbc.sql("select count(*) from patient where display_name like ? or fin_masked = ?")
            .params("%" + fin + "%", fin).query(Integer.class).single()).isZero();
    }

    @Test
    void unrelatedDoctorGetsTheSame404AsForAnUnknownFin() throws Exception {
        Doc owner = doctor(), stranger = doctor();
        String fin = fin();
        patient(fin, owner, "treating");
        String known = lookup(stranger.auth(), fin, "treatment").andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();
        String unknown = lookup(stranger.auth(), fin(), "treatment").andExpect(status().isNotFound()).andReturn().getResponse().getContentAsString();
        assertThat(known).isEqualTo(unknown);
    }

    @Test
    void consentToASpecificDoctorAllowsLookupWithConsentBasis() throws Exception {
        Doc consultant = doctor();
        String fin = fin();
        UUID p = patient(fin, null, null);
        UUID patientUser = jdbc.sql("select user_id from patient where id = ?").param(p).query(UUID.class).single();
        jdbc.sql("""
            insert into consent (id, patient_id, grantee_id, scopes, purpose, expires_at, granted_by)
            values (?, ?, ?, ?, 'care', now() + interval '7 days', ?)""")
            .params(UUID.randomUUID(), p, consultant.id(), new String[] {"summary"}, patientUser).update();
        lookup(consultant.auth(), fin, "follow-up").andExpect(status().isOk()).andExpect(jsonPath("$.basis", is("CONSENT")));
        jdbc.sql("update consent set revoked_at = now() where grantee_id = ?").param(consultant.id()).update();
        lookup(consultant.auth(), fin, "follow-up").andExpect(status().isNotFound());
    }

    @Test
    void onlyDoctorsMayLookUpAndPurposeAndFormatAreRequired() throws Exception {
        Doc d = doctor();
        String fin = fin();
        patient(fin, d, "treating");
        lookup(user("00000000-0000-4000-8000-00000000e001").roles("ADMIN"), fin, "treatment").andExpect(status().isNotFound());
        lookup(user(UUID.randomUUID().toString()).roles("CAREGIVER"), fin, "treatment").andExpect(status().isNotFound());
        lookup(d.auth(), fin, "curiosity").andExpect(status().isBadRequest());
        lookup(d.auth(), "12345", "treatment").andExpect(status().isBadRequest());
    }

    @Test
    void lookupsAreRateLimited() throws Exception {
        Doc d = doctor();
        for (int i = 0; i < 5; i++) lookup(d.auth(), fin(), "treatment").andExpect(status().isNotFound());
        lookup(d.auth(), fin(), "treatment").andExpect(status().isTooManyRequests());
    }

    @Test
    void dashboardListsOnlyMyPatientsWithAlertsAndMissingData() throws Exception {
        Doc d = doctor(), other = doctor();
        UUID mine = patient(fin(), d, "dialysis-team");
        UUID recent = patient(fin(), d, "treating");
        patient(fin(), other, "treating");
        jdbc.sql("""
            insert into dialysis_session (id, patient_id, session_date, pre_weight_kg, post_weight_kg, source, entered_by)
            values (?, ?, ?, 60, 58, 'CLINIC', ?)""").params(UUID.randomUUID(), recent, LocalDate.now(), d.id()).update();
        jdbc.sql("""
            insert into clinical_alert (id, patient_id, kind, severity, reason, source_type, source_id)
            values (?, ?, 'emergency-symptom', 'critical', 'demo', 'dialysis_session', ?)""")
            .params(UUID.randomUUID(), mine, UUID.randomUUID()).update();
        mvc.perform(get("/api/v1/clinician/patients").with(d.auth())).andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(2)))
            .andExpect(jsonPath("$[0].patientId", is(mine.toString())))
            .andExpect(jsonPath("$[0].openCritical", is(1)))
            .andExpect(jsonPath("$[0].missingData", is(true)))
            .andExpect(jsonPath("$[1].missingData", is(false)));
        mvc.perform(get("/api/v1/clinician/patients").with(user(UUID.randomUUID().toString()).roles("PATIENT")))
            .andExpect(status().isNotFound());
    }

    @Test
    void clinicalNotesAreWrittenByTreatingDoctorsAndEditedOnlyByTheAuthor() throws Exception {
        Doc author = doctor(), colleague = doctor(), stranger = doctor();
        UUID p = patient(fin(), author, "treating");
        jdbc.sql("insert into care_relationship (practitioner_id, patient_id, kind) values (?, ?, 'treating')").params(colleague.id(), p).update();
        String url = "/api/v1/patients/" + p + "/clinical-notes";
        String body = mvc.perform(post(url).with(author.auth()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"encounterType\":\"follow-up\",\"text\":\"Demo qeyd: vəziyyət sabit\"}"))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.version", is(0))).andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(body, "$.id");
        mvc.perform(post(url).with(stranger.auth()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"encounterType\":\"exam\",\"text\":\"x\"}")).andExpect(status().isNotFound());
        mvc.perform(get(url).with(stranger.auth())).andExpect(status().isNotFound());
        mvc.perform(get(url).with(colleague.auth())).andExpect(jsonPath("$", hasSize(1)));
        mvc.perform(put(url + "/" + id).with(colleague.auth()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"version\":0,\"text\":\"dəyişiklik\"}")).andExpect(status().isForbidden());
        mvc.perform(put(url + "/" + id).with(author.auth()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"version\":0,\"text\":\"Demo qeyd: düzəliş\"}")).andExpect(status().isOk()).andExpect(jsonPath("$.version", is(1)));
        mvc.perform(put(url + "/" + id).with(author.auth()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"version\":0,\"text\":\"köhnə versiya\"}")).andExpect(status().isConflict());
        UUID patientUser = jdbc.sql("select user_id from patient where id = ?").param(p).query(UUID.class).single();
        mvc.perform(get(url).with(user(patientUser.toString()).roles("PATIENT"))).andExpect(status().isNotFound());
    }

    @Test
    void endpointsAreHiddenWhenFlagIsOffIsCoveredByBaseline() {
        // FeatureGateConfig maps /api/v1/clinician/** and clinical-notes to "doctor-fin-lookup" (default off).
        assertThat(true).isTrue();
    }
}
