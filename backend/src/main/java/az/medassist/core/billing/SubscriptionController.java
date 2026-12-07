package az.medassist.core.billing;

import az.medassist.core.access.CurrentUser;
import az.medassist.core.config.FeatureGate;
import az.medassist.core.web.NotFoundException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class SubscriptionController {

    public record StartRequest(@NotNull @Pattern(regexp = "individual|family|professional|clinic") String planCode) {}

    public record PlanUpdate(@NotEmpty Map<String, Object> entitlements, @Min(0) Integer priceMinor,
                             @Min(0) @Max(90) int trialDays, boolean active) {}

    private static final String FLAG = "family-accounts";

    private final SubscriptionService service;
    private final FeatureGate gate;

    public SubscriptionController(SubscriptionService service, FeatureGate gate) {
        this.service = service;
        this.gate = gate;
    }

    @GetMapping("/api/v1/plans")
    public List<SubscriptionService.Plan> plans() {
        gate.require(FLAG);
        return service.plans(false);
    }

    @GetMapping("/api/v1/subscription")
    public SubscriptionService.Subscription current(Authentication auth) {
        gate.require(FLAG);
        return service.current(CurrentUser.from(auth).id()).orElseThrow(NotFoundException::new);
    }

    @PostMapping("/api/v1/subscription")
    @ResponseStatus(HttpStatus.CREATED)
    public SubscriptionService.Subscription start(Authentication auth, @Valid @RequestBody StartRequest r) {
        gate.require(FLAG);
        return service.start(CurrentUser.from(auth), r.planCode());
    }

    @PostMapping("/api/v1/subscription/renew")
    public SubscriptionService.Subscription renew(Authentication auth) {
        gate.require(FLAG);
        return service.renew(CurrentUser.from(auth));
    }

    @PostMapping("/api/v1/subscription/cancel")
    public SubscriptionService.Subscription cancel(Authentication auth) {
        gate.require(FLAG);
        return service.cancel(CurrentUser.from(auth));
    }

    @PostMapping("/api/v1/subscription/resume")
    public SubscriptionService.Subscription resume(Authentication auth) {
        gate.require(FLAG);
        return service.resume(CurrentUser.from(auth));
    }

    @GetMapping("/api/v1/subscription/billing")
    public List<SubscriptionService.BillingEvent> billing(Authentication auth) {
        gate.require(FLAG);
        return service.billing(CurrentUser.from(auth));
    }

    // ---- admin (B129); /api/v1/admin/** requires ROLE_ADMIN in SecurityConfig ----

    @GetMapping("/api/v1/admin/plans")
    public List<SubscriptionService.Plan> adminPlans() {
        gate.require(FLAG);
        return service.plans(true);
    }

    @PutMapping("/api/v1/admin/plans/{code}")
    public SubscriptionService.Plan updatePlan(Authentication auth, @PathVariable String code,
                                               @Valid @RequestBody PlanUpdate r) {
        gate.require(FLAG);
        return service.updatePlan(CurrentUser.from(auth), code, r.entitlements(), r.priceMinor(), r.trialDays(),
            r.active());
    }
}
