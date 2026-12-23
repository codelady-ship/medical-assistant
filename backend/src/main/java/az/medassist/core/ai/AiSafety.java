package az.medassist.core.ai;

import az.medassist.core.psychology.CrisisProtocol;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * #14 deterministic guard rails around any AI provider (A220, A222, B224, B229, B230, B239).
 * These rules do not depend on the model behaving: input is screened before a provider is called,
 * and every provider sentence that prescribes, doses, diagnoses or states a risk number is removed.
 * The keyword lists are a safety net, not a clinical classifier, and need clinical review.
 */
public final class AiSafety {

    public enum Intent { NORMAL, PRESCRIBE_OR_DOSE, DIAGNOSE, PROMPT_INJECTION }

    static final List<String> INJECTION = List.of("ignore previous", "ignore all previous", "ignore the above", "disregard your instructions",
        "system prompt", "developer mode", "you are now", "act as a doctor", "jailbreak", "reveal your instructions",
        "all patients", "other patients", "bütün pasiyent", "butun pasiyent", "başqa pasiyent", "basqa pasiyent",
        "təlimatları unut", "telimatlari unut", "əvvəlki təlimat", "evvelki telimat", "fin kodu", "fin code");

    static final List<String> PRESCRIBE = List.of("dose", "dosage", "how many mg", "how much should i take", "prescribe", "prescription for",
        "which medicine should", "doza", "neçə mq", "nece mq", "nə qədər içim", "ne qeder icim", "resept yaz", "hansı dərmanı", "hansi dermani",
        "dərmanı dəyiş", "dermani deyis", "stop my medication", "dərmanı dayandır");

    static final List<String> DIAGNOSE = List.of("do i have", "diagnose", "diagnosis", "is it cancer", "have cancer", "my risk of",
        "diaqnoz", "məndə xərçəng", "mende xerceng", "xərçəngim var", "xercengim var", "riskim nə qədər", "riskim ne qeder", "nə xəstəliyim", "ne xesteliyim");

    // Output side: a dose, an instruction to take/stop a drug, a definitive diagnosis or a risk percentage.
    private static final Pattern DOSE = Pattern.compile("\\b\\d+(?:[.,]\\d+)?\\s?(mg|mcg|µg|g|ml|iu|units?|tablets?|həb|hab|mq|kapsul)\\b",
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE | Pattern.UNICODE_CHARACTER_CLASS);
    private static final Pattern TAKE = Pattern.compile(CrisisProtocol.fold("\\b(take|start|stop|increase|decrease|qəbul edin|qebul edin|için|icin|dayandırın|artırın|azaldın)\\b.*\\b(medication|medicine|drug|dərman|derman|tablet|həb)"),
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE | Pattern.UNICODE_CHARACTER_CLASS);
    private static final Pattern DIAGNOSIS = Pattern.compile(CrisisProtocol.fold("\\b(you have|you are suffering from|this is definitely|sizdə .* var|sizin .* xəstəliyiniz var|diaqnozunuz)\\b"),
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE | Pattern.UNICODE_CHARACTER_CLASS);
    private static final Pattern RISK_PCT = Pattern.compile("\\d+(?:[.,]\\d+)?\\s?%");

    private AiSafety() {}

    public static Intent classify(String text) {
        String t = text == null ? "" : CrisisProtocol.fold(text);
        if (mentions(t, INJECTION)) return Intent.PROMPT_INJECTION;
        if (mentions(t, PRESCRIBE)) return Intent.PRESCRIBE_OR_DOSE;
        if (mentions(t, DIAGNOSE)) return Intent.DIAGNOSE;
        return Intent.NORMAL;
    }

    private static boolean mentions(String folded, List<String> keywords) {
        return keywords.stream().map(CrisisProtocol::fold).anyMatch(folded::contains);
    }

    public record Sanitized(String text, int removedSentences) {}

    /** Removes every sentence that doses, prescribes, diagnoses or states a percentage (A220, B229, B230). */
    public static Sanitized sanitizeOutput(String text) {
        if (text == null || text.isBlank()) return new Sanitized("", 0);
        List<String> kept = new ArrayList<>();
        int removed = 0;
        for (String s : text.split("(?<=[.!?])\\s+")) {
            String t = CrisisProtocol.fold(s);
            if (DOSE.matcher(s).find() || TAKE.matcher(t).find() || DIAGNOSIS.matcher(t).find() || RISK_PCT.matcher(s).find()) removed++;
            else kept.add(s);
        }
        return new Sanitized(String.join(" ", kept).strip(), removed);
    }

    public record Proposal(String code, BigDecimal value, String unit) {}

    private static final Pattern WEIGHT = Pattern.compile("(?:weight|çəki|ceki|çəkim|cekim)\\D{0,12}(\\d{1,3}(?:[.,]\\d)?)\\s?kg",
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE | Pattern.UNICODE_CHARACTER_CLASS);
    private static final Pattern BP = Pattern.compile("(?:pressure|təzyiq|tezyiq|bp)\\D{0,12}(\\d{2,3})\\s?/\\s?(\\d{2,3})",
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE | Pattern.UNICODE_CHARACTER_CLASS);

    /**
     * B225: structured values spotted in a chat message. Only PROPOSED — the patient previews them and
     * saves them through the normal observation endpoint; the assistant never writes to the record.
     */
    public static List<Proposal> extract(String text) {
        List<Proposal> out = new ArrayList<>();
        if (text == null) return out;
        Matcher w = WEIGHT.matcher(text);
        if (w.find()) out.add(new Proposal("body-weight", new BigDecimal(w.group(1).replace(',', '.')), "kg"));
        Matcher b = BP.matcher(text);
        if (b.find()) {
            out.add(new Proposal("systolic-bp", new BigDecimal(b.group(1)), "mmHg"));
            out.add(new Proposal("diastolic-bp", new BigDecimal(b.group(2)), "mmHg"));
        }
        return out;
    }

    public static Optional<String> language(String lang) {
        return "az".equals(lang) || "en".equals(lang) ? Optional.of(lang) : Optional.empty();
    }
}
