package az.medassist.core.auth;

import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.notify.SandboxGateway;
import az.medassist.core.web.ConflictException;
import az.medassist.core.web.NotFoundException;
import az.medassist.core.web.TooManyRequestsException;
import az.medassist.core.web.UnauthorizedException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * #2 verified login: phone one-time code (SANDBOX SMS — nothing leaves the server) → short-lived JWT.
 * FIN is never an input (ADR-0002). The start response is identical whether or not an account exists.
 * Codes: 6 digits, stored only as HMAC, single use, expire, max attempts; starts are rate-limited per phone.
 */
@Service
public class AuthService {

    public record Challenge(UUID challengeId, int expiresIn, boolean demoCode) {}
    public record Token(String accessToken, String tokenType, long expiresIn) {}
    public record Me(UUID id, java.util.List<String> roles, String displayName, String phoneMasked) {}

    /** Sandbox numbers only (contract: +994000000xxx); a real number can never receive a code from this build. */
    static final String SANDBOX_PHONE = "\\+994000000\\d{3}";

    /** Upper bound for the demo-mode start limit, whatever the configuration says. */
    static final int MAX_DEMO_STARTS = 60;

    private final JdbcClient jdbc;
    private final SandboxGateway sms;
    private final JwtEncoder encoder;
    private final AuditLog audit;
    private final byte[] key;
    private final Duration codeTtl, tokenTtl;
    private final int maxAttempts, startsPer15Min;
    private final SecureRandom random = new SecureRandom();
    /** Synthetic demo only: a published fixed code so reviewers can log in without SMS. Empty = random codes. */
    private final String demoCode;

    public AuthService(JdbcClient jdbc, SandboxGateway sms, JwtEncoder encoder, AuditLog audit,
                       @Value("${medassist.auth.otp-key}") String otpKey,
                       @Value("${medassist.auth.code-ttl-seconds:300}") int codeTtl,
                       @Value("${medassist.auth.token-ttl-seconds:900}") int tokenTtl,
                       @Value("${medassist.auth.max-attempts:5}") int maxAttempts,
                       @Value("${medassist.auth.starts-per-15-min:3}") int startsPer15Min,
                       @Value("${medassist.auth.demo-starts-per-15-min:30}") int demoStartsPer15Min,
                       @Value("${medassist.auth.demo-code:}") String demoCode) {
        if (!demoCode.isEmpty() && !demoCode.matches("\\d{6}")) throw new IllegalStateException("medassist.auth.demo-code must be 6 digits");
        this.demoCode = demoCode;
        if (otpKey == null || otpKey.length() < 32) throw new IllegalStateException("medassist.auth.otp-key must be at least 32 characters");
        this.jdbc = jdbc;
        this.sms = sms;
        this.encoder = encoder;
        this.audit = audit;
        this.key = otpKey.getBytes(StandardCharsets.UTF_8);
        this.codeTtl = Duration.ofSeconds(codeTtl);
        this.tokenTtl = Duration.ofSeconds(tokenTtl);
        this.maxAttempts = maxAttempts;
        // Demo mode only: reviewers share one published number, so the normal limit would let them lock each other out.
        this.startsPer15Min = demoCode.isEmpty() ? startsPer15Min : Math.max(startsPer15Min, Math.min(demoStartsPer15Min, MAX_DEMO_STARTS));
    }

    public static String normalizePhone(String phone) {
        String p = phone == null ? "" : phone.replaceAll("[\\s()-]", "");
        if (!p.matches(SANDBOX_PHONE)) throw new IllegalArgumentException("Sandbox accepts +994000000xxx numbers only");
        return p;
    }

