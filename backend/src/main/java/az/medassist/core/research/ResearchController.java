package az.medassist.core.research;

import az.medassist.core.access.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** #21 endpoints. Behind the "research" flag. No endpoint returns a participant record. */
@RestController
public class ResearchController {

    public record StudyRequest(@NotBlank @Size(min = 3, max = 200) String title, @NotBlank @Size(min = 3, max = 80) String ethicsRef) {}

    private final ResearchService service;

    public ResearchController(ResearchService service) { this.service = service; }

    @PostMapping("/api/v1/research/studies")
    @ResponseStatus(HttpStatus.CREATED)
    public ResearchService.Study create(Authentication auth, @Valid @RequestBody StudyRequest r) {
        return service.create(CurrentUser.from(auth), r.title(), r.ethicsRef());
    }

    @PostMapping("/api/v1/admin/research/studies/{id}/approve")
    public ResearchService.Study approve(Authentication auth, @PathVariable UUID id) { return service.approve(CurrentUser.from(auth), id); }

    @PostMapping("/api/v1/research/studies/{id}/participation")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void join(Authentication auth, @PathVariable UUID id) { service.participate(CurrentUser.from(auth), id, true); }

    @DeleteMapping("/api/v1/research/studies/{id}/participation")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void withdraw(Authentication auth, @PathVariable UUID id) { service.participate(CurrentUser.from(auth), id, false); }

    @GetMapping("/api/v1/research/studies/{id}/aggregate")
    public ResearchService.Aggregate aggregate(Authentication auth, @PathVariable UUID id, @RequestParam String dimension) {
        return service.aggregate(CurrentUser.from(auth), id, dimension);
    }
}
