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

    static final Map<String, String[]> MODULES = Map.ofEntries(
        Map.entry("dialysis", new String[] {"/api/v1/patients/*/dialysis-sessions", "/api/v1/patients/*/dialysis-sessions/**"}),
        Map.entry("family-accounts", new String[] {"/api/v1/family", "/api/v1/family/**", "/api/v1/plans", "/api/v1/subscription",
            "/api/v1/subscription/**", "/api/v1/admin/plans", "/api/v1/admin/plans/**"}),
        Map.entry("clinical-alerts", new String[] {"/api/v1/patients/*/alert-rules", "/api/v1/patients/*/alert-rules/**",
            "/api/v1/patients/*/alerts", "/api/v1/patients/*/alerts/**", "/api/v1/patients/*/medication-check"}),
        Map.entry("doctor-fin-lookup", new String[] {"/api/v1/clinician/**", "/api/v1/patients/*/clinical-notes",
            "/api/v1/patients/*/clinical-notes/**"}),
        Map.entry("notifications", new String[] {"/api/v1/notifications", "/api/v1/notifications/**",
            "/api/v1/patients/*/medication-schedules", "/api/v1/patients/*/medication-doses", "/api/v1/patients/*/medication-doses/**",
            "/api/v1/patients/*/adherence"}),
        Map.entry("cpip", new String[] {"/api/v1/patients/*/family-history", "/api/v1/patients/*/genetic-results", "/api/v1/patients/*/lab-results"}),
        Map.entry("directory", new String[] {"/api/v1/specialists", "/api/v1/specialists/**", "/api/v1/admin/specialists/**",
            "/api/v1/bookings", "/api/v1/bookings/**"}),
        Map.entry("research", new String[] {"/api/v1/research/**", "/api/v1/admin/research/**"}),
        // #12 — the crisis check (/api/v1/safety/crisis-check) is deliberately NOT gated
        Map.entry("psychology", new String[] {"/api/v1/psychologist/**", "/api/v1/patients/*/psych-sessions", "/api/v1/psych-sessions/**",
            "/api/v1/patients/*/psych-notes", "/api/v1/patients/*/homework", "/api/v1/homework/**", "/api/v1/psychology/**",
            "/api/v1/patients/*/screenings"}),
        Map.entry("chronic", new String[] {"/api/v1/chronic/**", "/api/v1/patients/*/chronic-programs",
            "/api/v1/patients/*/risk-scores/**"}),
        Map.entry("prescriptions", new String[] {"/api/v1/patients/*/prescriptions", "/api/v1/prescriptions/**"}),
        Map.entry("fhir", new String[] {"/api/v1/integrations", "/api/v1/integrations/**", "/api/v1/patients/*/fhir-bundle"}),
        Map.entry("pharmacy", new String[] {"/api/v1/pharmacies", "/api/v1/pharmacies/**", "/api/v1/admin/pharmacies/**",
            "/api/v1/supply-requests", "/api/v1/supply-requests/**", "/api/v1/pharmacy/**", "/api/v1/prescriptions/*/qr",
            "/api/v1/prescriptions/*/dispenses"}),
        Map.entry("imaging", new String[] {"/api/v1/patients/*/imaging", "/api/v1/imaging/**"}),
        // Day 7 — the crisis check stays ungated; the assistant itself is gated
        Map.entry("ai-assistant", new String[] {"/api/v1/ai/**"}),
        Map.entry("risk-registry", new String[] {"/api/v1/risk-models", "/api/v1/risk-models/**", "/api/v1/admin/risk-models/**",
            "/api/v1/patients/*/risk-assessments", "/api/v1/evidence", "/api/v1/admin/evidence"}),
        Map.entry("translation", new String[] {"/api/v1/translations", "/api/v1/translations/**"}));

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
