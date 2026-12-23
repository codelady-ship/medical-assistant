package az.medassist.core;

import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/** Day 8 — synthetic demo login with a published fixed code; still single-use and locked after wrong tries. */
@IntegrationTest
@TestPropertySource(properties = {"medassist.auth.demo-code=246810", "medassist.auth.demo-starts-per-15-min=1000"})
class AuthDemoCodeTest {

    @Autowired MockMvc mvc;

    String start(String phone) throws Exception {
        return JsonPath.read(mvc.perform(post("/api/v1/auth/otp/start").contentType(MediaType.APPLICATION_JSON).content("{\"phone\":\"" + phone + "\"}"))
            .andExpect(status().isAccepted()).andExpect(jsonPath("$.demoCode", is(true))).andReturn().getResponse().getContentAsString(), "$.challengeId");
    }

    String verify(String ch, String code, int expected) throws Exception {
        return mvc.perform(post("/api/v1/auth/otp/verify").contentType(MediaType.APPLICATION_JSON)
                .content("{\"challengeId\":\"" + ch + "\",\"code\":\"" + code + "\"}"))
            .andExpect(status().is(expected)).andReturn().getResponse().getContentAsString();
    }

    @Test
    void demoCodeLogsInDemoAccountsButKeepsTheSafeguards() throws Exception {
        String ch = start("+994000000101");
        String token = JsonPath.read(verify(ch, "246810", 200), "$.accessToken");
        mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + token)).andExpect(jsonPath("$.roles[0]", is("doctor")));
        verify(ch, "246810", 401);                       // single use
        String ch2 = start("+994000000102");
        for (int i = 0; i < 5; i++) verify(ch2, "111111", 401);
        verify(ch2, "246810", 429);                      // lockout still applies
        verify(start("+994000000777"), "246810", 401);   // unknown number: no account, no login
    }

    @Test
    void sharedDemoNumberHasAHigherButCappedStartLimit() throws Exception {
        for (int i = 0; i < 60; i++) start("+994000000555");   // configured 1000, capped at 60
        mvc.perform(post("/api/v1/auth/otp/start").contentType(MediaType.APPLICATION_JSON).content("{\"phone\":\"+994000000555\"}"))
            .andExpect(status().isTooManyRequests());
    }
}
