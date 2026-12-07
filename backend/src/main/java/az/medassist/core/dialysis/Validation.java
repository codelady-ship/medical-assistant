package az.medassist.core.dialysis;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;

/**
 * Server-side cross-field validation (B132). Single-field ranges are on the request record and in
 * the database. These are data-entry checks, not clinical thresholds (alerts come from #8).
 */
final class Validation {

    static final ZoneId BAKU = ZoneId.of("Asia/Baku");

    private Validation() {}

    static void check(DialysisService.Entry e) {
        LocalDate today = LocalDate.now(BAKU);
        if (e.date() == null) throw new IllegalArgumentException("date is required");
        if (e.date().isAfter(today)) throw new IllegalArgumentException("Session date cannot be in the future");
        if (e.date().isBefore(today.minusYears(5))) throw new IllegalArgumentException("Session date is too old");
        if (e.startedAt() != null) {
            if (e.startedAt().isAfter(OffsetDateTime.now().plusMinutes(5))) {
                throw new IllegalArgumentException("Start time cannot be in the future");
            }
            if (!e.startedAt().atZoneSameInstant(BAKU).toLocalDate().equals(e.date())) {
                throw new IllegalArgumentException("Start time must be on the session date");
            }
        }
        pair(e.preSystolic(), e.preDiastolic(), "pre");
        pair(e.postSystolic(), e.postDiastolic(), "post");
        if (e.symptoms() != null && e.symptoms().stream().anyMatch(s -> s == null || s.isBlank() || s.length() > 80)) {
            throw new IllegalArgumentException("Invalid symptom");
        }
    }

    private static void pair(Integer sys, Integer dia, String when) {
        if ((sys == null) != (dia == null)) {
            throw new IllegalArgumentException("Enter both systolic and diastolic " + when + "-dialysis pressure");
        }
        if (sys != null && sys <= dia) {
            throw new IllegalArgumentException("Systolic must be higher than diastolic (" + when + "-dialysis)");
        }
    }
}
