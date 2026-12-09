package az.medassist.core.cpip;

import az.medassist.core.access.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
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
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** #11 endpoints. Behind the "cpip" flag (FeatureGateConfig). */
@RestController
@RequestMapping("/api/v1/patients/{patientId}")
public class CpipController {

    public record RelativeRequest(@NotNull String relative, @NotNull @Pattern(regexp = "maternal|paternal|both|own") String side,
                                  @NotNull @Min(1) @Max(3) Integer degree, @NotNull @Min(-2) @Max(2) Integer generation,
                                  @NotBlank @Size(min = 2, max = 200) String condition, @Min(0) @Max(120) Integer ageAtDiagnosis,
                                  Boolean deceased, @Size(max = 500) String note) {}

    public record GeneticRequest(@NotBlank @Size(max = 200) String testName, @NotNull @Pattern(regexp = "germline|somatic") String origin,
                                 @Pattern(regexp = "[A-Z0-9-]{2,16}") String gene, @Size(max = 200) String variant,
                                 @Pattern(regexp = "pathogenic|likely-pathogenic|vus|likely-benign|benign") String classification,
                                 @Size(max = 300) String interpretationSource, LocalDate reportedOn) {}

    public record LabRequest(@NotBlank @Pattern(regexp = "[a-z0-9-]{2,32}") String testCode, @NotBlank @Size(max = 200) String testName,
                             BigDecimal valueNum, @Size(max = 200) String valueText, @Size(max = 16) String unit,
                             BigDecimal refLow, BigDecimal refHigh, @Size(max = 100) String refText,
                             @NotNull OffsetDateTime collectedAt, OffsetDateTime reportedAt,
                             @NotNull @Pattern(regexp = "preliminary|confirmed|amended") String status,
                             @NotBlank @Size(min = 2, max = 120) String labName,
                             @NotNull @Pattern(regexp = "lab-push|pdf-confirmed|manual") String entry, UUID amends, Boolean userConfirmed) {}

    private final CpipService service;

    public CpipController(CpipService service) { this.service = service; }

    @GetMapping("/family-history")
    public CpipService.Pedigree pedigree(Authentication auth, @PathVariable UUID patientId) {
        return service.pedigree(CurrentUser.from(auth), patientId);
    }

    @PostMapping("/family-history")
    @ResponseStatus(HttpStatus.CREATED)
    public CpipService.Relative addRelative(Authentication auth, @PathVariable UUID patientId, @Valid @RequestBody RelativeRequest r) {
        return service.addRelative(CurrentUser.from(auth), patientId, new CpipService.Relative(null, r.relative(), r.side(), r.degree(),
            r.generation(), r.condition(), r.ageAtDiagnosis(), r.deceased(), r.note(), null, null));
    }

    @GetMapping("/genetic-results")
    public List<CpipService.Genetic> genetics(Authentication auth, @PathVariable UUID patientId,
                                              @RequestParam(required = false) @Pattern(regexp = "germline|somatic") String origin) {
        return service.genetics(CurrentUser.from(auth), patientId, origin);
    }

    @PostMapping("/genetic-results")
    @ResponseStatus(HttpStatus.CREATED)
    public CpipService.Genetic addGenetic(Authentication auth, @PathVariable UUID patientId, @Valid @RequestBody GeneticRequest r) {
        return service.addGenetic(CurrentUser.from(auth), patientId, r.testName(), r.origin(), r.gene(), r.variant(), r.classification(),
            r.interpretationSource(), r.reportedOn());
    }

    @GetMapping("/lab-results")
    public List<CpipService.Lab> labs(Authentication auth, @PathVariable UUID patientId,
                                      @RequestParam(required = false) @Pattern(regexp = "[a-z0-9-]{2,32}") String code) {
        return service.labs(CurrentUser.from(auth), patientId, code);
    }

    @PostMapping("/lab-results")
    @ResponseStatus(HttpStatus.CREATED)
    public CpipService.Lab addLab(Authentication auth, @PathVariable UUID patientId, @Valid @RequestBody LabRequest r) {
        return service.addLab(CurrentUser.from(auth), patientId, new CpipService.LabInput(r.testCode(), r.testName(), r.valueNum(),
            r.valueText(), r.unit(), r.refLow(), r.refHigh(), r.refText(), r.collectedAt(), r.reportedAt(), r.status(), r.labName(),
            r.entry(), r.amends(), r.userConfirmed()));
    }
}
