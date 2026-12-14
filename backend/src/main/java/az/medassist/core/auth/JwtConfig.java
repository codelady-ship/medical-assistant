package az.medassist.core.auth;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import java.nio.charset.StandardCharsets;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtIssuerValidator;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import java.util.List;

/**
 * #2 short-lived access tokens (HS256). sub = app_user id, "role" = the single role, so
 * {@code CurrentUser.from} reads a JWT exactly as it read the interim principal.
 * The default secret is for SYNTHETIC data only; set MEDASSIST_JWT_SECRET elsewhere.
 */
@Configuration
public class JwtConfig {

    public static final String ISSUER = "medassist-core";

    /** Known roles (app_user.role check, V15). Any other role claim yields no authority. */
    static final java.util.Set<String> ROLES = java.util.Set.of("patient", "caregiver", "doctor", "psychologist", "pharmacist",
        "lab", "researcher", "admin", "auditor", "centre_staff");

    private final SecretKey key;

    public JwtConfig(@Value("${medassist.auth.jwt-secret}") String secret) {
        if (secret == null || secret.length() < 32) throw new IllegalStateException("medassist.auth.jwt-secret must be at least 32 characters");
        this.key = new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
    }

    @Bean
    JwtEncoder jwtEncoder() { return new NimbusJwtEncoder(new ImmutableSecret<>(key)); }

    @Bean
    JwtDecoder jwtDecoder() {
        NimbusJwtDecoder d = NimbusJwtDecoder.withSecretKey(key).macAlgorithm(MacAlgorithm.HS256).build();
        d.setJwtValidator(new DelegatingOAuth2TokenValidator<>(new JwtTimestampValidator(), new JwtIssuerValidator(ISSUER)));
        return d;
    }

    @Bean
    JwtAuthenticationConverter jwtAuthenticationConverter() {
        JwtAuthenticationConverter c = new JwtAuthenticationConverter();
        c.setJwtGrantedAuthoritiesConverter(jwt -> {
            String role = jwt.getClaimAsString("role");
            return role == null || !ROLES.contains(role) ? List.of() : List.of(new SimpleGrantedAuthority("ROLE_" + role.toUpperCase()));
        });
        return c;
    }
}
