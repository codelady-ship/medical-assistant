package az.medassist.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.medassist.core.research.ResearchService;
import az.medassist.core.research.ResearchService.Cell;
import com.jayway.jsonpath.JsonPath;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Issue #21 — aggregate-only research analytics with k-anonymity. Synthetic data only. */
@IntegrationTest
@TestPropertySource(properties = {"medassist.features.flags.research=true", "medassist.features.flags.dialysis=true",
    "medassist.features.flags.cpip=true", "medassist.research.k-min=3"})
class ResearchTest {

    @Autowired MockMvc mvc;
    @Autowired JdbcClient jdbc;

    record Pt(UUID patientId, RequestPostProcessor auth) {}

    RequestPostProcessor make(String role) {
        UUID u = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, ?, 'Demo')").params(u, role).update();
        return user(u.toString()).roles(role.toUpperCase());
    }

    Pt patient(String sex, String name) {
        UUID u = UUID.randomUUID(), p = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, 'patient', ?)").params(u, name).update();
        jdbc.sql("insert into patient (id, user_id, display_name, birth_year, sex) values (?, ?, ?, 1960, ?)").params(p, u, name, sex).update();
        return new Pt(p, user(u.toString()).roles("PATIENT"));
    }

    String approvedStudy(RequestPostProcessor researcher, RequestPostProcessor admin) throws Exception {
        String body = mvc.perform(post("/api/v1/research/studies").with(researcher).contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"Demo dializ kohortu\",\"ethicsRef\":\"DEMO-ETH-001\"}"))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.status", is("draft"))).andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(body, "$.id");
        mvc.perform(get("/api/v1/research/studies/" + id + "/aggregate").param("dimension", "sex").with(researcher))
            .andExpect(status().isNotFound());   // not before ethics approval
        mvc.perform(post("/api/v1/admin/research/studies/" + id + "/approve").with(admin)).andExpect(jsonPath("$.status", is("approved")));
        return id;
    }

    @Test
    void researcherSeesOnlySuppressedAggregatesAndNeverARecord() throws Exception {
        RequestPostProcessor researcher = make("researcher"), admin = make("admin");
        String id = approvedStudy(researcher, admin);
        List<Pt> women = new ArrayList<>();
        for (int i = 0; i < 4; i++) women.add(patient("F", "Demo Ad F" + i));
        Pt man = patient("M", "Demo Ad Unikal");
        Pt notJoined = patient("X", "Demo Ad Kənar");
        for (Pt p : women) mvc.perform(post("/api/v1/research/studies/" + id + "/participation").with(p.auth())).andExpect(status().isNoContent());
        mvc.perform(post("/api/v1/research/studies/" + id + "/participation").with(man.auth())).andExpect(status().isNoContent());

        String body = mvc.perform(get("/api/v1/research/studies/" + id + "/aggregate").param("dimension", "sex").with(researcher))
            .andExpect(status().isOk()).andExpect(jsonPath("$.k", is(3)))
            // M=1 is below k, so F=4 is also suppressed (else total−F reveals M); total withheld
            .andExpect(jsonPath("$.cells[?(@.group=='M')].suppressed").value(true))
            .andExpect(jsonPath("$.cells[?(@.group=='F')].suppressed").value(true))
            .andExpect(jsonPath("$.total", nullValue()))
            .andReturn().getResponse().getContentAsString();
        assertThat(body).doesNotContain("Demo Ad").doesNotContain(man.patientId().toString())
            .doesNotContain(notJoined.patientId().toString()).doesNotContain("X");

        // negative: no row-level access through any patient endpoint
        for (String path : List.of("", "/dialysis-sessions", "/lab-results", "/family-history", "/genetic-results")) {
            mvc.perform(get("/api/v1/patients/" + man.patientId() + path).with(researcher))
                .andExpect(result -> assertThat(result.getResponse().getStatus()).isIn(403, 404));
        }

        // a non-member researcher and other roles get nothing
        mvc.perform(get("/api/v1/research/studies/" + id + "/aggregate").param("dimension", "sex").with(make("researcher")))
            .andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/research/studies/" + id + "/aggregate").param("dimension", "sex").with(make("doctor")))
            .andExpect(status().isNotFound());
        assertThat(jdbc.sql("select count(*) from audit_event where resource_id = ? and outcome = 'denied'").param(UUID.fromString(id))
            .query(Integer.class).single()).isGreaterThanOrEqualTo(2);
    }

    @Test
    void withdrawalRemovesThePatientAndLargeCellsAreReleased() throws Exception {
        RequestPostProcessor researcher = make("researcher"), admin = make("admin");
        String id = approvedStudy(researcher, admin);
        List<Pt> all = new ArrayList<>();
        for (int i = 0; i < 3; i++) all.add(patient("F", "Demo F" + i));
        for (int i = 0; i < 4; i++) all.add(patient("M", "Demo M" + i));
        for (Pt p : all) mvc.perform(post("/api/v1/research/studies/" + id + "/participation").with(p.auth()));
        mvc.perform(get("/api/v1/research/studies/" + id + "/aggregate").param("dimension", "sex").with(researcher))
            .andExpect(jsonPath("$.total", is(7))).andExpect(jsonPath("$.cells[?(@.group=='F')].count").value(3));

        mvc.perform(delete("/api/v1/research/studies/" + id + "/participation").with(all.get(0).auth())).andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/research/studies/" + id + "/aggregate").param("dimension", "sex").with(researcher))
            .andExpect(jsonPath("$.cells[?(@.group=='F')].suppressed").value(true)).andExpect(jsonPath("$.total", nullValue()));
        mvc.perform(get("/api/v1/research/studies/" + id + "/aggregate").param("dimension", "fin").with(researcher))
            .andExpect(status().isBadRequest());
    }

    @Test
    void anotherDimensionNeverRevealsAHiddenGroup() throws Exception {
        RequestPostProcessor researcher = make("researcher"), admin = make("admin");
        String id = approvedStudy(researcher, admin);
        for (int i = 0; i < 8; i++) {
            Pt p = patient(i % 2 == 0 ? "F" : "M", "Demo " + i);
            // ages: 6 + 1 + 1. With the total 8 from "sex", 8 - 6 = 2 would show that both hidden groups are 1.
            if (i > 5) jdbc.sql("update patient set birth_year = ? where id = ?").params(i == 6 ? 1940 : 2000, p.patientId()).update();
            mvc.perform(post("/api/v1/research/studies/" + id + "/participation").with(p.auth())).andExpect(status().isNoContent());
        }
        String url = "/api/v1/research/studies/" + id + "/aggregate";
        mvc.perform(get(url).param("dimension", "age-band").with(researcher)).andExpect(jsonPath("$.total", nullValue()))
            .andExpect(jsonPath("$.cells[?(@.suppressed==true)]", org.hamcrest.Matchers.hasSize(2)))
            .andExpect(jsonPath("$.cells[?(@.suppressed==false)].count").value(6));
        for (String other : List.of("sex", "dialysis")) {
            mvc.perform(get(url).param("dimension", other).with(researcher)).andExpect(status().isOk())
                .andExpect(jsonPath("$.total", nullValue())).andExpect(jsonPath("$.cells", org.hamcrest.Matchers.hasSize(0)));
        }
    }

    @Test
    void creatorCannotApproveOwnStudyAndOnlyAdminApproves() throws Exception {
        RequestPostProcessor researcher = make("researcher");
        String body = mvc.perform(post("/api/v1/research/studies").with(researcher).contentType(MediaType.APPLICATION_JSON)
            .content("{\"title\":\"Demo\",\"ethicsRef\":\"DEMO-ETH-2\"}")).andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(body, "$.id");
        mvc.perform(post("/api/v1/admin/research/studies/" + id + "/approve").with(researcher)).andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/research/studies").with(make("patient")).contentType(MediaType.APPLICATION_JSON)
            .content("{\"title\":\"Demo\",\"ethicsRef\":\"DEMO-ETH-3\"}")).andExpect(status().isNotFound());
    }

    @Test
    void suppressionRules() {
        UUID s = UUID.randomUUID();
        var a = ResearchService.suppress(s, "sex", 5, List.of(new Cell("F", 10, false), new Cell("M", 12, false), new Cell("X", 2, false)));
        assertThat(a.cells()).extracting(Cell::suppressed).containsExactly(true, false, true);   // X<k, F hidden as complement
        assertThat(a.total()).isNull();
        var b = ResearchService.suppress(s, "sex", 5, List.of(new Cell("F", 10, false), new Cell("M", 12, false)));
        assertThat(b.total()).isEqualTo(22);
        var c = ResearchService.suppress(s, "sex", 5, List.of(new Cell("F", 1, false), new Cell("M", 2, false), new Cell("X", 9, false)));
        assertThat(c.cells()).extracting(Cell::suppressed).containsExactly(true, true, false);  // two hidden already: no complement needed
    }
}
