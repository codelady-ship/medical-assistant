package az.medassist.core.cpip;

import java.util.Map;
import java.util.Set;

/**
 * Accepted units per lab code (B183). Data-entry validation only: an unknown code is accepted with any
 * unit but flagged for review; a known code with a wrong unit is rejected. No clinical judgement here.
 */
public final class LabUnits {
    private LabUnits() {}

    static final Map<String, Set<String>> UNITS = Map.ofEntries(
        Map.entry("creatinine", Set.of("µmol/L", "umol/L", "mg/dL")),
        Map.entry("urea", Set.of("mmol/L", "mg/dL")),
        Map.entry("potassium", Set.of("mmol/L")),
        Map.entry("sodium", Set.of("mmol/L")),
        Map.entry("hemoglobin", Set.of("g/L", "g/dL")),
        Map.entry("phosphate", Set.of("mmol/L", "mg/dL")),
        Map.entry("calcium", Set.of("mmol/L", "mg/dL")),
        Map.entry("albumin", Set.of("g/L", "g/dL")),
        Map.entry("pth", Set.of("pg/mL", "pmol/L")),
        Map.entry("glucose", Set.of("mmol/L", "mg/dL")),
        Map.entry("hba1c", Set.of("%", "mmol/mol")),
        Map.entry("ferritin", Set.of("ng/mL", "µg/L", "ug/L")),
        Map.entry("crp", Set.of("mg/L")));

    /** @return true if the code is known (and the unit was checked). */
    static boolean check(String code, String unit) {
        Set<String> ok = UNITS.get(code);
        if (ok == null) return false;
        if (unit == null || !ok.contains(unit)) throw new IllegalArgumentException("Unit not valid for " + code + ": expected one of " + ok);
        return true;
    }
}
