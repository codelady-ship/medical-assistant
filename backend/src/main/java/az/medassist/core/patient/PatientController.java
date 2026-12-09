package az.medassist.core.patient;

import az.medassist.core.access.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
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

@RestController
@RequestMapping("/api/v1/patients")
public class PatientController {

    /** Client input. Note: no source/verification fields — the server sets provenance. */
    public record ObservationRequest(
        @NotNull @Pattern(regexp = "vital|lab|lifestyle|symptom|wellbeing|reproductive") String category,
        @NotBlank @Size(max = 48) @Pattern(regexp = "[a-z0-9-]+") String code,
        BigDecimal valueNum,
        @Size(max = 500) String valueText,
        @Size(max = 16) String unit,
        @NotNull OffsetDateTime effectiveAt) {}

    public record ObservationResponse(UUID id, String code, BigDecimal valueNum, String valueText, String unit,
                                      OffsetDateTime effectiveAt, String source, String verification,
                                      boolean needsReview, String reviewReason) {}

    private final PatientService service;

    public PatientController(PatientService service) { this.service = service; }

    @GetMapping("/me")
    public PatientService.Summary me(Authentication auth) {
        return service.me(CurrentUser.from(auth));
    }

    @GetMapping("/{patientId}")
    public PatientService.Summary summary(Authentication auth, @PathVariable UUID patientId) {
        return service.summary(CurrentUser.from(auth), patientId);
    }

    @GetMapping("/{patientId}/timeline")
    public List<PatientService.TimelineEvent> timeline(Authentication auth, @PathVariable UUID patientId) {
        return service.timeline(CurrentUser.from(auth), patientId);
    }

    @GetMapping("/{patientId}/observations")
    public List<PatientService.Reading> observations(Authentication auth, @PathVariable UUID patientId,
            @RequestParam(required = false) @Pattern(regexp = "[a-z0-9-]{1,48}") String code,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime to) {
        return service.observations(CurrentUser.from(auth), patientId, code, from, to);
    }

    @PostMapping("/{patientId}/observations")
    @ResponseStatus(HttpStatus.CREATED)
    public ObservationResponse addObservation(Authentication auth, @PathVariable UUID patientId,
                                              @Valid @RequestBody ObservationRequest r) {
        if (r.valueNum() == null && (r.valueText() == null || r.valueText().isBlank())) {
            throw new IllegalArgumentException("valueNum or valueText is required");
        }
        var o = service.addObservation(CurrentUser.from(auth), patientId, new PatientService.NewObservation(
            r.category(), r.code(), r.valueNum(), r.valueText(), r.unit(), r.effectiveAt()));
        return new ObservationResponse(o.getId(), o.getCode(), o.getValueNum(), o.getValueText(), o.getUnit(),
            o.getEffectiveAt(), o.getSource(), o.getVerification(), o.isNeedsReview(), o.getReviewReason());
    }
}
