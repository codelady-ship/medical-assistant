package az.medassist.core.family;

import az.medassist.core.access.CurrentUser;
import az.medassist.core.config.FeatureGate;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/family")
public class FamilyController {

    public record CreateRequest(@NotBlank @Size(max = 80) String name) {}
    public record InviteRequest(@NotBlank @Size(max = 24) String relation) {}
    public record TokenRequest(@NotBlank @Size(max = 64) String token) {}

    private static final String FLAG = "family-accounts";

    private final FamilyService service;
    private final FeatureGate gate;

    public FamilyController(FamilyService service, FeatureGate gate) {
        this.service = service;
        this.gate = gate;
    }

    @GetMapping
    public List<FamilyService.Group> dashboard(Authentication auth) {
        gate.require(FLAG);
        return service.myFamilies(CurrentUser.from(auth));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public FamilyService.Group create(Authentication auth, @Valid @RequestBody CreateRequest r) {
        gate.require(FLAG);
        return service.create(CurrentUser.from(auth), r.name());
    }

    @PostMapping("/{groupId}/invitations")
    @ResponseStatus(HttpStatus.CREATED)
    public FamilyService.Invitation invite(Authentication auth, @PathVariable UUID groupId,
                                           @Valid @RequestBody InviteRequest r) {
        gate.require(FLAG);
        return service.invite(CurrentUser.from(auth), groupId, r.relation());
    }

    @PostMapping("/{groupId}/invitations/{invitationId}/revoke")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void revokeInvitation(Authentication auth, @PathVariable UUID groupId, @PathVariable UUID invitationId) {
        gate.require(FLAG);
        service.revokeInvitation(CurrentUser.from(auth), groupId, invitationId);
    }

    // Token in the body, never in the URL (it would end up in logs and history).
    @PostMapping("/invitations/accept")
    public FamilyService.Group accept(Authentication auth, @Valid @RequestBody TokenRequest r) {
        gate.require(FLAG);
        return service.accept(CurrentUser.from(auth), r.token());
    }

    @PostMapping("/invitations/decline")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void decline(Authentication auth, @Valid @RequestBody TokenRequest r) {
        gate.require(FLAG);
        service.decline(CurrentUser.from(auth), r.token());
    }

    @DeleteMapping("/{groupId}/members/{userId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(Authentication auth, @PathVariable UUID groupId, @PathVariable UUID userId) {
        gate.require(FLAG);
        service.removeMember(CurrentUser.from(auth), groupId, userId);
    }
}
