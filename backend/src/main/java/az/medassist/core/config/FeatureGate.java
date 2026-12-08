package az.medassist.core.config;

import az.medassist.core.web.NotFoundException;
import org.springframework.stereotype.Component;

/** Turns a module's endpoints into 404 while its feature flag is off (B013). */
@Component
public class FeatureGate {

    private final FeatureFlags flags;

    public FeatureGate(FeatureFlags flags) { this.flags = flags; }

    public void require(String flag) {
        if (!flags.isEnabled(flag)) throw new NotFoundException();
    }
}
