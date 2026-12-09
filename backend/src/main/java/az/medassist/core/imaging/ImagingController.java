package az.medassist.core.imaging;

import az.medassist.core.access.CurrentUser;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** #22 endpoints, behind the "imaging" flag. The upload body is the raw DICOM file (application/dicom). */
@RestController
public class ImagingController {

    private final ImagingService service;

    public ImagingController(ImagingService service) { this.service = service; }

    @PostMapping(value = "/api/v1/patients/{patientId}/imaging", consumes = {"application/dicom", MediaType.APPLICATION_OCTET_STREAM_VALUE})
    @ResponseStatus(HttpStatus.CREATED)
    public ImagingService.Study upload(Authentication auth, @PathVariable UUID patientId, @RequestBody byte[] body) {
        return service.upload(CurrentUser.from(auth), patientId, body);
    }

    @GetMapping("/api/v1/patients/{patientId}/imaging")
    public List<ImagingService.Study> list(Authentication auth, @PathVariable UUID patientId) {
        return service.studies(CurrentUser.from(auth), patientId);
    }

    @GetMapping("/api/v1/imaging/{id}/file")
    public ResponseEntity<byte[]> file(Authentication auth, @PathVariable UUID id) {
        ImagingService.FileOut f = service.file(CurrentUser.from(auth), id);
        return ResponseEntity.ok()
            .contentType(MediaType.parseMediaType("application/dicom"))
            .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"study-" + f.id() + ".dcm\"")
            .header(HttpHeaders.CACHE_CONTROL, "no-store")
            .body(f.bytes());
    }
}
