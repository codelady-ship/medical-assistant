package az.medassist.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.nullValue;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.medassist.core.access.AccessPolicy;
import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.fhir.IntegrationRegistry;
import az.medassist.core.prescription.PrescriptionService;
import az.medassist.core.web.ConflictException;
import com.jayway.jsonpath.JsonPath;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Issue #13 — appointment calendar, clinician-approved prescriptions, FHIR boundary, sandbox-only adapters. Synthetic data only. */
@IntegrationTest
@TestPropertySource(properties = {"medassist.features.flags.directory=true", "medassist.features.flags.notifications=true",
    "medassist.features.flags.prescriptions=true", "medassist.features.flags.fhir=true",
    "medassist.rx.controlled-max-validity-days=30"})
class ClinicalServicesTest {

    @Autowired MockMvc mvc;
    @Autowired JdbcClient jdbc;
    @Autowired AccessPolicy access;
    @Autowired AuditLog audit;

    record Actor(UUID id, RequestPostProcessor auth) {}

    Actor make(String role) {
        UUID u = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, ?, 'Demo')").params(u, role).update();
        return new Actor(u, user(u.toString()).roles(role.toUpperCase()));
    }

    UUID patientOf(Actor a) {
        UUID p = UUID.randomUUID();
        jdbc.sql("insert into patient (id, user_id, display_name, birth_year, sex, fin_masked) values (?, ?, 'Demo Pasiyent', 1960, 'M', '5AB***3')")
            .params(p, a.id()).update();
        return p;
    }

    ResultActions json(MockHttpServletRequestBuilder b, RequestPostProcessor who, String body) throws Exception {
        return mvc.perform(b.with(who).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    /** a verified specialist (free first session, then paid) with slots at the given hour offsets */
    record Spec(Actor user, String profileId, List<String> slots) {}

    Spec specialist(String first, int... hours) throws Exception {
        Actor doc = make("doctor"), admin = make("admin");
        String body = json(put("/api/v1/specialists/me"), doc.auth(), """
            {"kind":"doctor","displayName":"Dr. Demo","specialty":"Demo-%s","city":"Bakı","languages":["az"],"online":true,"inPerson":true,
             "experienceYears":5,"priceMinor":3000,"firstSession":"%s","sessionMinutes":30,"licenseRef":"DEMO-LIC-13"}"""
            .formatted(UUID.randomUUID().toString().substring(0, 6), first)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(body, "$.id");
        json(post("/api/v1/admin/specialists/" + id + "/status"), admin.auth(), "{\"status\":\"verified\",\"reason\":\"demo license check\"}")
            .andExpect(status().isOk());
        List<String> slots = new ArrayList<>();
        for (int h : hours) {
            OffsetDateTime at = OffsetDateTime.now().plusHours(h).truncatedTo(ChronoUnit.HOURS);
            json(post("/api/v1/specialists/me/slots"), doc.auth(), "{\"starts\":[\"" + at + "\"],\"mode\":\"online\"}").andExpect(status().isCreated());
            slots.add(jdbc.sql("select id::text from availability_slot where profile_id = ? and starts_at = ?").params(UUID.fromString(id), at)
                .query(String.class).single());
        }
        return new Spec(doc, id, slots);
    }

    String book(Actor patient, String slot) throws Exception {
        return JsonPath.read(mvc.perform(post("/api/v1/bookings").param("slotId", slot).with(patient.auth()))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id");
    }

    void moveToPast(String slot) {
        jdbc.sql("update availability_slot set starts_at = now() - interval '2 hours', ends_at = now() - interval '90 minutes' where id = ?::uuid")
            .param(slot).update();
    }

    // ---- appointments ----------------------------------------------------------------------------

    @Test
    void unpaidHoldExpiresAndReleasesTheSlot() throws Exception {
        Spec s = specialist("paid", 30);
        Actor a = make("patient"), b = make("patient");
        String held = JsonPath.read(mvc.perform(post("/api/v1/bookings").param("slotId", s.slots().get(0)).with(a.auth()))
            .andExpect(jsonPath("$.status", is("pending-payment"))).andReturn().getResponse().getContentAsString(), "$.id");
        assertThat(jdbc.sql("select hold_expires_at > now() from booking where id = ?::uuid").param(held).query(Boolean.class).single()).isTrue();
        mvc.perform(post("/api/v1/bookings").param("slotId", s.slots().get(0)).with(b.auth())).andExpect(status().isConflict());
        mvc.perform(get("/api/v1/specialists/me/calendar").param("from", OffsetDateTime.now().toString())
                .param("to", OffsetDateTime.now().plusDays(3).toString()).with(s.user().auth()))
            .andExpect(jsonPath("$[0].state", is("held")));

        jdbc.sql("update booking set hold_expires_at = now() - interval '1 minute' where id = ?::uuid").param(held).update();
        mvc.perform(post("/api/v1/bookings/" + held + "/pay-sandbox").with(a.auth())).andExpect(status().isConflict());
        assertThat(jdbc.sql("select status from booking where id = ?::uuid").param(held).query(String.class).single()).isEqualTo("expired");
        mvc.perform(post("/api/v1/bookings").param("slotId", s.slots().get(0)).with(b.auth())).andExpect(status().isCreated());
    }

    @Test
    void concurrentBookingsOfOneSlotProduceExactlyOneWinner() throws Exception {
        Spec s = specialist("free", 40);
        List<Callable<Integer>> tasks = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            Actor p = make("patient");
            tasks.add(() -> mvc.perform(post("/api/v1/bookings").param("slotId", s.slots().get(0)).with(p.auth())).andReturn().getResponse().getStatus());
        }
        var pool = Executors.newFixedThreadPool(6);
        List<Integer> codes = new ArrayList<>();
        for (Future<Integer> f : pool.invokeAll(tasks)) codes.add(f.get());
        pool.shutdown();
        assertThat(codes).containsOnly(201, 409);
        assertThat(codes.stream().filter(c -> c == 201).count()).isEqualTo(1);
        assertThat(jdbc.sql("select count(*) from booking where slot_id = ?::uuid and status = 'confirmed'").param(s.slots().get(0))
            .query(Integer.class).single()).isEqualTo(1);
    }

    @Test
    void offlineBookingOutcomeAndSpecialistCancellation() throws Exception {
        Spec s = specialist("free", 20, 44, 68, 92);
        Actor other = make("doctor"), patient = make("patient"), patient2 = make("patient");
        String phone = s.slots().get(0), past = s.slots().get(1), past2 = s.slots().get(2), cancelMe = s.slots().get(3);

        // A190/A191: a phone booking blocks the slot at once; it holds no identifier of the caller
        json(post("/api/v1/specialists/me/offline-bookings"), s.user().auth(), "{\"slotId\":\"" + phone + "\",\"channel\":\"phone\"}")
            .andExpect(status().isCreated()).andExpect(jsonPath("$.status", is("confirmed")));
        json(post("/api/v1/specialists/me/offline-bookings"), other.auth(), "{\"slotId\":\"" + past + "\",\"channel\":\"walk-in\"}")
            .andExpect(status().isNotFound());
        json(post("/api/v1/specialists/me/offline-bookings"), s.user().auth(), "{\"slotId\":\"" + past + "\",\"channel\":\"fax\"}")
            .andExpect(status().isBadRequest());
        mvc.perform(post("/api/v1/bookings").param("slotId", phone).with(patient.auth())).andExpect(status().isConflict());
        mvc.perform(get("/api/v1/specialists/me/calendar").param("from", OffsetDateTime.now().toString())
                .param("to", OffsetDateTime.now().plusDays(5).toString()).with(s.user().auth()))
            .andExpect(jsonPath("$", hasSize(4)))
            .andExpect(jsonPath("$[0].channel", is("phone"))).andExpect(jsonPath("$[0].label", is("Telefon bronu")))
            .andExpect(jsonPath("$[1].state", is("free")));
        mvc.perform(get("/api/v1/specialists/me/calendar").param("from", OffsetDateTime.now().toString())
            .param("to", OffsetDateTime.now().plusDays(90).toString()).with(s.user().auth())).andExpect(status().isBadRequest());

        // A196: completed / no-show only after the start, only by the owner; completion offers the next free slot (A197)
        String b1 = book(patient, past);
        json(post("/api/v1/bookings/" + b1 + "/outcome"), s.user().auth(), "{\"status\":\"completed\"}").andExpect(status().isConflict());
        moveToPast(past);
        json(post("/api/v1/bookings/" + b1 + "/outcome"), other.auth(), "{\"status\":\"completed\"}").andExpect(status().isNotFound());
        json(post("/api/v1/bookings/" + b1 + "/outcome"), s.user().auth(), "{\"status\":\"completed\"}")
            .andExpect(jsonPath("$.booking.status", is("completed"))).andExpect(jsonPath("$.nextFreeSlot").exists());
        json(post("/api/v1/bookings/" + b1 + "/outcome"), s.user().auth(), "{\"status\":\"no-show\"}").andExpect(status().isConflict());
        String b2 = book(patient2, past2);
        moveToPast(past2);
        json(post("/api/v1/bookings/" + b2 + "/outcome"), s.user().auth(), "{\"status\":\"no-show\"}")
            .andExpect(jsonPath("$.booking.status", is("no-show"))).andExpect(jsonPath("$.nextFreeSlot", nullValue()));
        // a no-show cannot be reviewed; a completed visit can
        json(post("/api/v1/bookings/" + b2 + "/review"), patient2.auth(), "{\"stars\":5}").andExpect(status().isForbidden());
        json(post("/api/v1/bookings/" + b1 + "/review"), patient.auth(), "{\"stars\":5}").andExpect(status().isCreated());
        // the patient cannot cancel what has already happened
        mvc.perform(post("/api/v1/bookings/" + b1 + "/cancel").with(patient.auth())).andExpect(status().isConflict());

        // A195: the specialist cancels → the slot reopens and the patient is notified
        String b3 = book(patient, cancelMe);
        mvc.perform(post("/api/v1/bookings/" + b3 + "/cancel-by-specialist").with(other.auth())).andExpect(status().isNotFound());
        mvc.perform(post("/api/v1/bookings/" + b3 + "/cancel-by-specialist").with(s.user().auth()))
            .andExpect(jsonPath("$.status", is("cancelled-by-specialist")));
        assertThat(jdbc.sql("select count(*) from notification where recipient_id = ? and kind = 'appointment-cancelled'").param(patient.id())
            .query(Integer.class).single()).isEqualTo(1);
        book(patient2, cancelMe);
    }

    // ---- prescriptions -----------------------------------------------------------------------------

    String rxBody(boolean controlled, int validDays) {
        return """
            {"drug":"Demo-Amlodipin","activeIngredient":"amlodipine","dose":"5 mg","regimen":"gündə 1 dəfə səhər","durationDays":30,
             "quantity":30,"refills":1,"validUntil":"%s","controlled":%s}""".formatted(LocalDate.now().plusDays(validDays), controlled);
    }

    @Test
    void onlyTheTreatingDoctorDraftsAndApprovesAndApprovedIsImmutable() throws Exception {
        Actor pa = make("patient"), doc = make("doctor"), stranger = make("doctor"), psy = make("psychologist"),
            pharm = make("pharmacist"), admin = make("admin"), carer = make("caregiver");
        UUID p = patientOf(pa);
        jdbc.sql("insert into care_relationship (practitioner_id, patient_id, kind) values (?, ?, 'treating')").params(doc.id(), p).update();
        String url = "/api/v1/patients/" + p + "/prescriptions";

        // A181: a psychologist never prescribes; nor do patients, pharmacists or admins
        for (Actor a : List.of(psy, pa, pharm)) json(post(url), a.auth(), rxBody(false, 30)).andExpect(status().isForbidden());
        json(post(url), admin.auth(), rxBody(false, 30)).andExpect(status().isForbidden());
        json(post(url), stranger.auth(), rxBody(false, 30)).andExpect(status().isNotFound());
        json(post(url), doc.auth(), rxBody(false, -1)).andExpect(status().isBadRequest());
        json(post(url), doc.auth(), rxBody(false, 30).replace("\"quantity\":30", "\"quantity\":0")).andExpect(status().isBadRequest());

        String id = JsonPath.read(json(post(url), doc.auth(), rxBody(false, 30)).andExpect(status().isCreated())
            .andExpect(jsonPath("$.status", is("draft"))).andReturn().getResponse().getContentAsString(), "$.id");
        // drafts are invisible to the patient
        mvc.perform(get(url).with(pa.auth())).andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(get("/api/v1/prescriptions/" + id).with(pa.auth())).andExpect(status().isNotFound());

        mvc.perform(post("/api/v1/prescriptions/" + id + "/approve").with(stranger.auth())).andExpect(status().isNotFound());
        mvc.perform(post("/api/v1/prescriptions/" + id + "/approve").with(doc.auth()))
            .andExpect(jsonPath("$.status", is("approved"))).andExpect(jsonPath("$.signatureMock", startsWith("MOCK-SHA256:")));
        mvc.perform(post("/api/v1/prescriptions/" + id + "/approve").with(doc.auth())).andExpect(status().isConflict());
        mvc.perform(get(url).with(pa.auth())).andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].drug", is("Demo-Amlodipin")));
        mvc.perform(get("/api/v1/prescriptions/" + id).with(pa.auth())).andExpect(jsonPath("$.status", is("approved")));
        mvc.perform(get(url).with(carer.auth())).andExpect(status().isNotFound());

        assertThatThrownBy(() -> jdbc.sql("update prescription set quantity = 90 where id = ?::uuid").param(id).update())
            .hasMessageContaining("immutable");
        assertThatThrownBy(() -> jdbc.sql("delete from prescription where id = ?::uuid").param(id).update())
            .hasMessageContaining("cannot be deleted");

        json(post("/api/v1/prescriptions/" + id + "/revoke"), stranger.auth(), "{\"reason\":\"demo\"}").andExpect(status().isNotFound());
        json(post("/api/v1/prescriptions/" + id + "/revoke"), doc.auth(), "{\"reason\":\"doza dəyişir (demo)\"}")
            .andExpect(jsonPath("$.status", is("revoked")));
        json(post("/api/v1/prescriptions/" + id + "/revoke"), doc.auth(), "{\"reason\":\"again\"}").andExpect(status().isConflict());
        assertThat(jdbc.sql("select count(*) from audit_event where resource_id = ?::uuid and action in ('draft','approve','revoke') and outcome = 'allowed'")
            .param(id).query(Integer.class).single()).isEqualTo(3);
    }

    @Test
    void aDraftIsListedOnlyForItsAuthorNotForAnotherTreatingDoctor() throws Exception {
        Actor pa = make("patient"), doc = make("doctor"), second = make("doctor");
        UUID p = patientOf(pa);
        for (Actor d : List.of(doc, second))
            jdbc.sql("insert into care_relationship (practitioner_id, patient_id, kind) values (?, ?, 'treating')").params(d.id(), p).update();
        String url = "/api/v1/patients/" + p + "/prescriptions";
        String id = JsonPath.read(json(post(url), doc.auth(), rxBody(false, 30)).andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString(), "$.id");

        mvc.perform(get(url).with(doc.auth())).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].id", is(id)));
        mvc.perform(get(url).with(second.auth())).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(post("/api/v1/prescriptions/" + id + "/approve").with(doc.auth())).andExpect(status().isOk());
        mvc.perform(get(url).with(second.auth())).andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].id", is(id)));
    }

    @Test
    void controlledDrugsNeedConfiguredRulesAndShortValidity() throws Exception {
        Actor pa = make("patient"), doc = make("doctor");
        UUID p = patientOf(pa);
        jdbc.sql("insert into care_relationship (practitioner_id, patient_id, kind) values (?, ?, 'treating')").params(doc.id(), p).update();
        String url = "/api/v1/patients/" + p + "/prescriptions";
        String tooLong = JsonPath.read(json(post(url), doc.auth(), rxBody(true, 60)).andReturn().getResponse().getContentAsString(), "$.id");
        mvc.perform(post("/api/v1/prescriptions/" + tooLong + "/approve").with(doc.auth())).andExpect(status().isBadRequest());
        String ok = JsonPath.read(json(post(url), doc.auth(), rxBody(true, 20)).andReturn().getResponse().getContentAsString(), "$.id");

        // with no configured rule (0), a controlled prescription can never be approved
        var unconfigured = new PrescriptionService(jdbc, access, audit, 0);
        assertThatThrownBy(() -> unconfigured.approve(new CurrentUser(doc.id(), "doctor"), UUID.fromString(ok)))
            .isInstanceOf(ConflictException.class).hasMessageContaining("not configured");

        mvc.perform(post("/api/v1/prescriptions/" + ok + "/approve").with(doc.auth())).andExpect(jsonPath("$.controlled", is(true)))
            .andExpect(jsonPath("$.status", is("approved")));
    }

    // ---- FHIR boundary ------------------------------------------------------------------------------

    String observation(String id, UUID patient, String loinc, String ucum, double value, OffsetDateTime at) {
        return """
            {"fullUrl":"urn:uuid:%s","resource":{"resourceType":"Observation","id":"%s","status":"final",
              "code":{"coding":[{"system":"http://loinc.org","code":"%s"}]},"subject":{"reference":"Patient/%s"},
              "effectiveDateTime":"%s","valueQuantity":{"value":%s,"unit":"x","system":"http://unitsofmeasure.org","code":"%s"}}}"""
            .formatted(id, id, loinc, patient, at, value, ucum);
    }

    @Test
    void fhirExportNeverCarriesTheFinAndImportIsValidatedDeduplicatedAndLogged() throws Exception {
        Actor pa = make("patient"), doc = make("doctor"), stranger = make("doctor"), carer = make("caregiver");
        UUID p = patientOf(pa);
        jdbc.sql("insert into care_relationship (practitioner_id, patient_id, kind) values (?, ?, 'treating')").params(doc.id(), p).update();
        OffsetDateTime t = OffsetDateTime.now().minusDays(1).truncatedTo(ChronoUnit.SECONDS);
        String bundle = """
            {"resourceType":"Bundle","type":"collection","entry":[%s,%s,%s,%s,%s]}""".formatted(
            observation("obs-1", p, "8480-6", "mm[Hg]", 132, t),
            observation("obs-2", UUID.randomUUID(), "8480-6", "mm[Hg]", 120, t),
            observation("obs-3", p, "99999-9", "mm[Hg]", 120, t),
            observation("obs-4", p, "8867-4", "/min", 70, OffsetDateTime.now().plusDays(2)),
            observation("obs-5", p, "29463-7", "[lb_av]", 70, t));
        String req = "{\"adapter\":\"tebib\",\"patientId\":\"" + p + "\",\"bundle\":" + bundle + "}";

        json(post("/api/v1/integrations/fhir/import"), doc.auth(), req)
            .andExpect(jsonPath("$.mode", is("sandbox"))).andExpect(jsonPath("$.imported", is(1))).andExpect(jsonPath("$.rejected", is(4)))
            .andExpect(jsonPath("$.errors[0]").value(org.hamcrest.Matchers.containsString("patient link")));
        json(post("/api/v1/integrations/fhir/import"), pa.auth(), req)
            .andExpect(jsonPath("$.imported", is(0))).andExpect(jsonPath("$.duplicates", is(1)));
        json(post("/api/v1/integrations/fhir/import"), stranger.auth(), req).andExpect(status().isNotFound());
        json(post("/api/v1/integrations/fhir/import"), doc.auth(), req.replace("\"tebib\"", "\"e-resept\"")).andExpect(status().isBadRequest());
        json(post("/api/v1/integrations/fhir/import"), doc.auth(), req.replace("\"tebib\"", "\"live-gov\"")).andExpect(status().isBadRequest());
        assertThat(jdbc.sql("select source || '/' || verification || '/' || needs_review from observation where patient_id = ? and external_ref = 'tebib:obs-1'")
            .param(p).query(String.class).single()).isEqualTo("GOVERNMENT/UNVERIFIED/true");
        assertThat(jdbc.sql("select count(*) from integration_sync where patient_id = ?").param(p).query(Integer.class).single()).isEqualTo(2);

        // export: patient and treating doctor only; FIN never leaves; mapped LOINC + MedicationRequest
        String id = JsonPath.read(json(post("/api/v1/patients/" + p + "/prescriptions"), doc.auth(), rxBody(false, 30))
            .andReturn().getResponse().getContentAsString(), "$.id");
        mvc.perform(post("/api/v1/prescriptions/" + id + "/approve").with(doc.auth()));
        String out = mvc.perform(get("/api/v1/patients/" + p + "/fhir-bundle").with(pa.auth()))
            .andExpect(status().isOk()).andExpect(jsonPath("$.resourceType", is("Bundle")))
            .andExpect(jsonPath("$.entry[?(@.resource.resourceType=='Patient')].resource.gender").value(org.hamcrest.Matchers.contains("male")))
            .andExpect(jsonPath("$.entry[?(@.resource.resourceType=='Observation')].resource.code.coding[0].code").value(org.hamcrest.Matchers.contains("8480-6")))
            .andExpect(jsonPath("$.entry[?(@.resource.resourceType=='MedicationRequest')].resource.status").value(org.hamcrest.Matchers.contains("active")))
            .andReturn().getResponse().getContentAsString();
        assertThat(out).doesNotContain("5AB***3").doesNotContain("identifier");
        mvc.perform(get("/api/v1/patients/" + p + "/fhir-bundle").with(doc.auth())).andExpect(status().isOk());
        mvc.perform(get("/api/v1/patients/" + p + "/fhir-bundle").with(carer.auth())).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/patients/" + p + "/fhir-bundle").with(stranger.auth())).andExpect(status().isNotFound());
    }

    @Test
    void everyGovernmentAdapterIsSandboxAndLiveModeStopsStartUp() throws Exception {
        mvc.perform(get("/api/v1/integrations").with(make("doctor").auth()))
            .andExpect(jsonPath("$", hasSize(4))).andExpect(jsonPath("$[?(@.live==true)]").isEmpty())
            .andExpect(jsonPath("$[?(@.mode!='sandbox')]").isEmpty());
        assertThatThrownBy(() -> new IntegrationRegistry("live")).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new IntegrationRegistry("")).isInstanceOf(IllegalStateException.class);
    }
}
