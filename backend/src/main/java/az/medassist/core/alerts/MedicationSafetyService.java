package az.medassist.core.alerts;

import az.medassist.core.access.AccessPolicy;
import az.medassist.core.access.AccessPolicy.Basis;
import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.web.NotFoundException;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Prescription-draft safety check against the patient's OWN recorded data (B149, A098, A099, A105).
 * Deterministic name matching only. Drug–drug interactions, dose limits, renal/hepatic and pregnancy
 * checks need an official, versioned drug database (A106); none is connected, so they are reported
 * as NOT CHECKED rather than guessed. The result only warns; the prescriber decides (A109).
 */
@Service
public class MedicationSafetyService {

    public record Finding(String check, String severity, String message, String source) {}

    public record Result(String medication, List<Finding> findings, List<String> notChecked, String disclaimer) {}

    static final List<String> NOT_CHECKED = List.of(
        "drug-drug-interaction", "dose-limit", "renal-hepatic-function", "pregnancy", "disease-contraindication-database");

    private final JdbcClient jdbc;
    private final AccessPolicy access;
    private final AuditLog audit;

    public MedicationSafetyService(JdbcClient jdbc, AccessPolicy access, AuditLog audit) {
        this.jdbc = jdbc;
        this.access = access;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public Result check(CurrentUser user, UUID patientId, String medication) {
        Basis b = access.canWrite(user, patientId).filter(x -> x == Basis.TREATMENT_RELATIONSHIP).orElseThrow(() -> {
            audit.record(user, "medication-check", "patient", null, patientId, false, null);
            return new NotFoundException();
        });
        String drug = norm(medication);
        if (drug.length() < 2) throw new IllegalArgumentException("Medication name is too short");
        List<Finding> out = new ArrayList<>();
        jdbc.sql("select kind, substance, reaction, severity, verification from allergy_intolerance where patient_id = ?")
            .param(patientId)
            .query((rs, i) -> {
                String substance = rs.getString("substance");
                String s = norm(substance);
                if (s.length() >= 2 && (drug.contains(s) || s.contains(drug))) {
                    String kind = rs.getString("kind");
                    String sev = "severe".equals(rs.getString("severity")) || "allergy".equals(kind) ? "critical" : "high";
                    out.add(new Finding(kind.equals("side-effect") ? "prior-adverse-reaction" : kind, sev,
                        "Qeydə alınıb: %s — %s%s".formatted(kind, substance,
                            rs.getString("reaction") == null ? "" : " (" + rs.getString("reaction") + ")"),
                        "patient record, " + rs.getString("verification")));
                }
                return null;
            }).list();
        jdbc.sql("select medication, verification from medication_statement where patient_id = ? and status = 'active'")
            .param(patientId)
            .query((rs, i) -> {
                String m = norm(rs.getString("medication"));
                if (m.length() >= 2 && (drug.contains(m) || m.contains(drug))) {
                    out.add(new Finding("duplicate-active-medication", "medium",
                        "Artıq aktiv dərman siyahısındadır: " + rs.getString("medication"),
                        "patient record, " + rs.getString("verification")));
                }
                return null;
            }).list();
        audit.record(user, "medication-check", "patient", null, patientId, true, b.name());
        return new Result(medication.strip(), out, NOT_CHECKED,
            "Yalnız xəbərdarlıq; resept qərarı həkimindir. Rəsmi dərman bazası qoşulmayıb / Warning only; no official drug database connected");
    }

    static String norm(String s) {
        if (s == null) return "";
        return Normalizer.normalize(s, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}]+", " ").strip();
    }
}
