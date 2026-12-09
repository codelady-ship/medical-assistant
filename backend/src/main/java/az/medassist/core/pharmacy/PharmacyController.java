package az.medassist.core.pharmacy;

import az.medassist.core.access.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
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
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** #18 endpoints. Behind the "pharmacy" flag. Note: there is deliberately no FIN-based endpoint for pharmacy staff (A269). */
@RestController
public class PharmacyController {

    public record PharmacyRequest(@NotBlank @Size(min = 2, max = 120) String name, @NotBlank @Size(min = 3, max = 200) String address,
                                  @DecimalMin("-90") @DecimalMax("90") BigDecimal lat, @DecimalMin("-180") @DecimalMax("180") BigDecimal lng,
                                  @NotBlank @Size(min = 3, max = 200) String hours, @NotBlank @Pattern(regexp = "[+0-9 ()-]{5,20}") String phone,
                                  @Size(max = 80) String chain, boolean acceptsRx,
                                  @NotNull @Pattern(regexp = "in-store|phone|online") String orderChannel,
                                  @NotBlank @Size(min = 3, max = 60) String licenceRef) {}
    public record StatusRequest(@NotNull @Pattern(regexp = "verified|suspended|under-review") String status) {}
    public record StockRequest(@NotBlank @Size(min = 2, max = 120) String drug, boolean available) {}
    public record SupplyRequest(@NotNull UUID pharmacyId, @NotBlank @Size(min = 2, max = 120) String drug, @Min(1) @Max(1000) int quantity) {}
    public record MoveRequest(@NotNull @Pattern(regexp = "ACCEPTED|IN_TRANSIT|AVAILABLE|REJECTED|CANCELLED") String status) {}
    public record TokenRequest(@NotBlank @Size(max = 100) String token) {}
    public record DispenseRequest(@NotBlank @Size(max = 100) String token, @Min(1) @Max(1000) int quantity) {}

    private final PharmacyService service;

    public PharmacyController(PharmacyService service) { this.service = service; }

    @PostMapping("/api/v1/pharmacies")
    @ResponseStatus(HttpStatus.CREATED)
    public PharmacyService.Pharmacy register(Authentication auth, @Valid @RequestBody PharmacyRequest r) {
        return service.register(CurrentUser.from(auth), new PharmacyService.PharmacyInput(r.name(), r.address(), r.lat(), r.lng(), r.hours(),
            r.phone(), r.chain(), r.acceptsRx(), r.orderChannel(), r.licenceRef()));
    }

    @PostMapping("/api/v1/admin/pharmacies/{id}/status")
    public PharmacyService.Pharmacy status(Authentication auth, @PathVariable UUID id, @Valid @RequestBody StatusRequest r) {
        return service.setStatus(CurrentUser.from(auth), id, r.status());
    }

    @GetMapping("/api/v1/pharmacies")
    public List<PharmacyService.Pharmacy> search(@RequestParam(required = false) @Size(max = 120) String drug) { return service.search(drug); }

    @PutMapping("/api/v1/pharmacies/{id}/stock")
    public PharmacyService.Pharmacy stock(Authentication auth, @PathVariable UUID id, @Valid @RequestBody StockRequest r) {
        return service.confirmStock(CurrentUser.from(auth), id, r.drug(), r.available());
    }

    @PostMapping("/api/v1/supply-requests")
    @ResponseStatus(HttpStatus.CREATED)
    public PharmacyService.Supply request(Authentication auth, @Valid @RequestBody SupplyRequest r) {
        return service.request(CurrentUser.from(auth), r.pharmacyId(), r.drug(), r.quantity());
    }

    @GetMapping("/api/v1/supply-requests")
    public List<PharmacyService.Supply> supplies(Authentication auth) { return service.supplies(CurrentUser.from(auth)); }

    @PostMapping("/api/v1/supply-requests/{id}/status")
    public PharmacyService.Supply move(Authentication auth, @PathVariable UUID id, @Valid @RequestBody MoveRequest r) {
        return service.move(CurrentUser.from(auth), id, r.status());
    }

    @PostMapping("/api/v1/prescriptions/{id}/qr")
    @ResponseStatus(HttpStatus.CREATED)
    public PharmacyService.Qr qr(Authentication auth, @PathVariable UUID id) { return service.issueQr(CurrentUser.from(auth), id); }

    @GetMapping("/api/v1/prescriptions/{id}/dispenses")
    public List<PharmacyService.Dispense> dispenses(Authentication auth, @PathVariable UUID id) {
        return service.dispenses(CurrentUser.from(auth), id);
    }

    @PostMapping("/api/v1/pharmacy/scan")
    public PharmacyService.Scan scan(Authentication auth, @Valid @RequestBody TokenRequest r) { return service.scan(CurrentUser.from(auth), r.token()); }

    @PostMapping("/api/v1/pharmacy/dispenses")
    @ResponseStatus(HttpStatus.CREATED)
    public PharmacyService.Scan dispense(Authentication auth, @Valid @RequestBody DispenseRequest r) {
        return service.dispense(CurrentUser.from(auth), r.token(), r.quantity());
    }
}
