package az.medassist.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.medassist.core.risk.ValidationMetrics;
import az.medassist.core.risk.ValidationMetrics.Row;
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

/** Issue #19 — model & evidence registry. No model ever produces a risk in this MVP. Synthetic data only. */
@IntegrationTest
@TestPropertySource(properties = {"medassist.features.flags.risk-registry=true"})
class RiskRegistryTest {

    @Autowired MockMvc mvc;
    @Autowired JdbcClient jdbc;

    RequestPostProcessor make(String role) {
        UUID u = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, ?, 'Demo')").params(u, role).update();
        return user(u.toString()).roles(role.toUpperCase());
    }

    @Test
    void metricsMatchHandComputedValues() {
        // 2 events, 2 non-events; one inversion (0.4 event < 0.6 non-event) → AUROC 3/4
        List<Row> rows = List.of(new Row(0.9, 1, "F"), new Row(0.4, 1, "M"), new Row(0.6, 0, "F"), new Row(0.1, 0, "M"));
        var m = ValidationMetrics.compute(rows, 0.5);
        assertThat(m.auroc()).isCloseTo(0.75, within(1e-9));
        assertThat(m.brier()).isCloseTo((0.01 + 0.36 + 0.36 + 0.01) / 4, within(1e-9));
        assertThat(m.sensitivity()).isCloseTo(0.5, within(1e-9));
        assertThat(m.specificity()).isCloseTo(0.5, within(1e-9));
        assertThat(m.ppv()).isCloseTo(0.5, within(1e-9));
        assertThat(m.npv()).isCloseTo(0.5, within(1e-9));
        // AP: ranks 0.9(+) P=1, 0.6(-), 0.4(+) P=2/3 → (1 + 2/3)/2
        assertThat(m.auprc()).isCloseTo((1 + 2.0 / 3) / 2, within(1e-9));
        assertThat(m.netBenefit()).isCloseTo(1.0 / 4 - 1.0 / 4 * 1, within(1e-9));
        assertThat(ValidationMetrics.bySubgroup(rows, 0.5)).containsOnlyKeys("F", "M");
    }

    @Test
    void perfectlyCalibratedPredictionsHaveSlopeOneInterceptZero() {
        List<Row> rows = new ArrayList<>();
        // for each p, outcomes in exact proportion p (out of 10)
        for (double p : new double[] {0.1, 0.3, 0.5, 0.7, 0.9}) {
            int events = (int) Math.round(p * 10);
            for (int i = 0; i < 10; i++) rows.add(new Row(p, i < events ? 1 : 0, null));
        }
        var m = ValidationMetrics.compute(rows, 0.5);
        assertThat(m.calibrationSlope()).isCloseTo(1.0, within(1e-6));
        assertThat(m.calibrationIntercept()).isCloseTo(0.0, within(1e-6));
        // single-class cohort: discrimination and calibration are undefined (null, never 0)
        var one = ValidationMetrics.compute(List.of(new Row(0.2, 0, null), new Row(0.3, 0, null)), 0.5);
        assertThat(one.auroc()).isNull();
        assertThat(one.calibrationSlope()).isNull();
        assertThat(one.sensitivity()).isNull();
    }

    @Test
    void registryListsExternalModelsDisabledAndRiskIsNeverShown() throws Exception {
        RequestPostProcessor doctor = make("doctor");
        mvc.perform(get("/api/v1/risk-models").with(doctor)).andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.key=='canrisk-boadicea')].status").value("registered"))
            .andExpect(jsonPath("$[?(@.key=='brcapro')].outputKind").value("carrier-probability"))
            .andExpect(jsonPath("$[?(@.enabled==true)]").isEmpty());
        mvc.perform(get("/api/v1/risk-models").with(make("patient"))).andExpect(status().isNotFound());

        UUID u = UUID.randomUUID(), p = UUID.randomUUID(), d = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, 'patient', 'Demo P')").param(u).update();
        jdbc.sql("insert into patient (id, user_id, display_name) values (?, ?, 'Demo P')").params(p, u).update();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, 'doctor', 'Demo D')").param(d).update();
        jdbc.sql("insert into care_relationship (practitioner_id, patient_id, kind) values (?, ?, 'treating')").params(d, p).update();
        RequestPostProcessor treating = user(d.toString()).roles("DOCTOR");
        mvc.perform(post("/api/v1/patients/" + p + "/risk-assessments").with(doctor).contentType(MediaType.APPLICATION_JSON)
            .content("{\"modelKey\":\"gail\"}")).andExpect(status().isNotFound());
        mvc.perform(post("/api/v1/patients/" + p + "/risk-assessments").with(treating).contentType(MediaType.APPLICATION_JSON)
                .content("{\"modelKey\":\"gail\"}"))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.detail", containsString("no risk is shown")));
    }

    @Test
    void approvalNeedsValidationLeadLicenceAndASecondAdmin() throws Exception {
        RequestPostProcessor admin1 = make("admin"), admin2 = make("admin"), researcher = make("researcher");
        String key = "findrisc";
        mvc.perform(post("/api/v1/admin/risk-models/" + key + "/approve").with(admin1)).andExpect(status().isConflict());
        StringBuilder rows = new StringBuilder();
        for (int i = 0; i < 40; i++) rows.append(i == 0 ? "" : ",").append("{\"p\":").append((i % 10) / 10.0 + 0.05)
            .append(",\"y\":").append(i % 3 == 0 ? 1 : 0).append(",\"group\":\"").append(i % 2 == 0 ? "F" : "M").append("\"}");
        mvc.perform(post("/api/v1/risk-models/" + key + "/validations").with(make("doctor")).contentType(MediaType.APPLICATION_JSON)
            .content("{\"cohortLabel\":\"x\",\"threshold\":0.5,\"rows\":[" + rows + "]}")).andExpect(status().isNotFound());
        mvc.perform(post("/api/v1/risk-models/" + key + "/validations").with(researcher).contentType(MediaType.APPLICATION_JSON)
                .content("{\"cohortLabel\":\"Sintetik kohort A\",\"threshold\":0.5,\"rows\":[" + rows + "]}"))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.overall.n", is(40)))
            .andExpect(jsonPath("$.subgroups.F.n", is(20))).andExpect(jsonPath("$.overall.threshold", is(0.5)));
        mvc.perform(post("/api/v1/risk-models/" + key + "/validations").with(researcher).contentType(MediaType.APPLICATION_JSON)
            .content("{\"cohortLabel\":\"bad\",\"threshold\":0.5,\"rows\":[{\"p\":1.2,\"y\":1}]}")).andExpect(status().isBadRequest());
        mvc.perform(post("/api/v1/admin/risk-models/" + key + "/approve").with(admin1))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.detail", containsString("clinical lead")));
        mvc.perform(post("/api/v1/admin/risk-models/" + key + "/governance").with(admin1).contentType(MediaType.APPLICATION_JSON)
            .content("{\"clinicalLead\":\"Demo Klinik Rəhbər\",\"licenseStatus\":\"unconfirmed\"}")).andExpect(status().isOk());
        mvc.perform(post("/api/v1/admin/risk-models/" + key + "/approve").with(admin2))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.detail", containsString("Licence")));
        mvc.perform(post("/api/v1/admin/risk-models/" + key + "/governance").with(admin1).contentType(MediaType.APPLICATION_JSON)
            .content("{\"clinicalLead\":\"Demo Klinik Rəhbər\",\"licenseStatus\":\"confirmed\"}")).andExpect(status().isOk());
        mvc.perform(post("/api/v1/admin/risk-models/" + key + "/approve").with(admin1))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.detail", containsString("registrant")));
        mvc.perform(post("/api/v1/admin/risk-models/" + key + "/approve").with(admin2))
            .andExpect(status().isOk()).andExpect(jsonPath("$.status", is("approved"))).andExpect(jsonPath("$.enabled", is(false)));
        mvc.perform(post("/api/v1/admin/risk-models/" + key + "/governance").with(admin1).contentType(MediaType.APPLICATION_JSON)
            .content("{\"clinicalLead\":\"X\",\"licenseStatus\":\"confirmed\"}")).andExpect(status().isConflict());
        // the database itself refuses an enabled model that is not approved
        org.assertj.core.api.Assertions.assertThatThrownBy(() ->
            jdbc.sql("update risk_model set enabled = true where model_key = 'gail'").update()).isInstanceOf(Exception.class);
    }

    @Test
    void evidenceOnlyFromTrustedPublishersWithLevels() throws Exception {
        RequestPostProcessor admin = make("admin");
        String ok = "{\"publisher\":\"WHO\",\"title\":\"Demo guideline (synthetic entry)\",\"url\":\"https://www.who.int/publications/demo\","
            + "\"publishedOn\":\"2024-01-15\",\"studyType\":\"guideline\",\"disease\":\"kidney\",\"population\":\"Adults\",\"license\":\"CC BY-NC-SA 3.0 IGO\",\"lang\":\"en\"}";
        mvc.perform(post("/api/v1/admin/evidence").with(admin).contentType(MediaType.APPLICATION_JSON).content(ok))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.evidenceLevel", startsWith("2")));
        mvc.perform(post("/api/v1/admin/evidence").with(admin).contentType(MediaType.APPLICATION_JSON)
            .content(ok.replace("https://www.who.int", "https://who.int.evil.example"))).andExpect(status().isBadRequest());
        mvc.perform(post("/api/v1/admin/evidence").with(admin).contentType(MediaType.APPLICATION_JSON)
            .content(ok.replace("https://", "http://"))).andExpect(status().isBadRequest());
        mvc.perform(post("/api/v1/admin/evidence").with(admin).contentType(MediaType.APPLICATION_JSON)
            .content(ok.replace("\"WHO\"", "\"BLOG\""))).andExpect(status().isBadRequest());
        mvc.perform(post("/api/v1/admin/evidence").with(admin).contentType(MediaType.APPLICATION_JSON)
            .content(ok.replace("2024-01-15", "2999-01-01"))).andExpect(status().isBadRequest());
        mvc.perform(post("/api/v1/admin/evidence").with(make("doctor")).contentType(MediaType.APPLICATION_JSON).content(ok))
            .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/evidence").param("disease", "kidney").with(make("doctor")))
            .andExpect(status().isOk()).andExpect(jsonPath("$[0].publisher", is("WHO")));
    }
}
