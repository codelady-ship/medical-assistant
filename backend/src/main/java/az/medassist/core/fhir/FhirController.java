package az.medassist.core.fhir;

import az.medassist.core.access.CurrentUser;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** #13 FHIR boundary. Behind the "fhir" flag. */
@RestController
public class FhirController {

    public record ImportRequest(@NotBlank String adapter, @NotNull UUID patientId, @NotNull JsonNode bundle) {}

    private final FhirService service;
    private final IntegrationRegistry registry;

    public FhirController(FhirService service, IntegrationRegistry registry) {
        this.service = service;
        this.registry = registry;
    }

    @GetMapping("/api/v1/integrations")
    public List<IntegrationRegistry.Adapter> adapters() { return registry.list(); }

    @GetMapping(value = "/api/v1/patients/{patientId}/fhir-bundle", produces = {"application/fhir+json", "application/json"})
    public Map<String, Object> export(Authentication auth, @PathVariable UUID patientId) {
        return service.export(CurrentUser.from(auth), patientId);
    }

    @PostMapping("/api/v1/integrations/fhir/import")
    public FhirService.ImportResult importBundle(Authentication auth, @Valid @RequestBody ImportRequest r) {
        return service.importBundle(CurrentUser.from(auth), r.adapter(), r.patientId(), r.bundle());
    }
}
