package az.medassist.core.ai;

import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Component;

/**
 * B218 explicit demo mode: deterministic, offline, no model. Used whenever no approved provider is
 * configured, so the demo never sends anything to an external AI service (B238). It gives general
 * app guidance only — never a diagnosis, a dose or a risk number.
 */
@Component
public class DemoAiProvider implements AiProvider {

    public static final String NAME = "demo";

    @Override public String name() { return NAME; }

    @Override public String modelVersion() { return "demo-rules-1"; }

    @Override
    public String reply(String message, String lang, List<String> contextFacts) {
        String t = message.toLowerCase(Locale.ROOT);
        boolean az = "az".equals(lang);
        if (t.contains("dializ") || t.contains("dialysis")) {
            return az
                ? "Dializ seansını \"Dializ\" bölməsində əl ilə qeyd edə bilərsiniz. Hədləri yalnız həkiminiz təyin edir. " + facts(contextFacts, true)
                : "You can record a dialysis session manually under \"Dialysis\". Only your care team sets thresholds. " + facts(contextFacts, false);
        }
        return az
            ? "Sualınızı həkiminizə və ya tibb bacınıza da yönləndirə bilərəm. Tətbiqdə qeydlərinizi, dializ seanslarınızı və dərman xatırlatmalarınızı izləyə bilərsiniz."
            : "I can also pass your question to your doctor or nurse. In the app you can follow your records, dialysis sessions and medication reminders.";
    }

    private static String facts(List<String> facts, boolean az) {
        if (facts.isEmpty()) return "";
        return (az ? "Qeydlərinizdən: " : "From your records: ") + String.join("; ", facts) + ".";
    }
}
