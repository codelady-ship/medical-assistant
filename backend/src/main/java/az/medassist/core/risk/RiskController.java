package az.medassist.core.risk;

import az.medassist.core.access.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** #19 endpoints, behind the "risk-registry" flag. */
@RestController
public class RiskController {

    public record GovernanceRequest(@NotBlank @Size(max = 120) String clinicalLead, @NotBlank String licenseStatus) {}
    public record RowIn(@NotNull Double p, @NotNull Integer y, @Size(max = 40) String group) {}
    public record ValidationRequest(@NotBlank @Size(max = 120) String cohortLabel,
                                    @NotNull @DecimalMin(value = "0", inclusive = false) @DecimalMax(value = "1", inclusive = false) Double threshold,
                                    @NotEmpty @Size(max = 50000) List<@Valid RowIn> rows) {}
    public record AssessRequest(@NotBlank String modelKey) {}
    public record EvidenceRequest(@NotBlank String publisher, @NotBlank @Size(max = 300) String title, @NotBlank @Size(max = 500) String url,
                                  @NotNull LocalDate publishedOn, @NotBlank String studyType, @NotBlank @Size(max = 32) String disease,
                                  @NotBlank @Size(max = 200) String population, @NotBlank @Size(max = 80) String license,
                                  @NotBlank @Pattern(regexp = "[a-z]{2}") String lang) {}

    private final RiskRegistryService service;

    public RiskController(RiskRegistryService service) { this.service = service; }

    @GetMapping("/api/v1/risk-models")
    public List<RiskRegistryService.Model> models(Authentication auth) { return service.models(CurrentUser.from(auth)); }

    @PostMapping("/api/v1/admin/risk-models/{key}/governance")
    public RiskRegistryService.Model governance(Authentication auth, @PathVariable String key, @Valid @RequestBody GovernanceRequest r) {
        return service.governance(CurrentUser.from(auth), key, r.clinicalLead(), r.licenseStatus());
    }

    @PostMapping("/api/v1/risk-models/{key}/validations")
    @ResponseStatus(HttpStatus.CREATED)
    public RiskRegistryService.Validation validate(Authentication auth, @PathVariable String key, @Valid @RequestBody ValidationRequest r) {
        return service.validate(CurrentUser.from(auth), key, r.cohortLabel(), r.threshold(),
            r.rows().stream().map(x -> new ValidationMetrics.Row(x.p(), x.y(), x.group())).toList());
    }

    @PostMapping("/api/v1/admin/risk-models/{key}/approve")
    public RiskRegistryService.Model approve(Authentication auth, @PathVariable String key) { return service.approve(CurrentUser.from(auth), key); }

    @PostMapping("/api/v1/patients/{patientId}/risk-assessments")
    public void assess(Authentication auth, @PathVariable UUID patientId, @Valid @RequestBody AssessRequest r) {
        service.assess(CurrentUser.from(auth), patientId, r.modelKey());
    }

    @GetMapping("/api/v1/evidence")
    public List<RiskRegistryService.Evidence> evidence(Authentication auth, @RequestParam(required = false) String disease) {
        return service.evidence(CurrentUser.from(auth), disease);
    }

    @PostMapping("/api/v1/admin/evidence")
    @ResponseStatus(HttpStatus.CREATED)
    public RiskRegistryService.Evidence addEvidence(Authentication auth, @Valid @RequestBody EvidenceRequest r) {
        return service.addEvidence(CurrentUser.from(auth), r.publisher(), r.title(), r.url(), r.publishedOn(), r.studyType(),
            r.disease(), r.population(), r.license(), r.lang());
    }
}
