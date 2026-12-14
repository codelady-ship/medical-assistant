package az.medassist.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.is;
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
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/**
 * Issue #68 — partner dialysis-centre staff enter sessions only with the patient's separate "dialysis-entry"
 * consent; every attempt is audited with source CENTRE; revoking stops further writes. Synthetic data only.
 */
@IntegrationTest
@TestPropertySource(properties = {"medassist.features.flags.dialysis=true", "medassist.auth.demo-code=246810",
    "medassist.features.flags.fhir=true", "medassist.features.flags.clinical-alerts=true"})
class CentreStaffEntryTest {

    static final String TODAY = LocalDate.now(ZoneId.of("Asia/Baku")).toString();

    @Autowired MockMvc mvc;
    @Autowired JdbcClient jdbc;

    record Person(UUID userId, UUID patientId, RequestPostProcessor auth) {}

    Person newPatient() {
        UUID u = UUID.randomUUID(), p = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, 'patient', 'Demo Dializ')").param(u).update();
        jdbc.sql("insert into patient (id, user_id, display_name) values (?, ?, 'Demo Dializ')").params(p, u).update();
        return new Person(u, p, user(u.toString()).roles("PATIENT"));
    }

    Person newUser(String role) {
        UUID u = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, ?, 'Demo İşçi')").params(u, role).update();
        return new Person(u, null, user(u.toString()).roles(role.toUpperCase()));
    }

    ResultActions postJson(String url, RequestPostProcessor who, String body) throws Exception {
        return mvc.perform(post(url).with(who).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    static String url(UUID patientId) { return "/api/v1/patients/" + patientId + "/dialysis-sessions"; }

    static String session() {
        return """
            {"date":"%s","preWeightKg":64.2,"postWeightKg":62.0,"preSystolic":145,"preDiastolic":88,"durationMin":240}"""
            .formatted(TODAY);
    }

    ResultActions grant(Person patient, UUID grantee, String scopes, String purpose) throws Exception {
        return postJson("/api/v1/consents", patient.auth(), """
            {"granteeId":"%s","scopes":[%s],"purpose":"%s","expiresAt":"%s"}"""
            .formatted(grantee, scopes, purpose, OffsetDateTime.now().plusDays(30)));
    }

    String grantEntry(Person patient, Person staff) throws Exception {
        return JsonPath.read(grant(patient, staff.userId(), "\"dialysis-entry\"", "care").andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString(), "$.id");
    }

    List<Map<String, Object>> audit(UUID actor) {
        return jdbc.sql("""
                select actor_role, action, resource_id, outcome, legal_basis, entry_source from audit_event
                where actor_id = ? and resource_type = 'dialysis_session' order by id""")
            .param(actor).query().listOfRows();
    }

    @Test
    void centreStaffWithConsentEntersSessionShownAsCentreAndAudited() throws Exception {
        Person p = newPatient(), staff = newUser("centre_staff");
        grantEntry(p, staff);
        String body = postJson(url(p.patientId()), staff.auth(), session().replace("}", ",\"source\":\"CLINIC\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.source").value("CENTRE"))              // set by the server, never by the client
            .andExpect(jsonPath("$.verification").value("UNVERIFIED"))
            .andExpect(jsonPath("$.enteredBy").value(staff.userId().toString()))
            .andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(body, "$.id");

        var rows = audit(staff.userId());
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0)).containsEntry("actor_role", "centre_staff").containsEntry("action", "create")
            .containsEntry("outcome", "allowed").containsEntry("legal_basis", "CONSENT").containsEntry("entry_source", "CENTRE")
            .containsEntry("resource_id", UUID.fromString(id));

        // The patient sees the centre entry with its source; it stays the treating team's to confirm.
        mvc.perform(get(url(p.patientId())).with(p.auth())).andExpect(status().isOk())
            .andExpect(jsonPath("$[0].source").value("CENTRE"));
    }

    @Test
    void centreStaffWithoutConsentIsRefusedAndTheRefusalIsAudited() throws Exception {
        Person p = newPatient(), staff = newUser("centre_staff"), other = newPatient();
        grantEntry(other, staff);                                          // consent for another patient does not count
        postJson(url(p.patientId()), staff.auth(), session()).andExpect(status().isNotFound());
        assertThat(jdbc.sql("select count(*) from dialysis_session where patient_id = ?").param(p.patientId())
            .query(Integer.class).single()).isZero();
        var rows = audit(staff.userId());
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0)).containsEntry("action", "create").containsEntry("outcome", "denied")
            .containsEntry("entry_source", "CENTRE");
    }

    @Test
    void revokingTheConsentStopsFurtherWritesImmediately() throws Exception {
        Person p = newPatient(), staff = newUser("centre_staff");
        String consent = grantEntry(p, staff);
        String id = JsonPath.read(postJson(url(p.patientId()), staff.auth(), session()).andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString(), "$.id");

        mvc.perform(post("/api/v1/consents/" + consent + "/revoke").with(p.auth())).andExpect(status().isNoContent());

        postJson(url(p.patientId()), staff.auth(), session()).andExpect(status().isNotFound());
        mvc.perform(put(url(p.patientId()) + "/" + id).with(staff.auth())
                .contentType(MediaType.APPLICATION_JSON).content("{\"version\":0,\"session\":" + session() + "}"))
            .andExpect(status().isNotFound());
        assertThat(audit(staff.userId())).extracting(r -> r.get("outcome")).containsExactly("allowed", "denied", "denied");
        assertThat(audit(staff.userId())).allSatisfy(r -> assertThat(r).containsEntry("entry_source", "CENTRE"));
    }

    @Test
    void centreStaffNeverReadsTheRecordAndCanOnlyBeGivenDialysisEntry() throws Exception {
        Person p = newPatient(), staff = newUser("centre_staff");
        grant(p, staff.userId(), "\"dialysis-entry\",\"dialysis\"", "care").andExpect(status().isForbidden());
        grant(p, staff.userId(), "\"summary\"", "care").andExpect(status().isForbidden());
        grant(p, staff.userId(), "\"dialysis-entry\"", "family-monitoring").andExpect(status().isForbidden());
        grantEntry(p, staff);
        mvc.perform(get(url(p.patientId())).with(staff.auth())).andExpect(status().isNotFound());
        for (String path : List.of("", "/timeline", "/observations")) {
            mvc.perform(get("/api/v1/patients/" + p.patientId() + path).with(staff.auth()))
                .andExpect(r -> assertThat(r.getResponse().getStatus()).isIn(403, 404));
        }
        // A centre consent is not a device/clinic import right either.
        postJson(url(p.patientId()) + "/mock-import", staff.auth(), "{\"batch\":\"x1\",\"sessions\":[" + session() + "]}")
            .andExpect(status().isNotFound());
        assertThat(audit(staff.userId())).filteredOn(r -> "import".equals(r.get("action"))).singleElement()
            .satisfies(r -> assertThat(r).containsEntry("outcome", "denied").containsEntry("entry_source", "CENTRE"));
        assertThat(jdbc.sql("select count(*) from dialysis_session where patient_id = ?").param(p.patientId())
            .query(Integer.class).single()).isZero();
    }

    String create(Person p, RequestPostProcessor who) throws Exception {
        return JsonPath.read(postJson(url(p.patientId()), who, session()).andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString(), "$.id");
    }

    ResultActions edit(Person p, RequestPostProcessor who, String id, int version) throws Exception {
        return mvc.perform(put(url(p.patientId()) + "/" + id).with(who).contentType(MediaType.APPLICATION_JSON)
            .content("{\"version\":" + version + ",\"session\":" + session().replace("64.2", "64.8") + "}"));
    }

    @Test
    void centreStaffEditOnlyTheirOwnUnverifiedEntries() throws Exception {
        Person p = newPatient(), staff = newUser("centre_staff"), otherStaff = newUser("centre_staff");
        grantEntry(p, staff);
        grantEntry(p, otherStaff);
        String own = create(p, staff.auth()), patients = create(p, p.auth()), others = create(p, otherStaff.auth());

        edit(p, staff.auth(), own, 0).andExpect(status().isOk())
            .andExpect(jsonPath("$.preWeightKg").value(64.8)).andExpect(jsonPath("$.source").value("CENTRE"))
            .andExpect(jsonPath("$.version").value(1));
        edit(p, staff.auth(), patients, 0).andExpect(status().isForbidden());
        edit(p, staff.auth(), others, 0).andExpect(status().isForbidden());

        var updates = audit(staff.userId()).stream().filter(r -> "update".equals(r.get("action"))).toList();
        assertThat(updates).extracting(r -> r.get("outcome")).containsExactly("allowed", "denied", "denied");
        assertThat(updates).allSatisfy(r -> assertThat(r).containsEntry("entry_source", "CENTRE"));
        assertThat(updates.get(1)).containsEntry("resource_id", UUID.fromString(patients));
        assertThat(updates.get(2)).containsEntry("resource_id", UUID.fromString(others));
    }

    @Test
    void anExpiredConsentIsRefused() throws Exception {
        Person p = newPatient(), staff = newUser("centre_staff");
        jdbc.sql("""
            insert into consent (id, patient_id, grantee_id, scopes, purpose, expires_at, granted_by, created_at)
            values (?, ?, ?, array['dialysis-entry'], 'care', now() - interval '1 minute', ?, now() - interval '2 days')""")
            .params(UUID.randomUUID(), p.patientId(), staff.userId(), p.userId()).update();
        postJson(url(p.patientId()), staff.auth(), session()).andExpect(status().isNotFound());
        assertThat(audit(staff.userId())).singleElement()
            .satisfies(r -> assertThat(r).containsEntry("outcome", "denied").containsEntry("entry_source", "CENTRE"));
    }

    @Test
    void centreStaffCannotExportFhirOrSeeAlerts() throws Exception {
        Person p = newPatient(), staff = newUser("centre_staff");
        grantEntry(p, staff);
        mvc.perform(get("/api/v1/patients/" + p.patientId() + "/fhir-bundle").with(p.auth())).andExpect(status().isOk());
        for (String path : List.of("/fhir-bundle", "/alerts", "/alert-rules")) {
            mvc.perform(get("/api/v1/patients/" + p.patientId() + path).with(staff.auth()))
                .andExpect(r -> assertThat(r.getResponse().getStatus()).as(path).isIn(403, 404));
        }
        postJson("/api/v1/consents", p.auth(), """
            {"granteeId":"%s","scopes":[],"purpose":"care","expiresAt":"%s"}""".formatted(staff.userId(), OffsetDateTime.now().plusDays(1)))
            .andExpect(status().isBadRequest());
    }

    @Test
    void otherRolesWithADialysisEntryConsentAreRefused() throws Exception {
        Person p = newPatient();
        for (String role : List.of("pharmacist", "researcher", "lab", "admin")) {
            Person who = newUser(role);
            // inserted directly: the consent API would not even allow these grants
            jdbc.sql("""
                insert into consent (id, patient_id, grantee_id, scopes, purpose, expires_at, granted_by)
                values (?, ?, ?, array['dialysis-entry'], 'care', now() + interval '30 days', ?)""")
                .params(UUID.randomUUID(), p.patientId(), who.userId(), p.userId()).update();
            postJson(url(p.patientId()), who.auth(), session()).andExpect(status().isNotFound());
        }
        assertThat(jdbc.sql("select count(*) from dialysis_session where patient_id = ?").param(p.patientId())
            .query(Integer.class).single()).isZero();
    }

    @Test
    void seededDemoCentreStaffSignsInWithJwtAndEntersForDemoPatientOne() throws Exception {
        String ch = JsonPath.read(mvc.perform(post("/api/v1/auth/otp/start").contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"+994000000301\"}")).andExpect(status().isAccepted())
            .andReturn().getResponse().getContentAsString(), "$.challengeId");
        String token = JsonPath.read(mvc.perform(post("/api/v1/auth/otp/verify").contentType(MediaType.APPLICATION_JSON)
                .content("{\"challengeId\":\"" + ch + "\",\"code\":\"246810\"}")).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString(), "$.accessToken");
        mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + token)).andExpect(jsonPath("$.roles[0]", is("centre_staff")));
        String patientOne = "00000000-0000-4000-8000-000000000001";
        mvc.perform(post("/api/v1/patients/" + patientOne + "/dialysis-sessions").header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).content(session()))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.source").value("CENTRE"));
        // patient 2 gave no consent
        mvc.perform(post("/api/v1/patients/00000000-0000-4000-8000-000000000002/dialysis-sessions")
                .header("Authorization", "Bearer " + token).contentType(MediaType.APPLICATION_JSON).content(session()))
            .andExpect(status().isNotFound());
    }
}
