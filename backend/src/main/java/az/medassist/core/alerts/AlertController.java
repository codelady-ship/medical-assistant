package az.medassist.core.alerts;

import az.medassist.core.access.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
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

/** #8 clinical alert engine endpoints. Behind the "clinical-alerts" flag (FeatureGateConfig). */
@RestController
@RequestMapping("/api/v1/patients/{patientId}")
public class AlertController {

    public record RuleRequest(
        UUID ruleKey,
        @NotNull @Pattern(regexp = "pre_systolic|post_systolic|pre_diastolic|post_diastolic|pre_pulse|post_pulse|pre_weight_kg|interdialytic_gain_kg") String metric,
        @NotNull @Pattern(regexp = ">=|<=") String comparator,
        @NotNull @DecimalMin("-50") @DecimalMax("400") BigDecimal threshold,
        @NotNull @Pattern(regexp = "low|medium|high|critical") String severity,
        @NotBlank @Size(min = 3, max = 1000) String rationale,
        boolean demo) {}

    public record AckRequest(@Size(max = 500) String note) {}

    public record MedicationCheckRequest(@NotBlank @Size(max = 120) String medication) {}

    private final AlertService alerts;
    private final MedicationSafetyService meds;

    public AlertController(AlertService alerts, MedicationSafetyService meds) {
        this.alerts = alerts;
        this.meds = meds;
    }

    @GetMapping("/alert-rules")
    public List<AlertService.RuleView> rules(Authentication auth, @PathVariable UUID patientId) {
        return alerts.rules(CurrentUser.from(auth), patientId);
    }

    @PostMapping("/alert-rules")
    @ResponseStatus(HttpStatus.CREATED)
    public AlertService.RuleView draft(Authentication auth, @PathVariable UUID patientId, @Valid @RequestBody RuleRequest r) {
        return alerts.draft(CurrentUser.from(auth), patientId, new AlertService.RuleInput(r.ruleKey(), r.metric(),
            r.comparator(), r.threshold(), r.severity(), r.rationale(), r.demo()));
    }

    @PostMapping("/alert-rules/{ruleId}/approve")
    public AlertService.RuleView approve(Authentication auth, @PathVariable UUID patientId, @PathVariable UUID ruleId) {
        return alerts.approve(CurrentUser.from(auth), patientId, ruleId);
    }

    @PostMapping("/alert-rules/{ruleId}/retire")
    public AlertService.RuleView retire(Authentication auth, @PathVariable UUID patientId, @PathVariable UUID ruleId) {
        return alerts.retire(CurrentUser.from(auth), patientId, ruleId);
    }

    @GetMapping("/alerts")
    public List<AlertService.AlertView> list(Authentication auth, @PathVariable UUID patientId,
                                             @RequestParam(required = false) @Pattern(regexp = "open|acknowledged") String status) {
        return alerts.alerts(CurrentUser.from(auth), patientId, status);
    }

    @PostMapping("/alerts/{alertId}/acknowledge")
    public AlertService.AlertView acknowledge(Authentication auth, @PathVariable UUID patientId, @PathVariable UUID alertId,
                                              @Valid @RequestBody(required = false) AckRequest r) {
        return alerts.acknowledge(CurrentUser.from(auth), patientId, alertId, r == null ? null : r.note());
    }

    @PostMapping("/medication-check")
    public MedicationSafetyService.Result medicationCheck(Authentication auth, @PathVariable UUID patientId,
                                                          @Valid @RequestBody MedicationCheckRequest r) {
        return meds.check(CurrentUser.from(auth), patientId, r.medication());
    }
}
