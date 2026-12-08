package az.medassist.core.notify;

import az.medassist.core.access.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** #10 endpoints. Behind the "notifications" flag (FeatureGateConfig). */
@RestController
public class NotificationController {

    public record ScheduleRequest(@NotBlank @Size(min = 2, max = 120) String medication, @NotBlank @Size(max = 120) String doseText,
                                  @NotEmpty @Size(max = 8) List<@NotNull LocalTime> times, @NotNull LocalDate startDate, LocalDate endDate) {}

    public record MissedRequest(@Size(max = 300) String reason) {}

    private final NotificationService notifications;
    private final MedicationService medications;

    public NotificationController(NotificationService notifications, MedicationService medications) {
        this.notifications = notifications;
        this.medications = medications;
    }

    @GetMapping("/api/v1/notifications")
    public List<NotificationService.Item> inbox(Authentication auth, @RequestParam(defaultValue = "false") boolean unread) {
        return notifications.inbox(CurrentUser.from(auth), unread);
    }

    @PostMapping("/api/v1/notifications/{id}/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void read(Authentication auth, @PathVariable UUID id) { notifications.mark(CurrentUser.from(auth), id, false); }

    @PostMapping("/api/v1/notifications/{id}/acknowledge")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void ack(Authentication auth, @PathVariable UUID id) { notifications.mark(CurrentUser.from(auth), id, true); }

    @GetMapping("/api/v1/notifications/preferences")
    public NotificationService.Preferences prefs(Authentication auth) {
        return notifications.prefs(CurrentUser.from(auth).id());
    }

    @PutMapping("/api/v1/notifications/preferences")
    public NotificationService.Preferences setPrefs(Authentication auth, @RequestBody NotificationService.Preferences p) {
        return notifications.setPrefs(CurrentUser.from(auth), p);
    }

    @PostMapping("/api/v1/patients/{patientId}/medication-schedules")
    @ResponseStatus(HttpStatus.CREATED)
    public MedicationService.Schedule schedule(Authentication auth, @PathVariable UUID patientId, @Valid @RequestBody ScheduleRequest r) {
        return medications.create(CurrentUser.from(auth), patientId, r.medication(), r.doseText(), r.times(), r.startDate(), r.endDate());
    }

    @GetMapping("/api/v1/patients/{patientId}/medication-doses")
    public MedicationService.Day day(Authentication auth, @PathVariable UUID patientId,
                                     @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return medications.day(CurrentUser.from(auth), patientId, date, OffsetDateTime.now());
    }

    @PostMapping("/api/v1/patients/{patientId}/medication-doses/{doseId}/taken")
    public MedicationService.Dose taken(Authentication auth, @PathVariable UUID patientId, @PathVariable UUID doseId) {
        return medications.reportTaken(CurrentUser.from(auth), patientId, doseId, OffsetDateTime.now());
    }

    @PostMapping("/api/v1/patients/{patientId}/medication-doses/{doseId}/missed")
    public MedicationService.Dose missed(Authentication auth, @PathVariable UUID patientId, @PathVariable UUID doseId,
                                        @Valid @RequestBody(required = false) MissedRequest r) {
        return medications.reportMissed(CurrentUser.from(auth), patientId, doseId, r == null ? null : r.reason(), OffsetDateTime.now());
    }

    @GetMapping("/api/v1/patients/{patientId}/adherence")
    public MedicationService.Adherence adherence(Authentication auth, @PathVariable UUID patientId,
                                                 @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                                 @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return medications.adherence(CurrentUser.from(auth), patientId, from, to);
    }
}
