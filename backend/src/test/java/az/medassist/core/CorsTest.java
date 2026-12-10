package az.medassist.core;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/** Day 8 — only the configured front-end origin may call the API from a browser; no credentials. */
@IntegrationTest
@TestPropertySource(properties = "medassist.cors.allowed-origins=https://demo.example, http://evil.example")
class CorsTest {

    @Autowired MockMvc mvc;

    @Test
    void allowedOriginGetsCorsHeadersOthersAreRefused() throws Exception {
        mvc.perform(options("/api/v1/auth/otp/start").header("Origin", "https://demo.example")
                .header("Access-Control-Request-Method", "POST").header("Access-Control-Request-Headers", "content-type"))
            .andExpect(status().isOk())
            .andExpect(header().string("Access-Control-Allow-Origin", "https://demo.example"))
            .andExpect(header().doesNotExist("Access-Control-Allow-Credentials"));
        // plain-http origins other than localhost are ignored even if configured
        mvc.perform(options("/api/v1/auth/otp/start").header("Origin", "http://evil.example").header("Access-Control-Request-Method", "POST"))
            .andExpect(status().isForbidden());
        mvc.perform(options("/api/v1/me").header("Origin", "https://other.example").header("Access-Control-Request-Method", "GET"))
            .andExpect(status().isForbidden());
    }
}
