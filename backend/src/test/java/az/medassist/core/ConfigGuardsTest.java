package az.medassist.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import az.medassist.core.config.DataModeGuard;
import az.medassist.core.config.FeatureFlags;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

class ConfigGuardsTest {

    @Test
    void nonSyntheticDataModeIsRejected() {
        assertThatThrownBy(() -> new DataModeGuard("production"))
            .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new DataModeGuard("")).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void syntheticDataModeIsAccepted() {
        new DataModeGuard("synthetic");
    }

    @Test
    void unknownFlagIsOff() {
        var flags = new FeatureFlags(Map.of("dialysis", true));
        assertThat(flags.isEnabled("dialysis")).isTrue();
        assertThat(flags.isEnabled("dialisys")).isFalse();
        assertThat(new FeatureFlags(null).isEnabled("dialysis")).isFalse();
    }

    @Test
    void flagsAreImmutableCopies() {
        var source = new HashMap<String, Boolean>();
        source.put("x", false);
        var flags = new FeatureFlags(source);
        source.put("x", true);
        assertThat(flags.isEnabled("x")).isFalse();
    }
}
