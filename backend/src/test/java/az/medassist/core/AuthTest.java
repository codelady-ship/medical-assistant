package az.medassist.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.is;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.medassist.core.auth.JwtConfig;
import az.medassist.core.notify.SandboxGateway;
import com.jayway.jsonpath.JsonPath;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.test.web.servlet.MockMvc;

/** Issue #2 — OTP login → short-lived JWT; FIN is never accepted; sandbox SMS only. Synthetic accounts. */
@IntegrationTest
class AuthTest {

    static final String PATIENT_A001 = "00000000-0000-4000-8000-00000000a001";

    @Autowired MockMvc mvc;
    @Autowired JdbcClient jdbc;
    @Autowired SandboxGateway sms;
    @Autowired JwtEncoder encoder;

    final List<String> outbox = new CopyOnWriteArrayList<>();

    @BeforeEach void capture() { outbox.clear(); sms.setBehaviour((channel, body) -> outbox.add(body)); }
    @AfterEach void reset() { sms.setBehaviour((c, b) -> { }); }

    String start(String phone) throws Exception {
        String body = mvc.perform(post("/api/v1/auth/otp/start").contentType(MediaType.APPLICATION_JSON).content("{\"phone\":\"" + phone + "\"}"))
            .andExpect(status().isAccepted()).andExpect(jsonPath("$.expiresIn", is(300))).andReturn().getResponse().getContentAsString();
        assertThat(body).doesNotContainPattern("\\b\\d{6}\\b");   // the code is never in the API response
        return JsonPath.read(body, "$.challengeId");
    }

    String lastCode() {
        Matcher m = Pattern.compile("(\\d{6})").matcher(outbox.get(outbox.size() - 1));
        assertThat(m.find()).isTrue();
        return m.group(1);
    }

    org.springframework.test.web.servlet.ResultActions verify(String challenge, String code) throws Exception {
        return mvc.perform(post("/api/v1/auth/otp/verify").contentType(MediaType.APPLICATION_JSON)
            .content("{\"challengeId\":\"" + challenge + "\",\"code\":\"" + code + "\"}"));
    }


