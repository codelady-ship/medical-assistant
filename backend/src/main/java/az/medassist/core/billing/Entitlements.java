package az.medassist.core.billing;

import java.util.Map;

/**
 * Allowed entitlement keys. Anything else is rejected, so no plan can ever be configured to
 * carry record or clinical access (B127); the database has the same rule as a check constraint.
 */
final class Entitlements {

    static final Map<String, Class<?>> KEYS = Map.of(
        "maxFamilyMembers", Integer.class,
        "profiles", Integer.class,
        "staffSeats", Integer.class,
        "sharedCalendar", Boolean.class,
        "practiceTools", Boolean.class);

    private Entitlements() {}

    static void validate(Map<String, Object> e) {
        if (e == null || e.isEmpty()) throw new IllegalArgumentException("entitlements are required");
        e.forEach((k, v) -> {
            Class<?> type = KEYS.get(k);
            if (type == null) throw new IllegalArgumentException("Unknown entitlement: " + k);
            if (!type.isInstance(v)) throw new IllegalArgumentException("Invalid value for entitlement: " + k);
            if (v instanceof Integer n && (n < 0 || n > 50)) throw new IllegalArgumentException("Out of range: " + k);
        });
    }
}
