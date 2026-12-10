package az.medassist.core.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;

/**
 * Deny-by-default baseline. Only the public meta endpoints and the liveness probe are open.
 * #2: callers authenticate with the short-lived Bearer JWT from /api/v1/auth/otp/verify (never FIN).
 */
@Configuration
public class SecurityConfig {

    @Bean
    SecurityFilterChain apiSecurity(HttpSecurity http,
            org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter jwtConverter,
            @org.springframework.beans.factory.annotation.Value("${medassist.cors.allowed-origins:}") String allowedOrigins) throws Exception {
        http
            .cors(c -> c.configurationSource(cors(allowedOrigins)))
            .csrf(csrf -> csrf.disable()) // stateless JSON API; no cookie session yet
            .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .httpBasic(b -> b.disable())
            .formLogin(f -> f.disable())
            .headers(h -> h
                .contentSecurityPolicy(csp -> csp.policyDirectives("default-src 'none'; frame-ancestors 'none'"))
                .frameOptions(f -> f.deny()))
            .oauth2ResourceServer(o -> o.jwt(j -> j.jwtAuthenticationConverter(jwtConverter))
                .authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
            .exceptionHandling(e -> e.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/v1/meta/**", "/actuator/health", "/actuator/health/**").permitAll()
                .requestMatchers(org.springframework.http.HttpMethod.POST, "/api/v1/auth/otp/start", "/api/v1/auth/otp/verify").permitAll()
                .requestMatchers("/api/v1/admin/**").hasRole("ADMIN")
                .anyRequest().authenticated());
        return http.build();
    }

    /** Only the configured front-end origins; Bearer tokens only (no cookies), so credentials stay off. */
    static org.springframework.web.cors.CorsConfigurationSource cors(String allowedOrigins) {
        var cfg = new org.springframework.web.cors.CorsConfiguration();
        java.util.Arrays.stream(allowedOrigins.split(",")).map(String::strip).filter(o -> o.startsWith("https://") || o.startsWith("http://localhost"))
            .forEach(cfg::addAllowedOrigin);
        cfg.setAllowedMethods(java.util.List.of("GET", "POST", "PUT", "PATCH", "DELETE"));
        cfg.setAllowedHeaders(java.util.List.of("Authorization", "Content-Type"));
        cfg.setAllowCredentials(false);
        cfg.setMaxAge(600L);
        var src = new org.springframework.web.cors.UrlBasedCorsConfigurationSource();
        src.registerCorsConfiguration("/api/**", cfg);
        return src;
    }
}
