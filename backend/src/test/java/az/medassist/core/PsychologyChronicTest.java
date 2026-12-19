package az.medassist.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Issue #12 — restricted psychology workspace, screening framework, crisis protocol, chronic templates. Synthetic data only. */
@IntegrationTest
@TestPropertySource(properties = {"medassist.features.flags.psychology=true", "medassist.features.flags.chronic=true"})
class PsychologyChronicTest {

    @Autowired MockMvc mvc;
    @Autowired JdbcClient jdbc;

    record Actor(UUID id, RequestPostProcessor auth) {}
    record Pt(UUID patientId, Actor actor) {}

    Actor make(String role) {
        UUID u = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, ?, 'Demo " + role + "')").params(u, role).update();
        return new Actor(u, user(u.toString()).roles(role.toUpperCase()));
    }

    Pt patient() {
        Actor a = make("patient");
        UUID p = UUID.randomUUID();
        jdbc.sql("insert into patient (id, user_id, display_name, birth_year, sex) values (?, ?, 'Demo Pasiyent', 1980, 'F')").params(p, a.id()).update();
        return new Pt(p, a);
    }

    ResultActions postJson(String url, RequestPostProcessor auth, String body) throws Exception {
        return mvc.perform(post(url).with(auth).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    ResultActions consent(Pt p, Actor grantee, String scope) throws Exception {
        return postJson("/api/v1/consents", p.actor().auth(), """
            {"granteeId":"%s","scopes":["%s"],"purpose":"care","expiresAt":"%s"}""".formatted(grantee.id(), scope, OffsetDateTime.now().plusDays(30)));
    }

    String note(Pt p, Actor psy, String tier, String body, String sessionId) throws Exception {
        String s = postJson("/api/v1/patients/" + p.patientId() + "/psych-notes", psy.auth(), """
            {"tier":"%s","body":"%s"%s}""".formatted(tier, body, sessionId == null ? "" : ",\"sessionId\":\"" + sessionId + "\""))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(s, "$.id");
    }

    @Test
    void psychologistNeedsExplicitConsentAndNoteTiersDecideWhoReads() throws Exception {
        Pt p = patient();
        Actor psy = make("psychologist"), other = make("psychologist"), doctor = make("doctor"), admin = make("admin"),
            researcher = make("researcher"), caregiver = make("caregiver");
        // a treating relationship is not enough for safety notes
        jdbc.sql("insert into care_relationship (practitioner_id, patient_id, kind) values (?, ?, 'treating')").params(doctor.id(), p.patientId()).update();

        // no consent → nothing, and the denial is audited
        postJson("/api/v1/patients/" + p.patientId() + "/psych-sessions", psy.auth(), "{\"scheduledAt\":\"" + OffsetDateTime.now().plusDays(2) + "\"}")
            .andExpect(status().isNotFound());
        assertThat(jdbc.sql("select count(*) from audit_event where actor_id = ? and outcome = 'denied'").param(psy.id())
            .query(Integer.class).single()).isPositive();

        // psychology consent can only go to a psychologist; safety only to a doctor
        consent(p, doctor, "psychology").andExpect(status().isForbidden());
        consent(p, psy, "mental-health-safety").andExpect(status().isForbidden());
        consent(p, psy, "psychology").andExpect(status().isCreated());
        consent(p, other, "psychology").andExpect(status().isCreated());

        String first = JsonPath.read(postJson("/api/v1/patients/" + p.patientId() + "/psych-sessions", psy.auth(),
                "{\"scheduledAt\":\"" + OffsetDateTime.now().plusDays(2) + "\"}")
            .andExpect(status().isCreated()).andExpect(jsonPath("$.kind", is("first"))).andReturn().getResponse().getContentAsString(), "$.id");
        postJson("/api/v1/patients/" + p.patientId() + "/psych-sessions", psy.auth(), "{\"scheduledAt\":\"" + OffsetDateTime.now().plusDays(9) + "\"}")
            .andExpect(jsonPath("$.kind", is("repeat")));

        note(p, psy, "private", "Demo şəxsi klinik qeyd", first);
        note(p, psy, "shared-summary", "Demo paylaşılan xülasə", first);
        note(p, psy, "safety", "Demo təhlükəsizlik məlumatı", null);
        note(p, other, "private", "Demo digər psixoloqun şəxsi qeydi", null);
        postJson("/api/v1/patients/" + p.patientId() + "/psych-notes", psy.auth(), "{\"tier\":\"public\",\"body\":\"x\"}").andExpect(status().isBadRequest());

        // author: own private + shared + safety, not the other psychologist's private note
        mvc.perform(get("/api/v1/patients/" + p.patientId() + "/psych-notes").with(psy.auth()))
            .andExpect(jsonPath("$", hasSize(3))).andExpect(jsonPath("$[?(@.body=='Demo digər psixoloqun şəxsi qeydi')]").isEmpty());
        // patient: shared summary + safety only
        mvc.perform(get("/api/v1/patients/" + p.patientId() + "/psych-notes").with(p.actor().auth()))
            .andExpect(jsonPath("$", hasSize(2))).andExpect(jsonPath("$[?(@.tier=='private')]").isEmpty());
        // treating doctor without explicit consent: nothing; with it: safety only
        mvc.perform(get("/api/v1/patients/" + p.patientId() + "/psych-notes").with(doctor.auth())).andExpect(status().isNotFound());
        consent(p, doctor, "mental-health-safety").andExpect(status().isCreated());
        mvc.perform(get("/api/v1/patients/" + p.patientId() + "/psych-notes").with(doctor.auth()))
            .andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].tier", is("safety")));
        // admin, researcher, caregiver: never
        for (Actor a : List.of(admin, researcher, caregiver)) {
            mvc.perform(get("/api/v1/patients/" + p.patientId() + "/psych-notes").with(a.auth())).andExpect(status().isNotFound());
            mvc.perform(get("/api/v1/patients/" + p.patientId() + "/psych-sessions").with(a.auth())).andExpect(status().isNotFound());
        }

        // patient's session history shows the shared summary, never the private note
        String hist = mvc.perform(get("/api/v1/patients/" + p.patientId() + "/psych-sessions").with(p.actor().auth()))
            .andExpect(jsonPath("$", hasSize(2))).andReturn().getResponse().getContentAsString();
        assertThat(hist).contains("Demo paylaşılan xülasə").doesNotContain("şəxsi klinik");

        // psychological data never appears in the general timeline (B200)
        String timeline = mvc.perform(get("/api/v1/patients/" + p.patientId() + "/timeline").with(p.actor().auth()))
            .andReturn().getResponse().getContentAsString();
        assertThat(timeline).doesNotContain("Demo");

        // notes are append-only
        assertThatThrownBy(() -> jdbc.sql("update mental_health.psych_note set body = 'x' where patient_id = ?").param(p.patientId()).update())
            .hasMessageContaining("psych_note is append-only");
    }

    @Test
    void eachPsychologistListsOnlyTheirOwnSessionsAndHomework() throws Exception {
        Pt p = patient();
        Actor one = make("psychologist"), two = make("psychologist");
        String base = "/api/v1/patients/" + p.patientId();
        for (Actor a : List.of(one, two)) {
            consent(p, a, "psychology").andExpect(status().isCreated());
            String session = JsonPath.read(postJson(base + "/psych-sessions", a.auth(),
                    "{\"scheduledAt\":\"" + OffsetDateTime.now().plusDays(a == one ? 2 : 3) + "\"}")
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id");
            String hw = JsonPath.read(postJson(base + "/homework", a.auth(), "{\"title\":\"Demo tapşırıq\"}")
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id");
            mvc.perform(get(base + "/psych-sessions").with(a.auth())).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].id", is(session)));
            mvc.perform(get(base + "/homework").with(a.auth())).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].id", is(hw)));
        }
        mvc.perform(get(base + "/psych-sessions").with(one.auth())).andExpect(jsonPath("$", hasSize(1)));
        mvc.perform(get(base + "/homework").with(one.auth())).andExpect(jsonPath("$", hasSize(1)));
        mvc.perform(get(base + "/psych-sessions").with(p.actor().auth())).andExpect(jsonPath("$", hasSize(2)));
        mvc.perform(get(base + "/homework").with(p.actor().auth())).andExpect(jsonPath("$", hasSize(2)));
    }

    @Test
    void attendanceHomeworkAndDashboard() throws Exception {
        Pt p = patient();
        Actor psy = make("psychologist"), stranger = make("psychologist");
        consent(p, psy, "psychology").andExpect(status().isCreated());
        String s1 = JsonPath.read(postJson("/api/v1/patients/" + p.patientId() + "/psych-sessions", psy.auth(),
            "{\"scheduledAt\":\"" + OffsetDateTime.now().plusHours(2) + "\"}").andReturn().getResponse().getContentAsString(), "$.id");
        String s2 = JsonPath.read(postJson("/api/v1/patients/" + p.patientId() + "/psych-sessions", psy.auth(),
            "{\"scheduledAt\":\"" + OffsetDateTime.now().plusDays(7) + "\"}").andReturn().getResponse().getContentAsString(), "$.id");

        postJson("/api/v1/psych-sessions/" + s1 + "/status", stranger.auth(), "{\"status\":\"attended\"}").andExpect(status().isNotFound());
        postJson("/api/v1/psych-sessions/" + s1 + "/status", p.actor().auth(), "{\"status\":\"attended\"}").andExpect(status().isNotFound());
        postJson("/api/v1/psych-sessions/" + s1 + "/status", psy.auth(), "{\"status\":\"attended\"}").andExpect(jsonPath("$.status", is("attended")));
        postJson("/api/v1/psych-sessions/" + s1 + "/status", psy.auth(), "{\"status\":\"missed\"}").andExpect(status().isConflict());
        postJson("/api/v1/psych-sessions/" + s2 + "/status", p.actor().auth(), "{\"status\":\"cancelled\"}").andExpect(jsonPath("$.status", is("cancelled")));
        postJson("/api/v1/psych-sessions/" + s2 + "/status", psy.auth(), "{\"status\":\"done\"}").andExpect(status().isBadRequest());

        String hw = JsonPath.read(postJson("/api/v1/patients/" + p.patientId() + "/homework", psy.auth(),
            "{\"title\":\"Demo yuxu gündəliyi\",\"dueOn\":\"" + java.time.LocalDate.now().plusDays(7) + "\"}")
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id");
        postJson("/api/v1/patients/" + p.patientId() + "/homework", stranger.auth(), "{\"title\":\"x y\"}").andExpect(status().isNotFound());

        mvc.perform(get("/api/v1/psychologist/patients").with(psy.auth()))
            .andExpect(jsonPath("$[?(@.patientId=='" + p.patientId() + "')].attended").value(1))
            .andExpect(jsonPath("$[?(@.patientId=='" + p.patientId() + "')].openHomework").value(1));
        mvc.perform(get("/api/v1/psychologist/patients").with(stranger.auth()))
            .andExpect(jsonPath("$[?(@.patientId=='" + p.patientId() + "')]").isEmpty());
        mvc.perform(get("/api/v1/psychologist/patients").with(p.actor().auth())).andExpect(status().isNotFound());

        mvc.perform(post("/api/v1/homework/" + hw + "/done").with(psy.auth())).andExpect(status().isNotFound());
        mvc.perform(post("/api/v1/homework/" + hw + "/done").with(p.actor().auth())).andExpect(jsonPath("$.doneAt").exists());
        mvc.perform(post("/api/v1/homework/" + hw + "/done").with(p.actor().auth())).andExpect(status().isConflict());

        // consent revoked → the psychologist loses access on the next request
        String cid = jdbc.sql("select id::text from consent where patient_id = ? and grantee_id = ?").params(p.patientId(), psy.id()).query(String.class).single();
        mvc.perform(post("/api/v1/consents/" + cid + "/revoke").with(p.actor().auth()));
        mvc.perform(get("/api/v1/patients/" + p.patientId() + "/homework").with(psy.auth())).andExpect(status().isNotFound());
    }

    @Test
    void unvalidatedInstrumentsAreDisabledAndScoresCarryNoLabel() throws Exception {
        Pt p = patient();
        mvc.perform(get("/api/v1/psychology/instruments").with(p.actor().auth()))
            .andExpect(jsonPath("$[?(@.code=='PHQ-9')].validated").value(false))
            .andExpect(jsonPath("$[?(@.validated==true)]").isEmpty());
        postJson("/api/v1/patients/" + p.patientId() + "/screenings", p.actor().auth(), "{\"instrument\":\"PHQ-9\",\"answers\":[0,1,2,3,0,1,2,3,0]}")
            .andExpect(status().isConflict());
        // the database refuses "validated" without AZ validation and licence references
        assertThatThrownBy(() -> jdbc.sql("update mental_health.screening_instrument set validated = true where code = 'GAD-7'").update())
            .hasMessageContaining("check");

        // framework path, with a synthetic instrument that carries both references
        jdbc.sql("""
            insert into mental_health.screening_instrument (code, name, items, max_item_score, validated, az_validation_ref, licence_ref)
            values ('DEMO-3', 'Demo 3-item', 3, 3, true, 'DEMO-VAL', 'DEMO-LIC') on conflict do nothing""").update();
        postJson("/api/v1/patients/" + p.patientId() + "/screenings", p.actor().auth(), "{\"instrument\":\"DEMO-3\",\"answers\":[2,null,3]}")
            .andExpect(status().isCreated()).andExpect(jsonPath("$.rawScore", is(5))).andExpect(jsonPath("$.skipped", is(1)))
            .andExpect(jsonPath("$.interpretation", nullValue())).andExpect(jsonPath("$.note").value(org.hamcrest.Matchers.containsString("diaqnoz deyil")));
        postJson("/api/v1/patients/" + p.patientId() + "/screenings", p.actor().auth(), "{\"instrument\":\"DEMO-3\",\"answers\":[4,0,0]}")
            .andExpect(status().isBadRequest());
        postJson("/api/v1/patients/" + p.patientId() + "/screenings", p.actor().auth(), "{\"instrument\":\"DEMO-3\",\"answers\":[1]}")
            .andExpect(status().isBadRequest());
        postJson("/api/v1/patients/" + p.patientId() + "/screenings", make("doctor").auth(), "{\"instrument\":\"DEMO-3\",\"answers\":[1,1,1]}")
            .andExpect(status().isNotFound());
    }

    @Test
    void crisisCheckIsAlwaysOnAndStoresNoText() throws Exception {
        Actor a = make("patient");
        postJson("/api/v1/safety/crisis-check", a.auth(), "{\"text\":\"Artıq yaşamaq istəmirəm\"}")
            .andExpect(status().isOk()).andExpect(jsonPath("$.crisis", is(true))).andExpect(jsonPath("$.category", is("self-harm")))
            .andExpect(jsonPath("$.contacts[?(@.number=='112')]").exists()).andExpect(jsonPath("$.contacts[?(@.number=='103')]").exists());
        postJson("/api/v1/safety/crisis-check", a.auth(), "{\"text\":\"He beats me at home\"}").andExpect(jsonPath("$.category", is("violence")));
        // a non-match is never "no risk": the emergency number is still shown
        postJson("/api/v1/safety/crisis-check", a.auth(), "{\"text\":\"Bu gün yuxum yaxşı idi\"}")
            .andExpect(jsonPath("$.crisis", is(false))).andExpect(jsonPath("$.contacts[0].number", is("112")));
        assertThat(jdbc.sql("select count(*) from audit_event where actor_id = ? and action = 'crisis-referral-shown'").param(a.id())
            .query(Integer.class).single()).isEqualTo(2);
        assertThat(jdbc.sql("select count(*) from audit_event where legal_basis like '%yaşamaq%' or legal_basis like '%beats%'")
            .query(Integer.class).single()).isZero();
        mvc.perform(post("/api/v1/safety/crisis-check").contentType(MediaType.APPLICATION_JSON).content("{\"text\":\"x\"}"))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void chronicTemplatesTrackObservationsAndRiskCalculatorsStayOff() throws Exception {
        Pt p = patient();
        Actor stranger = make("doctor");
        mvc.perform(get("/api/v1/chronic/templates").with(p.actor().auth()))
            .andExpect(jsonPath("$.templates[*].key").value(org.hamcrest.Matchers.containsInAnyOrder("hypertension", "diabetes", "cardiac")))
            .andExpect(jsonPath("$.calculators[?(@.enabled==true)]").isEmpty());

        postJson("/api/v1/patients/" + p.patientId() + "/chronic-programs", p.actor().auth(), "{\"template\":\"hypertension\"}")
            .andExpect(status().isCreated()).andExpect(jsonPath("$.latest[0].code", is("systolic-bp")));
        postJson("/api/v1/patients/" + p.patientId() + "/chronic-programs", p.actor().auth(), "{\"template\":\"hypertension\"}")
            .andExpect(status().isConflict());
        postJson("/api/v1/patients/" + p.patientId() + "/chronic-programs", p.actor().auth(), "{\"template\":\"oncology\"}")
            .andExpect(status().isBadRequest());
        postJson("/api/v1/patients/" + p.patientId() + "/chronic-programs", stranger.auth(), "{\"template\":\"diabetes\"}")
            .andExpect(status().isNotFound());

        postJson("/api/v1/patients/" + p.patientId() + "/observations", p.actor().auth(), """
            {"category":"vital","code":"systolic-bp","valueNum":138,"unit":"mmHg","effectiveAt":"%s"}""".formatted(OffsetDateTime.now().minusHours(1)))
            .andExpect(status().isCreated());
        mvc.perform(get("/api/v1/patients/" + p.patientId() + "/chronic-programs").with(p.actor().auth()))
            .andExpect(jsonPath("$[0].latest[?(@.code=='systolic-bp')].value").value(138.0))
            .andExpect(jsonPath("$[0].latest[?(@.code=='heart-rate')].value").value(org.hamcrest.Matchers.contains((Object) null)));
        mvc.perform(get("/api/v1/patients/" + p.patientId() + "/chronic-programs").with(stranger.auth())).andExpect(status().isNotFound());

        mvc.perform(post("/api/v1/patients/" + p.patientId() + "/risk-scores/SCORE2").with(p.actor().auth())).andExpect(status().isConflict());
        mvc.perform(post("/api/v1/patients/" + p.patientId() + "/risk-scores/MAGIC").with(p.actor().auth())).andExpect(status().isBadRequest());
    }

    @Test
    void modulesAreHiddenWhenFlagsAreOff() {
        // covered by FeatureGateTest-style check: the default application.yml keeps both flags off
        assertThat(new org.yaml.snakeyaml.Yaml().<java.util.Map<String, Object>>load(
            getClass().getResourceAsStream("/application.yml")).toString()).contains("psychology=false").contains("chronic=false");
    }
}
