package az.medassist.core.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * ADR-0003: this build may only run on synthetic data. Starting with any other
 * data mode fails fast until legal, ethics and security approval exist.
 */
@Component
public class DataModeGuard {
    public static final String SYNTHETIC = "synthetic";

    public DataModeGuard(@Value("${medassist.data-mode}") String dataMode) {
        if (!SYNTHETIC.equals(dataMode)) {
            throw new IllegalStateException(
                "medassist.data-mode must be 'synthetic' in this MVP (got '" + dataMode + "')");
        }
    }
}
