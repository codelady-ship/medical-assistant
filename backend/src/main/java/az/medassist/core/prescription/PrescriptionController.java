package az.medassist.core.prescription;

import az.medassist.core.access.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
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

/** #13 prescription endpoints. Behind the "prescriptions" flag. */
@RestController
public class PrescriptionController {

    public record DraftRequest(@NotBlank @Size(min = 2, max = 120) String drug, @NotBlank @Size(min = 2, max = 120) String activeIngredient,
                               @NotBlank @Size(max = 60) String dose, @NotBlank @Size(min = 2, max = 200) String regimen,
                               @Min(1) @Max(365) int durationDays, @Min(1) @Max(1000) int quantity, @Min(0) @Max(12) int refills,
                               @NotNull LocalDate validUntil, boolean controlled) {}

    public record RevokeRequest(@NotBlank @Size(min = 3, max = 300) String reason) {}

    private final PrescriptionService service;

    public PrescriptionController(PrescriptionService service) { this.service = service; }

    @PostMapping("/api/v1/patients/{patientId}/prescriptions")
    @ResponseStatus(HttpStatus.CREATED)
    public PrescriptionService.Rx draft(Authentication auth, @PathVariable UUID patientId, @Valid @RequestBody DraftRequest r) {
        return service.draft(CurrentUser.from(auth), patientId, new PrescriptionService.Draft(r.drug(), r.activeIngredient(), r.dose(),
            r.regimen(), r.durationDays(), r.quantity(), r.refills(), r.validUntil(), r.controlled()));
    }

    @GetMapping("/api/v1/patients/{patientId}/prescriptions")
    public List<PrescriptionService.Rx> list(Authentication auth, @PathVariable UUID patientId) {
        return service.list(CurrentUser.from(auth), patientId);
    }

    @GetMapping("/api/v1/prescriptions/{id}")
    public PrescriptionService.Rx status(Authentication auth, @PathVariable UUID id) { return service.status(CurrentUser.from(auth), id); }

    @PostMapping("/api/v1/prescriptions/{id}/approve")
    public PrescriptionService.Rx approve(Authentication auth, @PathVariable UUID id) { return service.approve(CurrentUser.from(auth), id); }

    @PostMapping("/api/v1/prescriptions/{id}/revoke")
    public PrescriptionService.Rx revoke(Authentication auth, @PathVariable UUID id, @Valid @RequestBody RevokeRequest r) {
        return service.revoke(CurrentUser.from(auth), id, r.reason());
    }
}
