package az.medassist.core.clinician;

import java.nio.charset.StandardCharsets;
import java.util.Locale;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * FIN is an identifier, never authentication. It is stored only as a keyed HMAC for lookup plus a
 * masked form for display; the plain FIN is never stored or logged (ADR-0003, threat I-2).
 * The key comes from configuration (MEDASSIST_FIN_HMAC_KEY); the default is for synthetic data only.
 */
@Component
public class FinHasher {

    private final byte[] key;

    public FinHasher(@Value("${medassist.fin.hmac-key}") String key) {
        if (key == null || key.length() < 32) throw new IllegalStateException("medassist.fin.hmac-key must be at least 32 characters");
        this.key = key.getBytes(StandardCharsets.UTF_8);
    }

    public static String normalize(String fin) {
        String f = fin == null ? "" : fin.strip().toUpperCase(Locale.ROOT);
        if (!f.matches("[0-9A-Z]{7}")) throw new IllegalArgumentException("FIN must be 7 letters or digits");
        return f;
    }

    public byte[] hmac(String fin) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return mac.doFinal(normalize(fin).getBytes(StandardCharsets.US_ASCII));
        } catch (java.security.GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    /** "5ABC123" → "5•••••3" */
    public static String mask(String fin) {
        String f = normalize(fin);
        return f.charAt(0) + "•••••" + f.charAt(6);
    }
}
