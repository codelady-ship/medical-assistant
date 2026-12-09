package az.medassist.core.imaging;

import az.medassist.core.access.AccessPolicy;
import az.medassist.core.access.AccessPolicy.Basis;
import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.web.NotFoundException;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * #22 imaging foundation. Upload: the patient or a treating doctor. Read: self, treating doctor, or an explicit
 * "imaging" consent — everyone else gets 404, even for the metadata. Files are anonymised by allow-list
 * ({@link DicomAnonymizer}) and stored AES-256-GCM encrypted; the database never holds plaintext.
 * There is no analysis, interpretation or AI of any kind.
 */
@Service
public class ImagingService {

    public record Study(UUID id, String modality, String studyMonth, Integer rows, Integer cols, int sizeBytes, OffsetDateTime uploadedAt) {}
    public record FileOut(byte[] bytes, UUID id) {}

    static final String SCOPE = "imaging";

    private final JdbcClient jdbc;
    private final AccessPolicy access;
    private final AuditLog audit;
    private final SecretKeySpec key;
    private final String keyId;
    private final int maxBytes;
    private final SecureRandom random = new SecureRandom();

    public ImagingService(JdbcClient jdbc, AccessPolicy access, AuditLog audit,
                          @Value("${medassist.imaging.key}") String keyB64, @Value("${medassist.imaging.key-id:demo-1}") String keyId,
                          @Value("${medassist.imaging.max-bytes:20971520}") int maxBytes) {
        byte[] k = Base64.getDecoder().decode(keyB64);
        if (k.length != 32) throw new IllegalStateException("medassist.imaging.key must be 32 bytes (base64)");
        this.jdbc = jdbc;
        this.access = access;
        this.audit = audit;
        this.key = new SecretKeySpec(k, "AES");
        this.keyId = keyId;
        this.maxBytes = maxBytes;
    }

    @Transactional
    public Study upload(CurrentUser user, UUID patientId, byte[] raw) {
        Basis basis = access.canWrite(user, patientId).orElse(null);
        if (basis == null) {
            audit.record(user, "imaging-upload", "imaging_study", null, patientId, false, "NO-BASIS");
            throw new NotFoundException();
        }
        if (raw == null || raw.length == 0 || raw.length > maxBytes) {
            throw new IllegalArgumentException("A DICOM file of 1 byte to " + maxBytes / (1024 * 1024) + " MB is required");
        }
        DicomAnonymizer.Result a = DicomAnonymizer.anonymise(raw);
        UUID id = UUID.randomUUID();
        byte[] nonce = new byte[12];
        random.nextBytes(nonce);
        byte[] ct = crypt(Cipher.ENCRYPT_MODE, nonce, id, a.file());
        jdbc.sql("""
                insert into imaging_study (id, patient_id, modality, study_month, rows_px, cols_px, size_bytes, nonce, ciphertext, key_id, uploaded_by)
                values (?,?,?,?,?,?,?,?,?,?,?)""")
            .params(id, patientId, a.modality(), a.studyMonth(), a.rows(), a.cols(), a.file().length, nonce, ct, keyId, user.id()).update();
        audit.record(user, "imaging-upload", "imaging_study", id, patientId, true, basis.name());
        return list(patientId, id).get(0);
    }

    @Transactional
    public List<Study> studies(CurrentUser user, UUID patientId) {
        requireRead(user, patientId, null, "imaging-list");
        return list(patientId, null);
    }

    @Transactional
    public FileOut file(CurrentUser user, UUID id) {
        record Row(UUID patientId, byte[] nonce, byte[] ct) {}
        Row r = jdbc.sql("select patient_id, nonce, ciphertext from imaging_study where id = ?").param(id)
            .query((rs, i) -> new Row(rs.getObject(1, UUID.class), rs.getBytes(2), rs.getBytes(3))).optional()
            .orElseThrow(NotFoundException::new);
        requireRead(user, r.patientId(), id, "imaging-download");
        return new FileOut(crypt(Cipher.DECRYPT_MODE, r.nonce(), id, r.ct()), id);
    }

    private void requireRead(CurrentUser user, UUID patientId, UUID studyId, String action) {
        Basis b = access.canRead(user, patientId, SCOPE).orElse(null);
        audit.record(user, action, "imaging_study", studyId, patientId, b != null, b == null ? "NO-BASIS" : b.name());
        if (b == null) throw new NotFoundException();
    }

    private List<Study> list(UUID patientId, UUID onlyId) {
        return jdbc.sql("""
                select s.id, s.modality, s.study_month, s.rows_px, s.cols_px, s.size_bytes, s.created_at from imaging_study s
                where s.patient_id = ? and (?::uuid is null or s.id = ?) order by s.created_at desc""")
            .params(patientId, onlyId, onlyId)
            .query((rs, i) -> new Study(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), (Integer) rs.getObject(4),
                (Integer) rs.getObject(5), rs.getInt(6), rs.getObject(7, OffsetDateTime.class)))
            .list();
    }

    /** AES-256-GCM; the study id is bound as associated data so a ciphertext cannot be moved to another row. */
    private byte[] crypt(int mode, byte[] nonce, UUID id, byte[] data) {
        try {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(mode, key, new GCMParameterSpec(128, nonce));
            c.updateAAD(id.toString().getBytes(java.nio.charset.StandardCharsets.US_ASCII));
            return c.doFinal(data);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Imaging encryption failed", e);
        }
    }
}
