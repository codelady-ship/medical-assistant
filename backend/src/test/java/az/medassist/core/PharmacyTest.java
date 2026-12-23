package az.medassist.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Issue #18 — pharmacy directory, stock freshness, supply requests, opaque QR dispensing. Synthetic data only. */
@IntegrationTest
@TestPropertySource(properties = {"medassist.features.flags.pharmacy=true", "medassist.features.flags.prescriptions=true",
    "medassist.features.flags.notifications=true", "medassist.features.flags.doctor-fin-lookup=true",
    "medassist.rx.controlled-max-validity-days=30"})
class PharmacyTest {

    @Autowired MockMvc mvc;
    @Autowired JdbcClient jdbc;

    record Actor(UUID id, RequestPostProcessor auth) {}

    Actor make(String role) {
        UUID u = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, ?, 'Demo')").params(u, role).update();
        return new Actor(u, user(u.toString()).roles(role.toUpperCase()));
    }

    ResultActions json(MockHttpServletRequestBuilder b, RequestPostProcessor who, String body) throws Exception {
        return mvc.perform(b.with(who).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    String pharmacy(Actor pharmacist, Actor admin, boolean verify) throws Exception {
        String id = JsonPath.read(json(post("/api/v1/pharmacies"), pharmacist.auth(), """
            {"name":"Demo Aptek %s","address":"Bakı, demo küçəsi 1","lat":40.4093,"lng":49.8671,"hours":"09:00–21:00",
             "phone":"+994 12 000 00 00","chain":"Demo Şəbəkə","acceptsRx":true,"orderChannel":"in-store","licenceRef":"DEMO-APT-1"}"""
            .formatted(UUID.randomUUID().toString().substring(0, 4)))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.status", is("under-review"))).andReturn().getResponse().getContentAsString(), "$.id");
        if (verify) json(post("/api/v1/admin/pharmacies/" + id + "/status"), admin.auth(), "{\"status\":\"verified\"}").andExpect(status().isOk());
        return id;
    }

    record Rx(String id, Actor patient, UUID patientId, Actor doctor) {}

    Rx approvedRx(int quantity, int refills, boolean controlled) throws Exception {
        Actor pa = make("patient"), doc = make("doctor");
        UUID p = UUID.randomUUID();
        jdbc.sql("insert into patient (id, user_id, display_name, fin_masked) values (?, ?, 'Demo Xəstə', '7XY***9')").params(p, pa.id()).update();
        jdbc.sql("insert into care_relationship (practitioner_id, patient_id, kind) values (?, ?, 'treating')").params(doc.id(), p).update();
        String id = JsonPath.read(json(post("/api/v1/patients/" + p + "/prescriptions"), doc.auth(), """
            {"drug":"Demo-Metformin","activeIngredient":"metformin","dose":"500 mg","regimen":"gündə 2 dəfə","durationDays":30,
             "quantity":%d,"refills":%d,"validUntil":"%s","controlled":%s}""".formatted(quantity, refills, LocalDate.now().plusDays(20), controlled))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id");
        mvc.perform(post("/api/v1/prescriptions/" + id + "/approve").with(doc.auth())).andExpect(status().isOk());
        return new Rx(id, pa, p, doc);
    }

    String qr(Rx rx) throws Exception {
        String body = mvc.perform(post("/api/v1/prescriptions/" + rx.id() + "/qr").with(rx.patient().auth()))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.qrText");
    }

    @Test
    void onlyVerifiedPharmaciesAreListedAndStockIsAvailableOnlyWhileFresh() throws Exception {
        Actor ph = make("pharmacist"), admin = make("admin"), patient = make("patient"), other = make("pharmacist");
        String hidden = pharmacy(ph, admin, false);
        String shown = pharmacy(ph, admin, true);
        mvc.perform(get("/api/v1/pharmacies").with(patient.auth()))
            .andExpect(jsonPath("$[?(@.id=='" + hidden + "')]").isEmpty()).andExpect(jsonPath("$[?(@.id=='" + shown + "')]").isNotEmpty());
        json(post("/api/v1/admin/pharmacies/" + shown + "/status"), ph.auth(), "{\"status\":\"verified\"}").andExpect(status().isForbidden());

        // nothing confirmed → "unknown"; confirmed → "available"; stale → "unknown" again; no price anywhere (A261)
        mvc.perform(get("/api/v1/pharmacies").param("drug", "Demo-Insulin").with(patient.auth()))
            .andExpect(jsonPath("$[?(@.id=='" + shown + "')].stock").value(org.hamcrest.Matchers.contains("unknown")));
        json(put("/api/v1/pharmacies/" + shown + "/stock"), other.auth(), "{\"drug\":\"Demo-Insulin\",\"available\":true}").andExpect(status().isNotFound());
        json(put("/api/v1/pharmacies/" + shown + "/stock"), ph.auth(), "{\"drug\":\"Demo-Insulin\",\"available\":true}")
            .andExpect(jsonPath("$.stock", is("available")));
        String list = mvc.perform(get("/api/v1/pharmacies").param("drug", "demo-insulin").with(patient.auth()))
            .andExpect(jsonPath("$[?(@.id=='" + shown + "')].stock").value(org.hamcrest.Matchers.contains("available")))
            .andReturn().getResponse().getContentAsString();
        assertThat(list).doesNotContainIgnoringCase("price");
        jdbc.sql("update pharmacy_stock set confirmed_at = now() - interval '25 hours' where pharmacy_id = ?::uuid").param(shown).update();
        mvc.perform(get("/api/v1/pharmacies").param("drug", "Demo-Insulin").with(patient.auth()))
            .andExpect(jsonPath("$[?(@.id=='" + shown + "')].stock").value(org.hamcrest.Matchers.contains("unknown")));
    }

    @Test
    void supplyRequestFollowsTheStateMachineAndNotifiesThePatient() throws Exception {
        Actor ph = make("pharmacist"), admin = make("admin"), other = make("pharmacist");
        String pharmacyId = pharmacy(ph, admin, true);
        Rx rx = approvedRx(10, 0, false);
        String req = JsonPath.read(json(post("/api/v1/supply-requests"), rx.patient().auth(),
                "{\"pharmacyId\":\"" + pharmacyId + "\",\"drug\":\"Demo-Insulin\",\"quantity\":2}")
            .andExpect(status().isCreated()).andExpect(jsonPath("$.status", is("REQUESTED"))).andReturn().getResponse().getContentAsString(), "$.id");
        String url = "/api/v1/supply-requests/" + req + "/status";
        json(post(url), other.auth(), "{\"status\":\"ACCEPTED\"}").andExpect(status().isNotFound());
        json(post(url), rx.patient().auth(), "{\"status\":\"ACCEPTED\"}").andExpect(status().isConflict());
        json(post(url), ph.auth(), "{\"status\":\"IN_TRANSIT\"}").andExpect(status().isConflict());
        json(post(url), ph.auth(), "{\"status\":\"ACCEPTED\"}").andExpect(jsonPath("$.status", is("ACCEPTED")));
        json(post(url), ph.auth(), "{\"status\":\"IN_TRANSIT\"}").andExpect(jsonPath("$.status", is("IN_TRANSIT")));
        json(post(url), ph.auth(), "{\"status\":\"AVAILABLE\"}").andExpect(jsonPath("$.status", is("AVAILABLE")));
        json(post(url), rx.patient().auth(), "{\"status\":\"CANCELLED\"}").andExpect(status().isConflict());
        assertThat(jdbc.sql("select count(*) from notification where recipient_id = ? and kind = 'supply-request'").param(rx.patient().id())
            .query(Integer.class).single()).isEqualTo(3);
        assertThat(jdbc.sql("select count(*) from supply_event where request_id = ?::uuid").param(req).query(Integer.class).single()).isEqualTo(4);
        mvc.perform(get("/api/v1/supply-requests").with(ph.auth())).andExpect(jsonPath("$[?(@.id=='" + req + "')]").isNotEmpty());
        mvc.perform(get("/api/v1/supply-requests").with(other.auth())).andExpect(jsonPath("$[?(@.id=='" + req + "')]").isEmpty());

        String second = JsonPath.read(json(post("/api/v1/supply-requests"), rx.patient().auth(),
            "{\"pharmacyId\":\"" + pharmacyId + "\",\"drug\":\"Demo-X\",\"quantity\":1}").andReturn().getResponse().getContentAsString(), "$.id");
        json(post("/api/v1/supply-requests/" + second + "/status"), rx.patient().auth(), "{\"status\":\"CANCELLED\"}")
            .andExpect(jsonPath("$.status", is("CANCELLED")));
        json(post("/api/v1/supply-requests/" + second + "/status"), ph.auth(), "{\"status\":\"ACCEPTED\"}").andExpect(status().isConflict());
    }

    @Test
    void qrIsOpaqueAndDispensingIsBoundedAndRecorded() throws Exception {
        Actor ph = make("pharmacist"), admin = make("admin"), unverifiedPh = make("pharmacist"), doctor = make("doctor");
        pharmacy(ph, admin, true);
        pharmacy(unverifiedPh, admin, false);
        Rx rx = approvedRx(10, 1, false);
        String qr = qr(rx);

        // A264: nothing identifying or clinical inside the QR, and only a hash is stored
        assertThat(qr).startsWith("MA1:").doesNotContain("7XY").doesNotContain("Metformin").doesNotContain(rx.patientId().toString())
            .doesNotContain(rx.id()).hasSizeLessThan(60);
        assertThat(jdbc.sql("select count(*) from rx_token where encode(token_hash, 'escape') like ?").param("%" + qr.substring(4) + "%")
            .query(Integer.class).single()).isZero();
        mvc.perform(post("/api/v1/prescriptions/" + rx.id() + "/qr").with(make("patient").auth())).andExpect(status().isNotFound());

        // A265: only a pharmacist of a verified pharmacy can scan
        for (Actor a : List.of(unverifiedPh, doctor, rx.patient())) {
            json(post("/api/v1/pharmacy/scan"), a.auth(), "{\"token\":\"" + qr + "\"}").andExpect(status().isNotFound());
        }
        json(post("/api/v1/pharmacy/scan"), ph.auth(), "{\"token\":\"MA1:not-a-real-token\"}").andExpect(status().isNotFound());
        json(post("/api/v1/pharmacy/scan"), ph.auth(), "{\"token\":\"" + qr + "\"}")
            .andExpect(jsonPath("$.drug", is("Demo-Metformin"))).andExpect(jsonPath("$.remaining", is(20)));

        // A266/A273: quantity × (1 + refills) is the ceiling
        json(post("/api/v1/pharmacy/dispenses"), ph.auth(), "{\"token\":\"" + qr + "\",\"quantity\":15}")
            .andExpect(status().isCreated()).andExpect(jsonPath("$.dispensed", is(15))).andExpect(jsonPath("$.remaining", is(5)));
        json(post("/api/v1/pharmacy/dispenses"), ph.auth(), "{\"token\":\"" + qr + "\",\"quantity\":6}").andExpect(status().isConflict());
        json(post("/api/v1/pharmacy/dispenses"), ph.auth(), "{\"token\":\"" + qr + "\",\"quantity\":5}").andExpect(jsonPath("$.remaining", is(0)));
        assertThatThrownBy(() -> jdbc.sql("delete from rx_dispense where prescription_id = ?::uuid").param(rx.id()).update())
            .hasMessageContaining("append-only");

        // A267: the patient sees when and where
        mvc.perform(get("/api/v1/prescriptions/" + rx.id() + "/dispenses").with(rx.patient().auth()))
            .andExpect(jsonPath("$", hasSize(2))).andExpect(jsonPath("$[0].pharmacy").value(org.hamcrest.Matchers.startsWith("Demo Aptek")));
        mvc.perform(get("/api/v1/patients/" + rx.patientId() + "/prescriptions").with(rx.patient().auth()))
            .andExpect(jsonPath("$[0].dispensed", is(20)));
        mvc.perform(get("/api/v1/prescriptions/" + rx.id() + "/dispenses").with(ph.auth())).andExpect(status().isNotFound());
    }

    @Test
    void reissuedRevokedOrExpiredQrIsGone() throws Exception {
        Actor ph = make("pharmacist"), admin = make("admin");
        pharmacy(ph, admin, true);
        Rx rx = approvedRx(5, 0, false);
        String first = qr(rx);
        String second = qr(rx);   // re-issue revokes the first
        json(post("/api/v1/pharmacy/scan"), ph.auth(), "{\"token\":\"" + first + "\"}").andExpect(status().isGone());
        json(post("/api/v1/pharmacy/scan"), ph.auth(), "{\"token\":\"" + second + "\"}").andExpect(status().isOk());

        jdbc.sql("update rx_token set expires_at = now() - interval '1 minute' where prescription_id = ?::uuid and revoked_at is null").param(rx.id()).update();
        json(post("/api/v1/pharmacy/scan"), ph.auth(), "{\"token\":\"" + second + "\"}").andExpect(status().isGone());

        String third = qr(rx);
        json(post("/api/v1/prescriptions/" + rx.id() + "/revoke"), rx.doctor().auth(), "{\"reason\":\"demo ləğv\"}").andExpect(status().isOk());
        json(post("/api/v1/pharmacy/scan"), ph.auth(), "{\"token\":\"" + third + "\"}").andExpect(status().isGone());
        mvc.perform(post("/api/v1/prescriptions/" + rx.id() + "/qr").with(rx.patient().auth())).andExpect(status().isConflict());
        assertThat(jdbc.sql("select count(*) from audit_event where resource_id = ?::uuid and outcome = 'denied' and action = 'scan'").param(rx.id())
            .query(Integer.class).single()).isEqualTo(3);
    }

    @Test
    void controlledDrugNeedsAnActiveDoctorAndPharmacistCannotUseFinAlone() throws Exception {
        Actor ph = make("pharmacist"), admin = make("admin");
        pharmacy(ph, admin, true);
        Rx rx = approvedRx(2, 0, true);
        String qr = qr(rx);
        json(post("/api/v1/pharmacy/scan"), ph.auth(), "{\"token\":\"" + qr + "\"}").andExpect(jsonPath("$.controlled", is(true)));
        // the prescriber's role is withdrawn → authority cannot be confirmed (A270)
        jdbc.sql("update app_user set role = 'researcher' where id = ?").param(rx.doctor().id()).update();
        json(post("/api/v1/pharmacy/dispenses"), ph.auth(), "{\"token\":\"" + qr + "\",\"quantity\":1}").andExpect(status().isConflict());

        // A269: a FIN gives pharmacy staff nothing — no lookup, no prescription list
        json(post("/api/v1/clinician/patient-lookup"), ph.auth(), "{\"fin\":\"7XYZ789\",\"purpose\":\"treatment\"}")
            .andExpect(result -> assertThat(result.getResponse().getStatus()).isIn(403, 404));
        mvc.perform(get("/api/v1/patients/" + rx.patientId() + "/prescriptions").with(ph.auth())).andExpect(status().isNotFound());
    }

    @Test
    void simultaneousDispensesNeverExceedThePrescription() throws Exception {
        Actor ph = make("pharmacist");
        pharmacy(ph, make("admin"), true);
        for (int round = 0; round < 8; round++) {
            Rx rx = approvedRx(30, 0, false);
            String body = "{\"token\":\"" + qr(rx) + "\",\"quantity\":30}";
            Callable<Integer> dispense = () -> json(post("/api/v1/pharmacy/dispenses"), ph.auth(), body).andReturn().getResponse().getStatus();
            assertThat(Together.statuses(List.of(dispense, dispense))).containsExactly(201, 409);
            assertThat(jdbc.sql("select sum(quantity) from rx_dispense where prescription_id = ?::uuid").param(rx.id())
                .query(Integer.class).single()).isEqualTo(30);
        }
    }
}
