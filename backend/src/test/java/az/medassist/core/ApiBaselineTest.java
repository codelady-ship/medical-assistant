package az.medassist.core;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

@IntegrationTest
@TestPropertySource(properties = "medassist.features.flags.dialysis=true")

class ApiBaselineTest {

    @Autowired MockMvc mvc;

    @Test
    void healthIsPublic() throws Exception {
        mvc.perform(get("/actuator/health")).andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("UP"));
    }

    @Test
    void metaInfoDeclaresSyntheticMode() throws Exception {
        mvc.perform(get("/api/v1/meta/info")).andExpect(status().isOk())
            .andExpect(jsonPath("$.dataMode").value("synthetic"))
            .andExpect(jsonPath("$.notice", containsString("Not a medical device")))
            .andExpect(header().string("X-Frame-Options", "DENY"));
    }

    @Test
    void featureFlagsComeFromConfiguration() throws Exception {
        mvc.perform(get("/api/v1/meta/features")).andExpect(status().isOk())
            .andExpect(jsonPath("$.dialysis").value(true))
            .andExpect(jsonPath("$.ai-assistant").value(false));
    }

    @Test
    void anyOtherEndpointRequiresAuthentication() throws Exception {
        mvc.perform(get("/api/v1/patients")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/patients")).andExpect(status().isUnauthorized());
        mvc.perform(get("/actuator/env")).andExpect(status().isUnauthorized());
    }

    @Test
    void familyAndSubscriptionEndpointsAreHiddenWhileFlagIsOff() throws Exception {
        var patient = org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors
            .user("00000000-0000-4000-8000-00000000a001").roles("PATIENT");
        var admin = org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors
            .user("00000000-0000-4000-8000-00000000e001").roles("ADMIN");
        mvc.perform(get("/api/v1/family").with(patient)).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/plans").with(patient)).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/subscription").with(patient)).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/admin/plans").with(admin)).andExpect(status().isNotFound());
    }

    @Test
    void finInQueryStringDoesNotBypassAuth() throws Exception {
        // FIN is an identifier, never authentication (ADR-0002).
        mvc.perform(get("/api/v1/patients").param("fin", "SYN00001")).andExpect(status().isUnauthorized());
    }
}
