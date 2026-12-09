package az.medassist.core.dialysis;

import az.medassist.core.access.CurrentUser;
import az.medassist.core.config.FeatureGate;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Dialysis session records. Manual entry and mock import only — no device control endpoints exist (B135). */
@RestController
@RequestMapping("/api/v1/patients/{patientId}/dialysis-sessions")
public class DialysisController {

    /** Client input. Source, verification and device reference are set by the server. */
    public record SessionInput(
        @NotNull LocalDate date,
        OffsetDateTime startedAt,
        @NotNull @DecimalMin("20") @DecimalMax("300") BigDecimal preWeightKg,
        @NotNull @DecimalMin("20") @DecimalMax("300") BigDecimal postWeightKg,
        @Min(40) @Max(300) Integer preSystolic, @Min(20) @Max(200) Integer preDiastolic,
        @Min(40) @Max(300) Integer postSystolic, @Min(20) @Max(200) Integer postDiastolic,
        @Min(20) @Max(250) Integer prePulse, @Min(20) @Max(250) Integer postPulse,
        @Min(0) @Max(10000) Integer measuredFluidRemovalMl,
        @Min(0) @Max(720) Integer durationMin,
        @Size(max = 12) List<String> symptoms,
        @Size(max = 1000) String notes) {

        DialysisService.Entry entry() {
            return new DialysisService.Entry(date, startedAt, preWeightKg, postWeightKg, preSystolic, preDiastolic,
                postSystolic, postDiastolic, prePulse, postPulse, measuredFluidRemovalMl, durationMin, symptoms, notes);
        }
    }

    public record SessionUpdate(@NotNull Integer version, @NotNull @Valid SessionInput session) {}

    public record MockImport(@NotNull @Pattern(regexp = "[a-z0-9-]{1,40}") String batch,
                             @NotEmpty @Size(max = 50) List<@Valid SessionInput> sessions) {}

    private static final String FLAG = "dialysis";

    private final DialysisService service;
    private final FeatureGate gate;

    public DialysisController(DialysisService service, FeatureGate gate) {
        this.service = service;
        this.gate = gate;
    }

    @GetMapping
    public List<DialysisService.Session> list(Authentication auth, @PathVariable UUID patientId,
                                              @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                              @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        gate.require(FLAG);
        return service.list(CurrentUser.from(auth), patientId, from, to);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public DialysisService.Session create(Authentication auth, @PathVariable UUID patientId,
                                          @Valid @RequestBody SessionInput in) {
        gate.require(FLAG);
        return service.create(CurrentUser.from(auth), patientId, in.entry());
    }

    @PutMapping("/{sessionId}")
    public DialysisService.Session update(Authentication auth, @PathVariable UUID patientId, @PathVariable UUID sessionId,
                                          @Valid @RequestBody SessionUpdate in) {
        gate.require(FLAG);
        return service.update(CurrentUser.from(auth), patientId, sessionId, in.version(), in.session().entry());
    }

    @GetMapping("/{sessionId}/history")
    public List<DialysisService.HistoryEntry> history(Authentication auth, @PathVariable UUID patientId,
                                                      @PathVariable UUID sessionId) {
        gate.require(FLAG);
        return service.history(CurrentUser.from(auth), patientId, sessionId);
    }

    @PostMapping("/mock-import")
    @ResponseStatus(HttpStatus.CREATED)
    public List<DialysisService.Session> mockImport(Authentication auth, @PathVariable UUID patientId,
                                                    @Valid @RequestBody MockImport in) {
        gate.require(FLAG);
        return service.mockImport(CurrentUser.from(auth), patientId, in.batch(),
            in.sessions().stream().map(SessionInput::entry).toList());
    }
}
