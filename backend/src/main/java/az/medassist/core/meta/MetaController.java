package az.medassist.core.meta;

import az.medassist.core.config.FeatureFlags;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Public, non-sensitive service metadata. Never returns user or patient data. */
@RestController
@RequestMapping("/api/v1/meta")
public class MetaController {

    public record Info(String service, String apiVersion, String dataMode, String notice) {}

    private final FeatureFlags features;
    private final String dataMode;

    public MetaController(FeatureFlags features, @Value("${medassist.data-mode}") String dataMode) {
        this.features = features;
        this.dataMode = dataMode;
    }

    @GetMapping("/info")
    public Info info() {
        return new Info("medassist-core", "v1", dataMode,
            "Demo with synthetic data. Not a medical device; no diagnosis or prescribing.");
    }

    @GetMapping("/features")
    public Map<String, Boolean> features() {
        return new TreeMap<>(features.flags());
    }
}
