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

import com.jayway.jsonpath.JsonPath;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Issue #17 — verified-only directory, admin verification log, sandbox booking. Synthetic data only. */
@IntegrationTest
@TestPropertySource(properties = {"medassist.features.flags.directory=true", "medassist.features.flags.notifications=true"})
class DirectoryTest {

    @Autowired MockMvc mvc;
    @Autowired JdbcClient jdbc;

    RequestPostProcessor make(String role) {
        UUID u = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, ?, 'Demo')").params(u, role).update();
        return user(u.toString()).roles(role.toUpperCase());
    }

    ResultActions json(MockHttpServletRequestBuilder b, RequestPostProcessor who, String body) throws Exception {
        return mvc.perform(b.with(who).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    String profile(String specialty, String first, Integer price) {
        return """
            {"kind":"doctor","displayName":"Dr. Demo %s","specialty":"%s","city":"Bakı","languages":["az","en"],"online":true,
             "inPerson":true,"experienceYears":9,"priceMinor":%s,"firstSession":"%s","sessionMinutes":30,"licenseRef":"DEMO-LIC-1"}"""
            .formatted(specialty, specialty, price, first);
    }

    String create(RequestPostProcessor doc, String specialty, String first, Integer price) throws Exception {
        String body = json(put("/api/v1/specialists/me"), doc, profile(specialty, first, price)).andExpect(status().isOk())
            .andExpect(jsonPath("$.credentialStatus", is("under-review"))).andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.id");
    }

    String slot(RequestPostProcessor doc, String id, int hoursAhead) throws Exception {
        OffsetDateTime at = OffsetDateTime.now().plusHours(hoursAhead).truncatedTo(ChronoUnit.HOURS);
        json(post("/api/v1/specialists/me/slots"), doc, "{\"starts\":[\"" + at + "\"],\"mode\":\"online\"}").andExpect(status().isCreated());
        return jdbc.sql("select id from availability_slot where profile_id = ? and starts_at = ?").params(UUID.fromString(id), at)
            .query(UUID.class).single().toString();
    }

    void verify(RequestPostProcessor admin, String id, String status) throws Exception {
        json(post("/api/v1/admin/specialists/" + id + "/status"), admin, "{\"status\":\"" + status + "\",\"reason\":\"demo license check\"}")
            .andExpect(status().isOk()).andExpect(jsonPath("$.credentialStatus", is(status)));
    }

    @Test
    void unverifiedIsNeitherListedNorBookableAndVerificationIsLogged() throws Exception {
        RequestPostProcessor doc = make("doctor"), admin = make("admin"), patient = make("patient");
        String spec = "Nefro-" + UUID.randomUUID().toString().substring(0, 6);
        String id = create(doc, spec, "paid", 3000);
        String slotId = slot(doc, id, 48);

        mvc.perform(get("/api/v1/specialists").param("specialty", spec).with(patient)).andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(post("/api/v1/bookings").param("slotId", slotId).with(patient)).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/admin/specialists/review-queue").with(patient)).andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/admin/specialists/" + id + "/status").with(doc).contentType(MediaType.APPLICATION_JSON)
            .content("{\"status\":\"verified\",\"reason\":\"self\"}")).andExpect(status().isForbidden());

        verify(admin, id, "verified");
        mvc.perform(get("/api/v1/specialists").param("specialty", spec).param("language", "en").with(patient))
            .andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].nextSlot").exists());

        verify(admin, id, "suspended");
        mvc.perform(get("/api/v1/specialists").param("specialty", spec).with(patient)).andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(post("/api/v1/bookings").param("slotId", slotId).with(patient)).andExpect(status().isNotFound());
        json(put("/api/v1/specialists/me"), doc, profile(spec, "paid", 3000)).andExpect(status().isForbidden());

        assertThat(jdbc.sql("select to_status from credential_event where profile_id = ? order by id").param(UUID.fromString(id))
            .query(String.class).list()).containsExactly("under-review", "verified", "suspended");
        assertThat(jdbc.sql("select count(*) from audit_event where action = 'book' and outcome = 'denied'").query(Integer.class).single()).isPositive();
    }

    @Test
    void editingAVerifiedProfileSendsItBackToReview() throws Exception {
        RequestPostProcessor doc = make("doctor"), admin = make("admin");
        String id = create(doc, "Kardio", "paid", 2000);
        verify(admin, id, "verified");
        json(put("/api/v1/specialists/me"), doc, profile("Kardio", "paid", 2500)).andExpect(jsonPath("$.credentialStatus", is("under-review")));
    }

    @Test
    void sandboxPaymentConfirmsAndSlotCannotBeDoubleBooked() throws Exception {
        RequestPostProcessor doc = make("doctor"), admin = make("admin"), p1 = make("patient"), p2 = make("patient");
        String id = create(doc, "Endo", "paid", 4000);
        verify(admin, id, "verified");
        String slotId = slot(doc, id, 72);

        String b = mvc.perform(post("/api/v1/bookings").param("slotId", slotId).with(p1)).andExpect(status().isCreated())
            .andExpect(jsonPath("$.status", is("pending-payment"))).andExpect(jsonPath("$.amountMinor", is(4000)))
            .andExpect(jsonPath("$.provider", is("sandbox"))).andReturn().getResponse().getContentAsString();
        String bookingId = JsonPath.read(b, "$.id");
        mvc.perform(post("/api/v1/bookings").param("slotId", slotId).with(p2)).andExpect(status().isConflict());
        mvc.perform(post("/api/v1/bookings/" + bookingId + "/pay-sandbox").with(p2)).andExpect(status().isNotFound());
        mvc.perform(post("/api/v1/bookings/" + bookingId + "/pay-sandbox").with(p1))
            .andExpect(jsonPath("$.status", is("confirmed"))).andExpect(jsonPath("$.paymentStatus", is("held")));
        assertThat(jdbc.sql("select count(*) from notification where kind = 'appointment' and ref_id = ?").param(UUID.fromString(bookingId))
            .query(Integer.class).single()).isEqualTo(2);

        // review is refused before the appointment has happened
        json(post("/api/v1/bookings/" + bookingId + "/review"), p1, "{\"stars\":5}").andExpect(status().isForbidden());

        mvc.perform(post("/api/v1/bookings/" + bookingId + "/cancel").with(p1))
            .andExpect(jsonPath("$.status", is("cancelled"))).andExpect(jsonPath("$.paymentStatus", is("released")));
        mvc.perform(post("/api/v1/bookings").param("slotId", slotId).with(p2)).andExpect(status().isCreated());
    }

    @Test
    void freeFirstSessionIsConfirmedWithoutPaymentAndPricesAreNeverInvented() throws Exception {
        RequestPostProcessor doc = make("psychologist"), admin = make("admin"), patient = make("patient");
        String id = create(doc, "Psixo", "free", null);
        verify(admin, id, "verified");
        mvc.perform(post("/api/v1/bookings").param("slotId", slot(doc, id, 24)).with(patient)).andExpect(status().isCreated())
            .andExpect(jsonPath("$.status", is("confirmed"))).andExpect(jsonPath("$.amountMinor", is(0)));
        // second visit needs the specialist's own price, which is not set → refused, not invented
        mvc.perform(post("/api/v1/bookings").param("slotId", slot(doc, id, 30)).with(patient)).andExpect(status().isConflict());
    }

    @Test
    void doctorsCannotBook() throws Exception {
        RequestPostProcessor doc = make("doctor");
        mvc.perform(post("/api/v1/bookings").param("slotId", UUID.randomUUID().toString()).with(doc)).andExpect(status().isNotFound());
    }

    @Test
    void searchShowsExactlyTheSlotsThatCanBeBooked() throws Exception {
        RequestPostProcessor doc = make("doctor"), admin = make("admin"), p1 = make("patient"), p2 = make("patient");
        String spec = "Slot-" + UUID.randomUUID().toString().substring(0, 6);
        String id = create(doc, spec, "paid", 4000);
        verify(admin, id, "verified");
        String slotId = slot(doc, id, 48);

        String cancelled = book(slotId, p1);
        assertFree(spec, p2, false);
        mvc.perform(post("/api/v1/bookings/" + cancelled + "/cancel-by-specialist").with(doc)).andExpect(status().isOk());
        assertFree(spec, p2, true);

        String held = book(slotId, p1);
        assertFree(spec, p2, false);
        jdbc.sql("update booking set hold_expires_at = now() - interval '1 second' where id = ?::uuid").param(held).update();
        assertFree(spec, p2, true);
        book(slotId, p2);
        assertFree(spec, p1, false);
    }

    String book(String slotId, RequestPostProcessor who) throws Exception {
        return JsonPath.read(mvc.perform(post("/api/v1/bookings").param("slotId", slotId).with(who)).andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString(), "$.id");
    }

    void assertFree(String spec, RequestPostProcessor who, boolean free) throws Exception {
        mvc.perform(get("/api/v1/specialists").param("specialty", spec).with(who)).andExpect(jsonPath("$", hasSize(1)))
            .andExpect(free ? jsonPath("$[0].nextSlot").isNotEmpty() : jsonPath("$[0].nextSlot").isEmpty());
        mvc.perform(get("/api/v1/specialists").param("specialty", spec).param("availableFrom", OffsetDateTime.now().toString()).with(who))
            .andExpect(jsonPath("$", hasSize(free ? 1 : 0)));
    }
}
