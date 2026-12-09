package az.medassist.core.fhir;

import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * #13 B213/B214/A215: government systems are reachable only through SANDBOX adapters. No integration has
 * a technical or legal agreement yet, so none may run live: configuring any other mode stops the
 * application from starting (like the synthetic-data guard, ADR-0003/ADR-0005).
 */
@Component
public class IntegrationRegistry {

    public record Adapter(String key, String name, String mode, boolean live, String agreement, List<String> supports) {}

    public static final String SANDBOX = "sandbox";

    static final List<Adapter> ADAPTERS = List.of(
        new Adapter("mygov", "myGov (e-hökumət)", SANDBOX, false, "none — sandbox only", List.of("Observation")),
        new Adapter("tebib", "TƏBİB", SANDBOX, false, "none — sandbox only", List.of("Observation")),
        new Adapter("tras", "TRƏS (Medical Digital Twin)", SANDBOX, false, "none — sandbox only", List.of("Observation")),
        new Adapter("e-resept", "e-Resept", SANDBOX, false, "none — sandbox only", List.of()));

    public IntegrationRegistry(@Value("${medassist.integrations.mode:sandbox}") String mode) {
        if (!SANDBOX.equals(mode)) {
            throw new IllegalStateException("medassist.integrations.mode must be 'sandbox' until an official agreement exists (got '" + mode + "')");
        }
    }

    public List<Adapter> list() { return ADAPTERS; }

    public Adapter require(String key, String resourceType) {
        Adapter a = ADAPTERS.stream().filter(x -> x.key().equals(key)).findFirst()
            .orElseThrow(() -> new IllegalArgumentException("Unknown adapter"));
        if (!a.supports().contains(resourceType)) throw new IllegalArgumentException(a.name() + " sandbox does not accept " + resourceType);
        return a;
    }
}