    byte[] hmac(String... parts) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return mac.doFinal(String.join("|", parts).getBytes(StandardCharsets.UTF_8));
        } catch (java.security.GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    @Transactional
    public Challenge start(String phone) {
        String p = normalizePhone(phone);
        byte[] ph = hmac("phone", p);
        int recent = jdbc.sql("select count(*) from otp_challenge where phone_hmac = ? and created_at > now() - interval '15 minutes'")
            .param(ph).query(Integer.class).single();
        if (recent >= startsPer15Min) throw new TooManyRequestsException("Too many codes requested; try again later");
        UUID userId = jdbc.sql("select user_id from auth_identity where phone_hmac = ?").param(ph).query(UUID.class).optional().orElse(null);
        UUID id = UUID.randomUUID();
        String code = demoCode.isEmpty() ? String.format("%06d", random.nextInt(1_000_000)) : demoCode;
        jdbc.sql("insert into otp_challenge (id, phone_hmac, user_id, code_hmac, expires_at) values (?,?,?,?,?)")
            .params(id, ph, userId, hmac("code", id.toString(), code), OffsetDateTime.now().plus(codeTtl)).update();
        // Only an enrolled number gets a message; the API answer is the same either way.
        if (userId != null) sms.send("sms", "MedAssist giris kodu: " + code + ". Kodu hec kime demeyin. / Login code: " + code);
        return new Challenge(id, (int) codeTtl.toSeconds(), !demoCode.isEmpty());
    }

    /** Counts the attempt in its own transaction, so a failed guess is never rolled back. */
    @Transactional(propagation = Propagation.REQUIRES_NEW, noRollbackFor = {UnauthorizedException.class, TooManyRequestsException.class})
    public Token verify(UUID challengeId, String code) {
        var row = jdbc.sql("""
                select user_id, code_hmac, expires_at, attempts, consumed_at from otp_challenge where id = ? for update""")
            .param(challengeId).query((rs, i) -> new Object[] {rs.getObject(1, UUID.class), rs.getBytes(2),
                rs.getObject(3, OffsetDateTime.class), rs.getInt(4), rs.getObject(5, OffsetDateTime.class)}).optional()
            .orElseThrow(UnauthorizedException::new);
        UUID userId = (UUID) row[0];
        if (row[4] != null || ((OffsetDateTime) row[2]).isBefore(OffsetDateTime.now())) throw new UnauthorizedException();
        if ((int) row[3] >= maxAttempts) throw new TooManyRequestsException("Too many attempts; request a new code");
        jdbc.sql("update otp_challenge set attempts = attempts + 1 where id = ?").param(challengeId).update();
        boolean match = code != null && code.matches("\\d{6}") && MessageDigest.isEqual((byte[]) row[1], hmac("code", challengeId.toString(), code));
        if (!match || userId == null) throw new UnauthorizedException();
        jdbc.sql("update otp_challenge set consumed_at = now() where id = ?").param(challengeId).update();
        String role = jdbc.sql("select role from app_user where id = ?").param(userId).query(String.class).single();
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder().issuer(JwtConfig.ISSUER).subject(userId.toString()).issuedAt(now)
            .expiresAt(now.plus(tokenTtl)).id(UUID.randomUUID().toString()).claim("role", role).claim("amr", java.util.List.of("otp")).build();
        String jwt = encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
        audit.record(new CurrentUser(userId, role), "login", "app_user", userId, null, true, "OTP");
        return new Token(jwt, "Bearer", tokenTtl.toSeconds());
    }

    public Me me(CurrentUser user) {
        return jdbc.sql("""
                select u.id, u.role, u.display_name, i.phone_last3 from app_user u left join auth_identity i on i.user_id = u.id where u.id = ?""")
            .param(user.id()).query((rs, i) -> new Me(rs.getObject(1, UUID.class), java.util.List.of(rs.getString(2)), rs.getString(3),
                rs.getString(4) == null ? null : "+994 ••• •• " + rs.getString(4))).optional().orElseThrow(NotFoundException::new);
    }

    /** Admin enrols a verified (sandbox) phone for an existing account; the admin is recorded as verifier. */
    @Transactional
    public Me enroll(CurrentUser admin, UUID userId, String phone) {
        if (!admin.is("admin")) throw new NotFoundException();
        String p = normalizePhone(phone);
        if (jdbc.sql("select count(*) from app_user where id = ?").param(userId).query(Integer.class).single() == 0) throw new NotFoundException();
        byte[] ph = hmac("phone", p);
        UUID owner = jdbc.sql("select user_id from auth_identity where phone_hmac = ?").param(ph).query(UUID.class).optional().orElse(null);
        if (owner != null && !owner.equals(userId)) throw new ConflictException("Phone is enrolled for another account");
        jdbc.sql("""
                insert into auth_identity (user_id, phone_hmac, phone_last3, verified_by) values (?,?,?,?)
                on conflict (user_id) do update set phone_hmac = excluded.phone_hmac, phone_last3 = excluded.phone_last3, verified_by = excluded.verified_by""")
            .params(userId, ph, p.substring(p.length() - 3), admin.id()).update();
        audit.record(admin, "identity-enroll", "app_user", userId, null, true, "ADMIN");
        return me(new CurrentUser(userId, "none"));
    }

    /** Synthetic demo accounts get sandbox numbers so the demo can log in (synthetic mode only). */
    @Transactional
    public void seedDemo(UUID userId, String phone) {
        if (jdbc.sql("select count(*) from app_user where id = ?").param(userId).query(Integer.class).single() == 0) return;
        String p = normalizePhone(phone);
        jdbc.sql("insert into auth_identity (user_id, phone_hmac, phone_last3) values (?,?,?) on conflict do nothing")
            .params(userId, hmac("phone", p), p.substring(p.length() - 3)).update();
    }
}
