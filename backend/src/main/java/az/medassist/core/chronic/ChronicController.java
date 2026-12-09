package az.medassist.core.chronic;

import az.medassist.core.access.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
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

/** #12 chronic tracking endpoints. Behind the "chronic" flag. */
@RestController
public class ChronicController {

    public record EnrollRequest(@NotBlank String template) {}

    private final ChronicService service;

    public ChronicController(ChronicService service) { this.service = service; }

    @GetMapping("/api/v1/chronic/templates")
    public ChronicService.Catalogue templates() { return service.catalogue(); }

    @PostMapping("/api/v1/patients/{patientId}/chronic-programs")
    @ResponseStatus(HttpStatus.CREATED)
    public ChronicService.Program enroll(Authentication auth, @PathVariable UUID patientId, @Valid @RequestBody EnrollRequest r) {
        return service.enroll(CurrentUser.from(auth), patientId, r.template());
    }

    @GetMapping("/api/v1/patients/{patientId}/chronic-programs")
    public List<ChronicService.Program> programs(Authentication auth, @PathVariable UUID patientId) {
        return service.programs(CurrentUser.from(auth), patientId);
    }

    @PostMapping("/api/v1/patients/{patientId}/risk-scores/{calculator}")
    public void riskScore(Authentication auth, @PathVariable UUID patientId, @PathVariable String calculator) {
        service.riskScore(CurrentUser.from(auth), patientId, calculator);
    }
}
