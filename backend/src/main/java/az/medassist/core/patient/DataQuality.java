package az.medassist.core.patient;

import java.math.BigDecimal;
import java.util.Map;
import java.util.Optional;

/**
 * Data-entry plausibility checks (A070, B059). These are typo/unit guards, NOT clinical
 * thresholds: a value outside the range is stored but flagged for manual review, never rejected
 * as "abnormal" and never used to raise a clinical alert (ADR-0004).
 */
final class DataQuality {

    record Rule(String unit, double min, double max) {}

    static final Map<String, Rule> RULES = Map.of(
        "body-weight", new Rule("kg", 2, 400),
        "systolic-bp", new Rule("mmHg", 40, 300),
        "diastolic-bp", new Rule("mmHg", 20, 200),
        "heart-rate", new Rule("/min", 20, 250),
        "body-temperature", new Rule("Cel", 30, 45),
        "blood-glucose", new Rule("mmol/L", 0.5, 50),
        "pain-score", new Rule("/10", 0, 10));

    private DataQuality() {}

    static Optional<String> problem(String code, BigDecimal value, String unit) {
        Rule rule = RULES.get(code);
        if (rule == null || value == null) return Optional.empty();
        if (unit == null || !rule.unit().equals(unit)) {
            return Optional.of("unit '" + unit + "' differs from expected '" + rule.unit() + "'");
        }
        double v = value.doubleValue();
        if (v < rule.min() || v > rule.max()) {
            return Optional.of("value outside data-entry plausibility range " + rule.min() + "–" + rule.max() + " " + rule.unit());
        }
        return Optional.empty();
    }
}
