package az.medassist.core;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.nullValue;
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
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Issue #23 — translation shown only after validation by a different clinician. Synthetic text only. */
@IntegrationTest
@TestPropertySource(properties = {"medassist.features.flags.translation=true"})
class TranslationTest {

    @Autowired MockMvc mvc;
    @Autowired JdbcClient jdbc;

    RequestPostProcessor make(String role) {
        UUID u = UUID.randomUUID();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, ?, 'Demo')").params(u, role).update();
        return user(u.toString()).roles(role.toUpperCase());
    }

    static final String DRAFT = "{\"sourceLang\":\"en\",\"targetLang\":\"az\",\"country\":\"AZ\","
        + "\"sourceText\":\"Check blood pressure before dialysis (synthetic demo text).\","
        + "\"translatedText\":\"Dializdən əvvəl təzyiqi yoxlayın (sintetik demo mətn).\"}";

    @Test
    void draftIsHiddenUntilASecondClinicianValidates() throws Exception {
        RequestPostProcessor translator = make("doctor"), reviewer = make("doctor"), patient = make("patient");
        String body = mvc.perform(post("/api/v1/translations").with(translator).contentType(MediaType.APPLICATION_JSON).content(DRAFT))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.status", is("draft")))
            .andExpect(jsonPath("$.terms", hasSize(2)))
            // "blood pressure" → expected "qan təzyiqi" is missing in the draft
            .andExpect(jsonPath("$.terminologyWarnings", hasItem(containsString("qan təzyiqi"))))
            .andExpect(jsonPath("$.countryRule", containsString("Azərbaycan")))
            .andExpect(jsonPath("$.localApplicability", containsString("never applied automatically")))
            .andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(body, "$.id");
        mvc.perform(get("/api/v1/translations/" + id).with(patient)).andExpect(status().isNotFound());
        mvc.perform(post("/api/v1/translations/" + id + "/review").with(translator).contentType(MediaType.APPLICATION_JSON)
            .content("{\"approve\":true}")).andExpect(status().isConflict());
        mvc.perform(post("/api/v1/translations/" + id + "/review").with(reviewer).contentType(MediaType.APPLICATION_JSON)
            .content("{\"approve\":true}")).andExpect(status().isOk()).andExpect(jsonPath("$.status", is("validated")));
        mvc.perform(post("/api/v1/translations/" + id + "/review").with(reviewer).contentType(MediaType.APPLICATION_JSON)
            .content("{\"approve\":false}")).andExpect(status().isConflict());
        mvc.perform(get("/api/v1/translations/" + id).with(patient)).andExpect(status().isOk())
            .andExpect(jsonPath("$.original", containsString("blood pressure")))
            .andExpect(jsonPath("$.translation", containsString("Dializdən")))
            .andExpect(jsonPath("$.terminologyWarnings", hasSize(0)));
    }

    @Test
    void rejectedTranslationIsNeverShownAndCountryRulesApply() throws Exception {
        RequestPostProcessor translator = make("doctor"), reviewer = make("doctor");
        String id = JsonPath.read(mvc.perform(post("/api/v1/translations").with(translator).contentType(MediaType.APPLICATION_JSON).content(DRAFT))
            .andReturn().getResponse().getContentAsString(), "$.id");
        mvc.perform(post("/api/v1/translations/" + id + "/review").with(reviewer).contentType(MediaType.APPLICATION_JSON)
            .content("{\"approve\":false}")).andExpect(jsonPath("$.status", is("rejected"))).andExpect(jsonPath("$.translation", nullValue()));
        mvc.perform(get("/api/v1/translations/" + id).with(make("patient"))).andExpect(status().isNotFound());
        // Germany requires German output; an AZ target for DE is refused; unknown country refused
        mvc.perform(post("/api/v1/translations").with(translator).contentType(MediaType.APPLICATION_JSON)
            .content(DRAFT.replace("\"country\":\"AZ\"", "\"country\":\"DE\""))).andExpect(status().isBadRequest());
        mvc.perform(post("/api/v1/translations").with(translator).contentType(MediaType.APPLICATION_JSON)
            .content(DRAFT.replace("\"country\":\"AZ\"", "\"country\":\"FR\""))).andExpect(status().isBadRequest());
        mvc.perform(post("/api/v1/translations").with(translator).contentType(MediaType.APPLICATION_JSON)
                .content(DRAFT.replace("\"country\":\"AZ\"", "\"country\":\"DE\"").replace("\"targetLang\":\"az\"", "\"targetLang\":\"de\"")))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.countryRule", containsString("Germany")))
            .andExpect(jsonPath("$.terminologyWarnings", hasSize(0)));
        mvc.perform(post("/api/v1/translations").with(make("patient")).contentType(MediaType.APPLICATION_JSON).content(DRAFT))
            .andExpect(status().isNotFound());
    }
}
