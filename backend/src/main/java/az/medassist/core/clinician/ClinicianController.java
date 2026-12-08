package az.medassist.core.clinician;

import az.medassist.core.access.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** #9 doctor workspace. Behind the "doctor-fin-lookup" flag (FeatureGateConfig). */
@RestController
public class ClinicianController {

    /** POST, not GET: the FIN must never appear in a URL, proxy log or browser history. */
    public record LookupRequest(@NotBlank @Pattern(regexp = "[0-9A-Za-z]{7}") String fin,
                                @NotNull @Pattern(regexp = "treatment|emergency-care|follow-up") String purpose) {}

    public record NoteRequest(@NotNull @Pattern(regexp = "exam|consultation|follow-up|dialysis") String encounterType,
                              @NotBlank @Size(max = 4000) String text, OffsetDateTime encounterAt) {}

    public record NoteEdit(@NotNull Integer version, @NotBlank @Size(max = 4000) String text) {}

    private final ClinicianService service;

    public ClinicianController(ClinicianService service) { this.service = service; }

    @PostMapping("/api/v1/clinician/patient-lookup")
    public ClinicianService.LookupResult lookup(Authentication auth, @Valid @RequestBody LookupRequest r) {
        return service.lookup(CurrentUser.from(auth), r.fin(), r.purpose());
    }

    @GetMapping("/api/v1/clinician/patients")
    public List<ClinicianService.PatientRow> myPatients(Authentication auth) {
        return service.myPatients(CurrentUser.from(auth));
    }

    @GetMapping("/api/v1/patients/{patientId}/clinical-notes")
    public List<ClinicianService.Note> notes(Authentication auth, @PathVariable UUID patientId) {
        return service.notes(CurrentUser.from(auth), patientId);
    }

    @PostMapping("/api/v1/patients/{patientId}/clinical-notes")
    @ResponseStatus(HttpStatus.CREATED)
    public ClinicianService.Note addNote(Authentication auth, @PathVariable UUID patientId, @Valid @RequestBody NoteRequest r) {
        return service.addNote(CurrentUser.from(auth), patientId, r.encounterType(), r.text(), r.encounterAt());
    }

    @PutMapping("/api/v1/patients/{patientId}/clinical-notes/{noteId}")
    public ClinicianService.Note editNote(Authentication auth, @PathVariable UUID patientId, @PathVariable UUID noteId,
                                          @Valid @RequestBody NoteEdit r) {
        return service.editNote(CurrentUser.from(auth), patientId, noteId, r.version(), r.text());
    }
}
