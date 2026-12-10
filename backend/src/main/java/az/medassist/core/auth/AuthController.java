package az.medassist.core.auth;

import az.medassist.core.access.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** #2 login endpoints. /auth/otp/* are public; everything else needs the Bearer token they return. */
@RestController
public class AuthController {

    public record StartRequest(@NotBlank @Size(max = 24) String phone) {}
    public record VerifyRequest(@NotNull UUID challengeId, @NotBlank @Size(max = 6) String code) {}
    public record EnrollRequest(@NotBlank @Size(max = 24) String phone) {}

    private final AuthService service;

    public AuthController(AuthService service) { this.service = service; }

    @PostMapping("/api/v1/auth/otp/start")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public AuthService.Challenge start(@Valid @RequestBody StartRequest r) { return service.start(r.phone()); }

    @PostMapping("/api/v1/auth/otp/verify")
    public AuthService.Token verify(@Valid @RequestBody VerifyRequest r) { return service.verify(r.challengeId(), r.code()); }

    @GetMapping("/api/v1/me")
    public AuthService.Me me(Authentication auth) { return service.me(CurrentUser.from(auth)); }

    @PostMapping("/api/v1/admin/users/{userId}/identity")
    public AuthService.Me enroll(Authentication auth, @PathVariable UUID userId, @Valid @RequestBody EnrollRequest r) {
        return service.enroll(CurrentUser.from(auth), userId, r.phone());
    }
}
