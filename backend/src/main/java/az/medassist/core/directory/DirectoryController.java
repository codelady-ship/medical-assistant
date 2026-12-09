package az.medassist.core.directory;

import az.medassist.core.access.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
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

/** #17 endpoints. Behind the "directory" flag. */
@RestController
public class DirectoryController {

    public record ProfileRequest(@NotNull @Pattern(regexp = "doctor|psychologist|psychotherapist") String kind,
                                 @NotBlank @Size(min = 2, max = 120) String displayName, @NotBlank @Size(min = 2, max = 120) String specialty,
                                 @NotBlank @Size(min = 2, max = 80) String city, UUID clinicId, @Size(max = 8) List<@Size(min = 2, max = 5) String> languages,
                                 boolean online, boolean inPerson, @Min(0) @Max(70) Integer experienceYears, @Min(0) Integer priceMinor,
                                 @NotNull @Pattern(regexp = "free|discounted|paid") String firstSession, @Min(0) Integer firstSessionPriceMinor,
                                 @Min(10) @Max(180) int sessionMinutes, @NotBlank @Size(min = 3, max = 60) String licenseRef,
                                 @Size(max = 2000) String bio) {}

    public record SlotsRequest(@NotEmpty @Size(max = 50) List<@NotNull OffsetDateTime> starts, @NotNull @Pattern(regexp = "online|in-person") String mode) {}

    public record StatusRequest(@NotNull @Pattern(regexp = "verified|suspended|under-review") String status, @NotBlank @Size(min = 3, max = 500) String reason) {}

    public record OfflineRequest(@NotNull UUID slotId, @NotNull @Pattern(regexp = "phone|walk-in") String channel, @Size(max = 80) String label) {}

    public record OutcomeRequest(@NotNull @Pattern(regexp = "completed|no-show") String status) {}

    public record ReviewRequest(@Min(1) @Max(5) int stars, @Size(max = 1000) String text) {}

    private final DirectoryService service;

    public DirectoryController(DirectoryService service) { this.service = service; }

    @GetMapping("/api/v1/specialists")
    public List<DirectoryService.Profile> search(@RequestParam(required = false) @Size(max = 60) String specialty,
                                                 @RequestParam(required = false) @Size(max = 60) String city,
                                                 @RequestParam(required = false) @Size(max = 5) String language,
                                                 @RequestParam(required = false) Boolean online,
                                                 @RequestParam(required = false) Integer maxPriceMinor,
                                                 @RequestParam(required = false) Integer minExperience,
                                                 @RequestParam(required = false) UUID clinicId,
                                                 @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime availableFrom) {
        return service.search(new DirectoryService.Filter(specialty, city, language, online, maxPriceMinor, minExperience, clinicId, availableFrom));
    }

    @PutMapping("/api/v1/specialists/me")
    public DirectoryService.Profile upsert(Authentication auth, @Valid @RequestBody ProfileRequest r) {
        return service.upsertOwn(CurrentUser.from(auth), new DirectoryService.ProfileInput(r.kind(), r.displayName(), r.specialty(), r.city(),
            r.clinicId(), r.languages(), r.online(), r.inPerson(), r.experienceYears(), r.priceMinor(), r.firstSession(),
            r.firstSessionPriceMinor(), r.sessionMinutes(), r.licenseRef(), r.bio()));
    }

    @PostMapping("/api/v1/specialists/me/slots")
    @ResponseStatus(HttpStatus.CREATED)
    public List<OffsetDateTime> slots(Authentication auth, @Valid @RequestBody SlotsRequest r) {
        return service.addSlots(CurrentUser.from(auth), r.starts(), r.mode());
    }

    @GetMapping("/api/v1/admin/specialists/review-queue")
    public List<DirectoryService.Profile> queue(Authentication auth) { return service.reviewQueue(CurrentUser.from(auth)); }

    @PostMapping("/api/v1/admin/specialists/{id}/status")
    public DirectoryService.Profile status(Authentication auth, @PathVariable UUID id, @Valid @RequestBody StatusRequest r) {
        return service.setStatus(CurrentUser.from(auth), id, r.status(), r.reason());
    }

    @PostMapping("/api/v1/bookings")
    @ResponseStatus(HttpStatus.CREATED)
    public DirectoryService.Booking book(Authentication auth, @RequestParam UUID slotId) {
        return service.book(CurrentUser.from(auth), slotId);
    }

    @PostMapping("/api/v1/bookings/{id}/pay-sandbox")
    public DirectoryService.Booking pay(Authentication auth, @PathVariable UUID id) { return service.pay(CurrentUser.from(auth), id); }

    @PostMapping("/api/v1/bookings/{id}/cancel")
    public DirectoryService.Booking cancel(Authentication auth, @PathVariable UUID id) { return service.cancel(CurrentUser.from(auth), id); }

    // ---- #13 specialist calendar ----

    @PostMapping("/api/v1/specialists/me/offline-bookings")
    @ResponseStatus(HttpStatus.CREATED)
    public DirectoryService.Booking offline(Authentication auth, @Valid @RequestBody OfflineRequest r) {
        return service.offlineBooking(CurrentUser.from(auth), r.slotId(), r.channel(), r.label());
    }

    @GetMapping("/api/v1/specialists/me/calendar")
    public List<DirectoryService.CalendarEntry> calendar(Authentication auth,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime to) {
        if (!to.isAfter(from) || to.isAfter(from.plusDays(62))) throw new IllegalArgumentException("Range must be positive and at most 62 days");
        return service.calendar(CurrentUser.from(auth), from, to);
    }

    @PostMapping("/api/v1/bookings/{id}/outcome")
    public DirectoryService.Outcome outcome(Authentication auth, @PathVariable UUID id, @Valid @RequestBody OutcomeRequest r) {
        return service.outcome(CurrentUser.from(auth), id, r.status());
    }

    @PostMapping("/api/v1/bookings/{id}/cancel-by-specialist")
    public DirectoryService.Booking cancelBySpecialist(Authentication auth, @PathVariable UUID id) {
        return service.cancelBySpecialist(CurrentUser.from(auth), id);
    }

    @PostMapping("/api/v1/bookings/{id}/review")
    @ResponseStatus(HttpStatus.CREATED)
    public void review(Authentication auth, @PathVariable UUID id, @Valid @RequestBody ReviewRequest r) {
        service.review(CurrentUser.from(auth), id, r.stars(), r.text(), OffsetDateTime.now());
    }
}
