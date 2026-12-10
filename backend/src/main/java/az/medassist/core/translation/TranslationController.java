package az.medassist.core.translation;

import az.medassist.core.access.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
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

/** #23 endpoints, behind the "translation" flag. */
@RestController
public class TranslationController {

    public record DraftRequest(UUID evidenceId, @NotBlank @Pattern(regexp = "[a-z]{2}") String sourceLang,
                               @NotBlank @Pattern(regexp = "[a-z]{2}") String targetLang, @NotBlank @Pattern(regexp = "[A-Z]{2}") String country,
                               @NotBlank @Size(max = 8000) String sourceText, @NotBlank @Size(max = 8000) String translatedText) {}
    public record ReviewRequest(@NotNull Boolean approve) {}

    private final TranslationService service;

    public TranslationController(TranslationService service) { this.service = service; }

    @PostMapping("/api/v1/translations")
    @ResponseStatus(HttpStatus.CREATED)
    public TranslationService.Report draft(Authentication auth, @Valid @RequestBody DraftRequest r) {
        return service.draft(CurrentUser.from(auth), r.evidenceId(), r.sourceLang(), r.targetLang(), r.country(), r.sourceText(), r.translatedText());
    }

    @PostMapping("/api/v1/translations/{id}/review")
    public TranslationService.Report review(Authentication auth, @PathVariable UUID id, @Valid @RequestBody ReviewRequest r) {
        return service.validate(CurrentUser.from(auth), id, r.approve());
    }

    @GetMapping("/api/v1/translations/{id}")
    public TranslationService.Report report(Authentication auth, @PathVariable UUID id) {
        return service.report(CurrentUser.from(auth), id);
    }
}
