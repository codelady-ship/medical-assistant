package az.medassist.core.consent;

import az.medassist.core.access.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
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
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/consents")
public class ConsentController {

    public record GrantRequest(@NotNull UUID granteeId, @NotEmpty @Size(max = 4) List<String> scopes,
                               @NotNull String purpose, @NotNull OffsetDateTime expiresAt) {}

    private final ConsentService service;

    public ConsentController(ConsentService service) { this.service = service; }

    @GetMapping
    public List<ConsentService.View> list(Authentication auth) {
        return service.list(CurrentUser.from(auth));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ConsentService.View grant(Authentication auth, @Valid @RequestBody GrantRequest r) {
        return service.grant(CurrentUser.from(auth),
            new ConsentService.Grant(r.granteeId(), r.scopes(), r.purpose(), r.expiresAt()));
    }

    @PostMapping("/{consentId}/revoke")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void revoke(Authentication auth, @PathVariable UUID consentId) {
        service.revoke(CurrentUser.from(auth), consentId);
    }
}
