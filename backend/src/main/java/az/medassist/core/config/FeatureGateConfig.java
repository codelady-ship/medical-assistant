package az.medassist.core.config;

import az.medassist.core.web.NotFoundException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.Map;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Hides a module's endpoints (404) while its flag is off, before the request body is even read,
 * so a disabled module cannot be probed through validation errors.
 */
@Configuration
public class FeatureGateConfig implements WebMvcConfigurer {

    static final Map<String, String[]> MODULES = Map.of(
        "dialysis", new String[] {"/api/v1/patients/*/dialysis-sessions", "/api/v1/patients/*/dialysis-sessions/**"},
        "family-accounts", new String[] {"/api/v1/family", "/api/v1/family/**", "/api/v1/plans", "/api/v1/subscription",
            "/api/v1/subscription/**", "/api/v1/admin/plans", "/api/v1/admin/plans/**"},
        "clinical-alerts", new String[] {"/api/v1/patients/*/alert-rules", "/api/v1/patients/*/alert-rules/**",
            "/api/v1/patients/*/alerts", "/api/v1/patients/*/alerts/**", "/api/v1/patients/*/medication-check"},
        "doctor-fin-lookup", new String[] {"/api/v1/clinician/**", "/api/v1/patients/*/clinical-notes",
            "/api/v1/patients/*/clinical-notes/**"},
        "notifications", new String[] {"/api/v1/notifications", "/api/v1/notifications/**",
            "/api/v1/patients/*/medication-schedules", "/api/v1/patients/*/medication-doses", "/api/v1/patients/*/medication-doses/**",
            "/api/v1/patients/*/adherence"},
        "cpip", new String[] {"/api/v1/patients/*/family-history", "/api/v1/patients/*/genetic-results", "/api/v1/patients/*/lab-results"},
        "directory", new String[] {"/api/v1/specialists", "/api/v1/specialists/**", "/api/v1/admin/specialists/**",
            "/api/v1/bookings", "/api/v1/bookings/**"},
        "research", new String[] {"/api/v1/research/**", "/api/v1/admin/research/**"});

    private final FeatureGate gate;

    public FeatureGateConfig(FeatureGate gate) { this.gate = gate; }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        MODULES.forEach((flag, paths) -> registry.addInterceptor(new HandlerInterceptor() {
            @Override
            public boolean preHandle(HttpServletRequest req, HttpServletResponse res, Object handler) {
                gate.require(flag);
                return true;
            }
        }).addPathPatterns(paths));
    }
}
