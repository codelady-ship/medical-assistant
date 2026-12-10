package az.medassist.core.ai;

import az.medassist.core.access.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** #14 endpoints, behind the "ai-assistant" flag. */
@RestController
public class AiController {

    public record ChatRequest(@NotBlank @Size(max = 2000) String text, @NotBlank @Pattern(regexp = "az|en") String lang) {}
    public record SupportRequest(@NotNull UUID patientId) {}
    public record DecisionRequest(@NotBlank String decision, @Size(max = 500) String note) {}

    private final AiAssistantService service;

    public AiController(AiAssistantService service) { this.service = service; }

    @GetMapping("/api/v1/ai/status")
    public AiAssistantService.Status status() { return service.status(); }

    @PostMapping("/api/v1/ai/chat")
    public AiAssistantService.ChatReply chat(Authentication auth, @Valid @RequestBody ChatRequest r) {
        return service.chat(CurrentUser.from(auth), r.text(), r.lang());
    }

    @GetMapping("/api/v1/ai/chat")
    public List<AiAssistantService.ChatMessage> history(Authentication auth, @RequestParam(required = false) String q) {
        return service.history(CurrentUser.from(auth), q);
    }

    @PostMapping("/api/v1/ai/clinical-support")
    public AiAssistantService.SupportResult support(Authentication auth, @Valid @RequestBody SupportRequest r) {
        return service.clinicalSupport(CurrentUser.from(auth), r.patientId());
    }

    @PostMapping("/api/v1/ai/recommendations/{id}/decision")
    public AiAssistantService.Recommendation decide(Authentication auth, @PathVariable UUID id, @Valid @RequestBody DecisionRequest r) {
        return service.decide(CurrentUser.from(auth), id, r.decision(), r.note());
    }
}
