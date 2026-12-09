package az.medassist.core.psychology;

import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** #12 endpoints. Behind the "psychology" flag, except the crisis check, which is always on. */
@RestController
public class PsychologyController {

    public record SessionRequest(@NotNull OffsetDateTime scheduledAt) {}
    public record StatusRequest(@NotBlank String status) {}
    public record NoteRequest(UUID sessionId, @NotBlank String tier, @NotBlank @Size(max = 8000) String body) {}
    public record HomeworkRequest(@NotBlank @Size(min = 2, max = 200) String title, @Size(max = 2000) String instructions, LocalDate dueOn) {}
    public record ScreeningRequest(@NotBlank String instrument, List<Integer> answers) {}
    public record CrisisRequest(@Size(max = 4000) String text) {}

    private final PsychologyService service;
    private final AuditLog audit;

    public PsychologyController(PsychologyService service, AuditLog audit) {
        this.service = service;
        this.audit = audit;
    }

    @GetMapping("/api/v1/psychologist/patients")
    public List<PsychologyService.DashboardRow> dashboard(Authentication auth) { return service.dashboard(CurrentUser.from(auth)); }

    @PostMapping("/api/v1/patients/{patientId}/psych-sessions")
    @ResponseStatus(HttpStatus.CREATED)
    public PsychologyService.Session schedule(Authentication auth, @PathVariable UUID patientId, @Valid @RequestBody SessionRequest r) {
        return service.schedule(CurrentUser.from(auth), patientId, r.scheduledAt());
    }

    @GetMapping("/api/v1/patients/{patientId}/psych-sessions")
    public List<PsychologyService.Session> sessions(Authentication auth, @PathVariable UUID patientId) {
        return service.sessions(CurrentUser.from(auth), patientId);
    }

    @PostMapping("/api/v1/psych-sessions/{id}/status")
    public PsychologyService.Session status(Authentication auth, @PathVariable UUID id, @Valid @RequestBody StatusRequest r) {
        return service.setStatus(CurrentUser.from(auth), id, r.status());
    }

    @PostMapping("/api/v1/patients/{patientId}/psych-notes")
    @ResponseStatus(HttpStatus.CREATED)
    public PsychologyService.Note note(Authentication auth, @PathVariable UUID patientId, @Valid @RequestBody NoteRequest r) {
        return service.addNote(CurrentUser.from(auth), patientId, r.sessionId(), r.tier(), r.body());
    }

    @GetMapping("/api/v1/patients/{patientId}/psych-notes")
    public List<PsychologyService.Note> notes(Authentication auth, @PathVariable UUID patientId) {
        return service.notes(CurrentUser.from(auth), patientId);
    }

    @PostMapping("/api/v1/patients/{patientId}/homework")
    @ResponseStatus(HttpStatus.CREATED)
    public PsychologyService.Homework assign(Authentication auth, @PathVariable UUID patientId, @Valid @RequestBody HomeworkRequest r) {
        return service.assign(CurrentUser.from(auth), patientId, r.title(), r.instructions(), r.dueOn());
    }

    @GetMapping("/api/v1/patients/{patientId}/homework")
    public List<PsychologyService.Homework> homework(Authentication auth, @PathVariable UUID patientId) {
        return service.homework(CurrentUser.from(auth), patientId);
    }

    @PostMapping("/api/v1/homework/{id}/done")
    public PsychologyService.Homework done(Authentication auth, @PathVariable UUID id) { return service.markDone(CurrentUser.from(auth), id); }

    @GetMapping("/api/v1/psychology/instruments")
    public List<PsychologyService.Instrument> instruments() { return service.instruments(); }

    @PostMapping("/api/v1/patients/{patientId}/screenings")
    @ResponseStatus(HttpStatus.CREATED)
    public PsychologyService.Screening screen(Authentication auth, @PathVariable UUID patientId, @Valid @RequestBody ScreeningRequest r) {
        return service.screen(CurrentUser.from(auth), patientId, r.instrument(), r.answers());
    }

    /** B195/P019: always available; the text is checked in memory and never stored or logged. */
    @PostMapping("/api/v1/safety/crisis-check")
    public CrisisProtocol.Result crisis(Authentication auth, @Valid @RequestBody CrisisRequest r) {
        CrisisProtocol.Result result = CrisisProtocol.check(r.text());
        if (result.crisis()) audit.record(CurrentUser.from(auth), "crisis-referral-shown", "safety", null, null, true, "SAFETY|" + result.category());
        return result;
    }
}
