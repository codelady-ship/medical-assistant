package az.medassist.core.config;

import java.util.Map;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Feature flags (B013). Values come from configuration / environment
 * (e.g. MEDASSIST_FEATURES_FLAGS_DIALYSIS=true). An unknown flag is always off,
 * so a typo can never switch on an unreviewed module.
 */
@ConfigurationProperties(prefix = "medassist.features")
public record FeatureFlags(Map<String, Boolean> flags) {

    public FeatureFlags {
        flags = flags == null ? Map.of() : Map.copyOf(flags);
    }

    public boolean isEnabled(String name) {
        return Boolean.TRUE.equals(flags.get(name));
    }
}