    @Test
    void codeLoginGivesABearerTokenThatWorksAndCarriesTheRole() throws Exception {
        String ch = start("+994 000 000 001");
        assertThat(outbox).hasSize(1);
        assertThat(outbox.get(0).length()).isLessThanOrEqualTo(160);
        String token = JsonPath.read(verify(ch, lastCode()).andExpect(status().isOk())
            .andExpect(jsonPath("$.tokenType", is("Bearer"))).andExpect(jsonPath("$.expiresIn", is(900)))
            .andReturn().getResponse().getContentAsString(), "$.accessToken");
        mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + token)).andExpect(status().isOk())
            .andExpect(jsonPath("$.id", is(PATIENT_A001))).andExpect(jsonPath("$.roles[0]", is("patient")))
            .andExpect(jsonPath("$.phoneMasked", is("+994 ••• •• 001")));
        // role from the token is enforced: a patient is not an admin
        mvc.perform(post("/api/v1/admin/users/" + PATIENT_A001 + "/identity").header("Authorization", "Bearer " + token)
            .contentType(MediaType.APPLICATION_JSON).content("{\"phone\":\"+994000000999\"}")).andExpect(status().isForbidden());
        // single use
        verify(ch, lastCode()).andExpect(status().isUnauthorized());
        assertThat(jdbc.sql("select count(*) from audit_event where actor_id = ?::uuid and action = 'login'").param(PATIENT_A001)
            .query(Integer.class).single()).isPositive();
    }

    @Test
    void unknownNumberLooksTheSameButNoSmsAndNoLogin() throws Exception {
        String ch = start("+994000000450");
        assertThat(outbox).isEmpty();
        verify(ch, "123456").andExpect(status().isUnauthorized());
        verify(UUID.randomUUID().toString(), "123456").andExpect(status().isUnauthorized());
    }

    @Test
    void wrongCodesLockTheChallengeAndExpiredCodesFail() throws Exception {
        String ch = start("+994000000002");
        String good = lastCode(), bad = good.equals("000000") ? "111111" : "000000";
        for (int i = 0; i < 5; i++) verify(ch, bad).andExpect(status().isUnauthorized());
        verify(ch, good).andExpect(status().isTooManyRequests());   // locked even for the right code

        String ch2 = start("+994000000003");
        jdbc.sql("update otp_challenge set expires_at = now() - interval '1 second' where id = ?::uuid").param(ch2).update();
        verify(ch2, lastCode()).andExpect(status().isUnauthorized());
    }

    @Test
    void startsAreRateLimitedPerNumberAndOnlySandboxNumbersAccepted() throws Exception {
        String phone = "+994000000460";   // demo mode is off: the demo limit (default 30) must not apply
        for (int i = 0; i < 3; i++) start(phone);
        mvc.perform(post("/api/v1/auth/otp/start").contentType(MediaType.APPLICATION_JSON).content("{\"phone\":\"" + phone + "\"}"))
            .andExpect(status().isTooManyRequests());
        for (String bad : List.of("+994501234567", "5ABC123", "", "+9940000000011")) {
            mvc.perform(post("/api/v1/auth/otp/start").contentType(MediaType.APPLICATION_JSON).content("{\"phone\":\"" + bad + "\"}"))
                .andExpect(status().isBadRequest());
        }
        mvc.perform(post("/api/v1/auth/otp/start").contentType(MediaType.APPLICATION_JSON).content("{\"fin\":\"5ABC123\"}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void forgedExpiredOrMissingTokensAreRejected() throws Exception {
        mvc.perform(get("/api/v1/me")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/me").header("Authorization", "Bearer not.a.jwt")).andExpect(status().isUnauthorized());
        Instant now = Instant.now();
        String expired = token(JwtConfig.ISSUER, now.minusSeconds(3600), now.minusSeconds(60));
        String wrongIssuer = token("someone-else", now, now.plusSeconds(600));
        String valid = token(JwtConfig.ISSUER, now, now.plusSeconds(600));
        mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + expired)).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + wrongIssuer)).andExpect(status().isUnauthorized());
        String tampered = valid.substring(0, valid.length() - 2) + (valid.endsWith("AA") ? "BB" : "AA");
        mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + tampered)).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + valid)).andExpect(status().isOk());
    }

    @Test
    void adminEnrolsAVerifiedNumberOncePerAccount() throws Exception {
        UUID u = UUID.randomUUID(), other = UUID.randomUUID(), admin = UUID.randomUUID();
        for (UUID id : List.of(u, other)) jdbc.sql("insert into app_user (id, role, display_name) values (?, 'doctor', 'Demo')").param(id).update();
        jdbc.sql("insert into app_user (id, role, display_name) values (?, 'admin', 'Demo Admin')").param(admin).update();
        String phone = "+994000000470";
        mvc.perform(post("/api/v1/admin/users/" + u + "/identity").with(user(admin.toString()).roles("ADMIN"))
                .contentType(MediaType.APPLICATION_JSON).content("{\"phone\":\"" + phone + "\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.phoneMasked", is("+994 ••• •• " + phone.substring(10))));
        mvc.perform(post("/api/v1/admin/users/" + other + "/identity").with(user(admin.toString()).roles("ADMIN"))
            .contentType(MediaType.APPLICATION_JSON).content("{\"phone\":\"" + phone + "\"}")).andExpect(status().isConflict());
        String ch = start(phone);
        verify(ch, lastCode()).andExpect(status().isOk());
        // the phone is never stored in plain text
        assertThat(jdbc.sql("select count(*) from auth_identity where encode(phone_hmac, 'escape') like ?").param("%" + phone.substring(1) + "%")
            .query(Integer.class).single()).isZero();
    }

    String token(String issuer, Instant iat, Instant exp) {
        JwtClaimsSet c = JwtClaimsSet.builder().issuer(issuer).subject(PATIENT_A001).issuedAt(iat).expiresAt(exp).claim("role", "patient").build();
        return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), c)).getTokenValue();
    }
}
