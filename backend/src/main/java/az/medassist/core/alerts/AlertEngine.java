package az.medassist.core.alerts;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Deterministic evaluation of clinician-approved, patient-specific rules (B142). Pure: no database,
 * no clock, no randomness, so every outcome is reproducible from (rules, values) in tests (B148).
 * It only warns; it never diagnoses, prescribes or changes treatment (A109).
 */
public final class AlertEngine {

    private AlertEngine() {}

    public record Rule(UUID id, int version, String metric, String comparator, BigDecimal threshold,
                       String severity, boolean demo) {}

    public record Finding(String kind, UUID ruleId, Integer ruleVersion, String severity, String reason,
                          BigDecimal observed) {}

    /** Result: findings plus the rules that could not be evaluated because the value was missing. */
    public record Result(List<Finding> findings, List<UUID> skippedMissingData, int evaluated) {}

    /**
     * Symptom codes that route straight to emergency care (B147, A097). This is a routing list, not a
     * threshold: it never waits for a rule and is always critical. Clinical sign-off: docs/CLINICAL-RULES.md.
     */
    public static final Set<String> EMERGENCY_SYMPTOMS =
        Set.of("chest-pain", "breathlessness", "fainting", "confusion", "seizure", "severe-bleeding");

    public static final String EMERGENCY_REASON =
        "Təcili əlamət qeyd olunub — dərhal 103-ə zəng edin / Emergency sign recorded — call 103 now";

    /** The emergency symptom codes named in an emergency alert's reason (written by {@link #evaluate}). */
    static Set<String> symptomsIn(String reason) {
        return EMERGENCY_SYMPTOMS.stream().filter(reason::contains).collect(Collectors.toSet());
    }

    public static Result evaluate(List<Rule> rules, Map<String, BigDecimal> values, List<String> symptoms,
                                  boolean demoRulesEnabled) {
        List<Finding> out = new ArrayList<>();
        List<UUID> skipped = new ArrayList<>();
        int evaluated = 0;
        if (symptoms != null) {
            List<String> hit = symptoms.stream().map(s -> s.strip().toLowerCase()).filter(EMERGENCY_SYMPTOMS::contains)
                .distinct().sorted().toList();
            if (!hit.isEmpty()) {
                out.add(new Finding("emergency-symptom", null, null, "critical",
                    EMERGENCY_REASON + " (" + String.join(", ", hit) + ")", null));
            }
        }
        for (Rule r : rules) {
            if (r.demo() && !demoRulesEnabled) continue;   // B146
            BigDecimal v = values.get(r.metric());
            if (v == null) { skipped.add(r.id()); continue; }  // missing data is reported, never guessed
            evaluated++;
            int cmp = v.compareTo(r.threshold());
            boolean hit = ">=".equals(r.comparator()) ? cmp >= 0 : cmp <= 0;
            if (hit) {
                out.add(new Finding("threshold", r.id(), r.version(), r.severity(),
                    "%s = %s (%s %s; qayda v%d%s)".formatted(r.metric(), v.stripTrailingZeros().toPlainString(),
                        r.comparator(), r.threshold().stripTrailingZeros().toPlainString(), r.version(),
                        r.demo() ? ", DEMO" : ""),
                    v));
            }
        }
        return new Result(out, skipped, evaluated);
    }
}
