package az.medassist.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.medassist.core.alerts.AlertEngine;
import com.jayway.jsonpath.JsonPath;
import java.math.BigDecimal;
import java.time.LocalDate;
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

/** Issue #8 — clinical alert engine and medication safety (A095–A109, B142–B149). Synthetic data only. */
@IntegrationTest
@TestPropertySource(properties = {"medassist.features.flags.dialysis=true", "medassist.features.flags.clinical-alerts=true"})
class AlertTest {

    static final String D1 = "00000000-0000-4000-8000-00000000d001", D2 = "00000000-0000-4000-8000-00000000d002";
    static final RequestPostProcessor DOCTOR = user(D1).roles("DOCTOR");
    static final RequestPostProcessor SECOND_DOCTOR = user(D2).roles("DOCTOR");
    static final RequestPostProcessor ADMIN = user("00000000-0000-4000-8000-00000000e001").roles("ADMIN");
    static final LocalDate TODAY = LocalDate.now(ZoneId.of("Asia/Baku"));

    @Autowired MockMvc mvc;
    @Autowired JdbcClient jdbc;

    record Person(UUID userId, UUID patientId, RequestPostProcessor auth) {}

    /** A synthetic patient treated by BOTH demo doctors (so four-eyes approval is possible). */
    Person patient(boolean secondDoctor) {
        UUID u = UUID.randomUUID(), p = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, 'patient', 'Demo Xəbərdarlıq')").param(u).update();
        jdbc.sql("insert into patient (id, user_id, display_name) values (?, ?, 'Demo Xəbərdarlıq')").params(p, u).update();
        jdbc.sql("insert into care_relationship (practitioner_id, patient_id, kind) values (?::uuid, ?, 'dialysis-team')").params(D1, p).update();
        if (secondDoctor) jdbc.sql("insert into care_relationship (practitioner_id, patient_id, kind) values (?::uuid, ?, 'treating')").params(D2, p).update();
        return new Person(u, p, user(u.toString()).roles("PATIENT"));
    }

    String base(Person p) { return "/api/v1/patients/" + p.patientId(); }

    ResultActions postJson(String url, RequestPostProcessor who, String body) throws Exception {
        return mvc.perform(post(url).with(who).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    String rule(String metric, String cmp, String threshold, String severity, String extra) {
        return """
            {"metric":"%s","comparator":"%s","threshold":%s,"severity":"%s",
             "rationale":"Demo həkim qərarı, sintetik test"%s}""".formatted(metric, cmp, threshold, severity, extra);
    }

    /** Drafts with D1 and approves with D2; returns the rule id. */
    String activeRule(Person p, String metric, String cmp, String threshold, String severity) throws Exception {
        String id = JsonPath.read(postJson(base(p) + "/alert-rules", DOCTOR, rule(metric, cmp, threshold, severity, ""))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id");
        postJson(base(p) + "/alert-rules/" + id + "/approve", SECOND_DOCTOR, "").andExpect(status().isOk())
            .andExpect(jsonPath("$.status", is("active")));
        return id;
    }

    String session(Person p, LocalDate date, String pre, String post, int sys, String symptoms) throws Exception {
        String body = """
            {"date":"%s","preWeightKg":%s,"postWeightKg":%s,"preSystolic":%d,"preDiastolic":80,"prePulse":80,
             "symptoms":[%s]}""".formatted(date, pre, post, sys, symptoms);
        return JsonPath.read(postJson(base(p) + "/dialysis-sessions", p.auth(), body).andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString(), "$.id");
    }

    // ---- pure engine (B148) ----

    @Test
    void engineIsDeterministicSkipsMissingDataAndIgnoresDemoRules() {
        UUID a = UUID.randomUUID(), b = UUID.randomUUID(), c = UUID.randomUUID();
        List<AlertEngine.Rule> rules = List.of(
            new AlertEngine.Rule(a, 2, "pre_systolic", ">=", new BigDecimal("170"), "high", false),
            new AlertEngine.Rule(b, 1, "post_pulse", "<=", new BigDecimal("50"), "medium", false),
            new AlertEngine.Rule(c, 1, "pre_systolic", ">=", new BigDecimal("100"), "low", true));
        var r = AlertEngine.evaluate(rules, Map.of("pre_systolic", new BigDecimal("170")), List.of(), false);
        assertThat(r.findings()).singleElement().satisfies(f -> {
            assertThat(f.ruleId()).isEqualTo(a);
            assertThat(f.ruleVersion()).isEqualTo(2);
            assertThat(f.reason()).contains("pre_systolic = 170", ">= 170", "v2");
        });
        assertThat(r.skippedMissingData()).containsExactly(b);
        assertThat(r.evaluated()).isEqualTo(1);
        assertThat(AlertEngine.evaluate(rules, Map.of("pre_systolic", new BigDecimal("150")), List.of(), true).findings())
            .singleElement().satisfies(f -> assertThat(f.reason()).contains("DEMO"));
        assertThat(AlertEngine.evaluate(rules, Map.of("pre_systolic", new BigDecimal("169.9")), List.of(), false).findings()).isEmpty();
    }

    @Test
    void emergencySymptomsAreCriticalEvenWithoutAnyRule() {
        var r = AlertEngine.evaluate(List.of(), Map.of(), List.of(" Chest-Pain ", "cramps"), false);
        assertThat(r.findings()).singleElement().satisfies(f -> {
            assertThat(f.severity()).isEqualTo("critical");
            assertThat(f.kind()).isEqualTo("emergency-symptom");
            assertThat(f.reason()).contains("103", "chest-pain");
        });
        assertThat(AlertEngine.evaluate(List.of(), Map.of(), List.of("cramps"), false).findings()).isEmpty();
    }

    // ---- API ----

    @Test
    void noThresholdsAreInventedWithoutApprovedRules() throws Exception {
        Person p = patient(true);
        session(p, TODAY.minusDays(2), "60", "58", 200, "");
        // a draft rule is not active yet
        postJson(base(p) + "/alert-rules", DOCTOR, rule("pre_systolic", ">=", "150", "high", "")).andExpect(status().isCreated());
        session(p, TODAY.minusDays(1), "60", "58", 210, "");
        mvc.perform(get(base(p) + "/alerts").with(DOCTOR)).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void approvedRuleRaisesAlertWithProvenanceAndAcknowledgement() throws Exception {
        Person p = patient(true);
        String ruleId = activeRule(p, "pre_systolic", ">=", "170", "high");
        String sessionId = session(p, TODAY, "61", "59", 182, "");
        mvc.perform(get(base(p) + "/alerts").with(p.auth())).andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].kind", is("threshold")))
            .andExpect(jsonPath("$[0].ruleId", is(ruleId)))
            .andExpect(jsonPath("$[0].ruleVersion", is(1)))
            .andExpect(jsonPath("$[0].severity", is("high")))
            .andExpect(jsonPath("$[0].sourceId", is(sessionId)))
            .andExpect(jsonPath("$[0].status", is("open")))
            .andExpect(jsonPath("$[0].disclaimer", containsString("diaqnoz deyil")));
        String alertId = JsonPath.read(mvc.perform(get(base(p) + "/alerts").with(DOCTOR)).andReturn().getResponse().getContentAsString(), "$[0].id");
        postJson(base(p) + "/alerts/" + alertId + "/acknowledge", DOCTOR, "{\"note\":\"Zəng edildi (demo)\"}")
            .andExpect(status().isOk()).andExpect(jsonPath("$.status", is("acknowledged")))
            .andExpect(jsonPath("$.acknowledgedBy", is(D1)));
        postJson(base(p) + "/alerts/" + alertId + "/acknowledge", DOCTOR, "{}").andExpect(status().isConflict());
        mvc.perform(get(base(p) + "/alerts?status=open").with(DOCTOR)).andExpect(jsonPath("$", hasSize(0)));
        assertThat(jdbc.sql("select count(*) from audit_event where resource_type = 'clinical_alert' and action = 'acknowledge' and patient_id = ?")
            .param(p.patientId()).query(Integer.class).single()).isEqualTo(1);
    }

    @Test
    void interdialyticGainUsesPreviousPostWeightAndMissingPreviousIsSkipped() throws Exception {
        Person p = patient(true);
        activeRule(p, "interdialytic_gain_kg", ">=", "3", "medium");
        session(p, TODAY.minusDays(3), "63", "60", 140, "");   // no previous session: gain not computed
        session(p, TODAY.minusDays(1), "63.5", "60.5", 140, ""); // 63.5 − 60 = 3.5
        mvc.perform(get(base(p) + "/alerts").with(DOCTOR)).andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].observedValue", is(3.5)));
    }

    @Test
    void emergencySymptomIsRecordedAsCriticalOnSessionEntry() throws Exception {
        Person p = patient(false);
        session(p, TODAY, "60", "58", 130, "\"breathlessness\"");
        mvc.perform(get(base(p) + "/alerts").with(p.auth())).andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].kind", is("emergency-symptom")))
            .andExpect(jsonPath("$[0].severity", is("critical")))
            .andExpect(jsonPath("$[0].reason", containsString("103")));
    }

    @Test
    void fourEyesVersioningAndRetirement() throws Exception {
        Person p = patient(true);
        String v1 = JsonPath.read(postJson(base(p) + "/alert-rules", DOCTOR, rule("pre_pulse", ">=", "120", "medium", ""))
            .andReturn().getResponse().getContentAsString(), "$.id");
        postJson(base(p) + "/alert-rules/" + v1 + "/approve", DOCTOR, "").andExpect(status().isForbidden());
        postJson(base(p) + "/alert-rules/" + v1 + "/approve", SECOND_DOCTOR, "").andExpect(status().isOk());
        String key = JsonPath.read(mvc.perform(get(base(p) + "/alert-rules").with(DOCTOR)).andReturn().getResponse().getContentAsString(), "$[0].ruleKey");
        String v2 = JsonPath.read(postJson(base(p) + "/alert-rules", SECOND_DOCTOR,
                rule("pre_pulse", ">=", "110", "medium", ",\"ruleKey\":\"" + key + "\""))
            .andExpect(jsonPath("$.version", is(2))).andExpect(jsonPath("$.status", is("draft")))
            .andReturn().getResponse().getContentAsString(), "$.id");
        postJson(base(p) + "/alert-rules/" + v2 + "/approve", DOCTOR, "").andExpect(status().isOk());
        mvc.perform(get(base(p) + "/alert-rules").with(DOCTOR))
            .andExpect(jsonPath("$[?(@.version == 1)].status", hasItem("retired")))
            .andExpect(jsonPath("$[?(@.version == 2)].status", hasItem("active")));
        postJson(base(p) + "/alert-rules/" + v2 + "/approve", DOCTOR, "").andExpect(status().isConflict());
        postJson(base(p) + "/alert-rules/" + v2 + "/retire", DOCTOR, "").andExpect(jsonPath("$.status", is("retired")));
        // the database refuses self-approval even if the service were bypassed
        assertThatThrownBy(() -> jdbc.sql("update alert_rule set approved_by = created_by where id = ?::uuid").param(v1).update())
            .hasMessageContaining("rule_four_eyes");
    }

    @Test
    void onlyTreatingCliniciansManageRulesAndOthersGet404() throws Exception {
        Person p = patient(false);
        postJson(base(p) + "/alert-rules", p.auth(), rule("pre_systolic", ">=", "170", "high", "")).andExpect(status().isNotFound());
        postJson(base(p) + "/alert-rules", SECOND_DOCTOR, rule("pre_systolic", ">=", "170", "high", "")).andExpect(status().isNotFound());
        postJson(base(p) + "/alert-rules", ADMIN, rule("pre_systolic", ">=", "170", "high", "")).andExpect(status().isNotFound());
        mvc.perform(get(base(p) + "/alerts").with(SECOND_DOCTOR)).andExpect(status().isNotFound());
        mvc.perform(get(base(p) + "/alerts").with(ADMIN)).andExpect(status().isNotFound());
        Person other = patient(false);
        mvc.perform(get(base(p) + "/alerts").with(other.auth())).andExpect(status().isNotFound());
        postJson(base(p) + "/alert-rules", DOCTOR, rule("unknown_metric", ">=", "1", "high", "")).andExpect(status().isBadRequest());
        postJson(base(p) + "/alert-rules", DOCTOR, rule("pre_systolic", ">", "1", "high", "")).andExpect(status().isBadRequest());
    }

    @Test
    void caregiverSeesAlertsWithConsentButCannotAcknowledge() throws Exception {
        Person p = patient(false);
        session(p, TODAY, "60", "58", 130, "\"fainting\"");
        UUID c = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, 'caregiver', 'Demo Baxıcı')").param(c).update();
        jdbc.sql("""
            insert into consent (id, patient_id, grantee_id, scopes, purpose, expires_at, granted_by)
            values (?, ?, ?, ?, 'family-monitoring', now() + interval '30 days', ?)""")
            .params(UUID.randomUUID(), p.patientId(), c, new String[] {"alerts"}, p.userId()).update();
        RequestPostProcessor carer = user(c.toString()).roles("CAREGIVER");
        String alertId = JsonPath.read(mvc.perform(get(base(p) + "/alerts").with(carer)).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString(), "$[0].id");
        postJson(base(p) + "/alerts/" + alertId + "/acknowledge", carer, "{}").andExpect(status().isNotFound());
        postJson(base(p) + "/alerts/" + alertId + "/acknowledge", p.auth(), "{}").andExpect(status().isOk());
    }

    @Test
    void medicationCheckFindsAllergyAndDuplicateAndSaysWhatWasNotChecked() throws Exception {
        Person p = patient(false);
        jdbc.sql("""
            insert into allergy_intolerance (id, patient_id, kind, substance, reaction, severity, source, entered_by)
            values (?, ?, 'allergy', 'Penisillin', 'səpgi', 'moderate', 'CLINIC', ?::uuid)""")
            .params(UUID.randomUUID(), p.patientId(), D1).update();
        jdbc.sql("""
            insert into medication_statement (id, patient_id, medication, status, source, entered_by)
            values (?, ?, 'Demo dərman Y', 'active', 'PATIENT', ?)""")
            .params(UUID.randomUUID(), p.patientId(), p.userId()).update();
        postJson(base(p) + "/medication-check", DOCTOR, "{\"medication\":\"Penisillin G (demo)\"}").andExpect(status().isOk())
            .andExpect(jsonPath("$.findings", hasSize(1)))
            .andExpect(jsonPath("$.findings[0].check", is("allergy")))
            .andExpect(jsonPath("$.findings[0].severity", is("critical")))
            .andExpect(jsonPath("$.notChecked", hasItem("drug-drug-interaction")))
            .andExpect(jsonPath("$.disclaimer", containsString("həkimindir")));
        postJson(base(p) + "/medication-check", DOCTOR, "{\"medication\":\"demo dərman y\"}")
            .andExpect(jsonPath("$.findings[0].check", is("duplicate-active-medication")));
        postJson(base(p) + "/medication-check", DOCTOR, "{\"medication\":\"Başqa\"}").andExpect(jsonPath("$.findings", hasSize(0)));
        postJson(base(p) + "/medication-check", p.auth(), "{\"medication\":\"Penisillin\"}").andExpect(status().isNotFound());
        postJson(base(p) + "/medication-check", SECOND_DOCTOR, "{\"medication\":\"Penisillin\"}").andExpect(status().isNotFound());
    }

    // ---- edited sessions ----

    void edit(Person p, String sessionId, int sys, String symptoms) throws Exception {
        int version = jdbc.sql("select version from dialysis_session where id = ?::uuid").param(sessionId).query(Integer.class).single();
        mvc.perform(put(base(p) + "/dialysis-sessions/" + sessionId).with(p.auth()).contentType(MediaType.APPLICATION_JSON).content("""
            {"version":%d,"session":{"date":"%s","preWeightKg":60,"postWeightKg":58,"preSystolic":%d,"preDiastolic":80,"prePulse":80,
             "symptoms":[%s]}}""".formatted(version, TODAY, sys, symptoms))).andExpect(status().isOk());
    }

    List<String> openReasons(Person p) throws Exception {
        return JsonPath.read(mvc.perform(get(base(p) + "/alerts?status=open").with(DOCTOR)).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8), "$[*].reason");
    }

    void acknowledgeOpen(Person p) throws Exception {
        List<String> ids = JsonPath.read(mvc.perform(get(base(p) + "/alerts?status=open").with(DOCTOR)).andReturn().getResponse()
            .getContentAsString(), "$[*].id");
        assertThat(ids).hasSize(1);
        postJson(base(p) + "/alerts/" + ids.get(0) + "/acknowledge", DOCTOR, "{\"note\":\"Baxıldı (demo)\"}").andExpect(status().isOk());
    }

    @Test
    void newEmergencySymptomAfterAcknowledgementRaisesAnOpenAlertAndKeepsTheFirst() throws Exception {
        Person p = patient(false);
        String s = session(p, TODAY, "60", "58", 130, "\"fainting\"");
        acknowledgeOpen(p);
        edit(p, s, 131, "\"fainting\",\"cramps\"");   // no new emergency symptom
        assertThat(openReasons(p)).isEmpty();
        edit(p, s, 131, "\"fainting\",\"chest-pain\"");
        assertThat(openReasons(p)).singleElement().asString().contains("chest-pain", "fainting");
        edit(p, s, 132, "\"chest-pain\"");             // fewer symptoms: nothing new
        assertThat(openReasons(p)).hasSize(1);
        assertThat(jdbc.sql("select ack_note from clinical_alert where patient_id = ? and status = 'acknowledged'").param(p.patientId())
            .query(String.class).list()).containsExactly("Baxıldı (demo)");
        // a symptom added while the alert is still open is not lost either
        edit(p, s, 132, "\"chest-pain\",\"seizure\"");
        assertThat(openReasons(p)).hasSize(2).anySatisfy(r -> assertThat(r).contains("seizure"));
    }

    @Test
    void onlyAWorseValueRaisesTheThresholdAlertAgain() throws Exception {
        Person p = patient(true);
        activeRule(p, "pre_systolic", ">=", "170", "high");
        String s = session(p, TODAY, "60", "58", 182, "");
        acknowledgeOpen(p);
        edit(p, s, 182, "");
        edit(p, s, 175, "");
        assertThat(openReasons(p)).isEmpty();
        edit(p, s, 195, "");
        assertThat(openReasons(p)).singleElement().asString().contains("195");
        acknowledgeOpen(p);

        // for a "<=" rule, lower is worse
        Person q = patient(true);
        activeRule(q, "pre_systolic", "<=", "90", "high");
        String t = session(q, TODAY, "60", "58", 88, "");
        acknowledgeOpen(q);
        edit(q, t, 89, "");
        assertThat(openReasons(q)).isEmpty();
        edit(q, t, 84, "");
        assertThat(openReasons(q)).singleElement().asString().contains("84");
    }
}
