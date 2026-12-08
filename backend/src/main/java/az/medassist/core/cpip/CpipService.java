package az.medassist.core.cpip;

import az.medassist.core.access.AccessPolicy;
import az.medassist.core.access.AccessPolicy.Basis;
import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.config.FeatureFlags;
import az.medassist.core.notify.NotificationService;
import az.medassist.core.web.NotFoundException;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * #11 CPIP data: family pedigree, restricted genetic results, laboratory results with provenance.
 * Structured data only — no risk prediction, no inferred mutations, no cancer diagnosis or exclusion
 * from routine labs (B172, B173, B188). Interpretation, if any, is a clinician's.
 */
@Service
public class CpipService {

    public static final String FAMILY_CAVEAT = "Ailədə rast gəlinməsi irsi olduğunu sübut etmir; nəticə həkim/genetik məsləhətçi ilə qiymətləndirilir. "
        + "/ A condition occurring in the family does not prove it is inherited; a clinician or genetic counsellor assesses it.";
    public static final String LAB_NOTE = "Referans aralığı laboratoriyanındır; aralıqdan kənar olmaq diaqnoz demək deyil. "
        + "/ Reference range is the lab's; outside it is not a diagnosis.";

    public record Relative(UUID id, String relative, String side, int degree, int generation, String condition,
                           Integer ageAtDiagnosis, Boolean deceased, String note, String source, String verification) {}

    public record Pedigree(Map<Integer, List<Relative>> byGeneration, int generations, String caveat) {}

    public record Genetic(UUID id, String testName, String origin, String gene, String variant, String classification,
                          /** VUS is never presented as pathogenic (B177). */ String displayClassification,
                          String interpretationSource, LocalDate reportedOn, String verification) {}

    public record Lab(UUID id, String testCode, String testName, BigDecimal valueNum, String valueText, String unit,
                      BigDecimal refLow, BigDecimal refHigh, String refText, OffsetDateTime collectedAt, OffsetDateTime reportedAt,
                      String status, String labName, String entry, UUID amends, String source, String verification,
                      /** relative to the lab's own reference range only */ String rangeFlag, boolean needsReview) {}

    public record LabInput(String testCode, String testName, BigDecimal valueNum, String valueText, String unit,
                           BigDecimal refLow, BigDecimal refHigh, String refText, OffsetDateTime collectedAt,
                           OffsetDateTime reportedAt, String status, String labName, String entry, UUID amends,
                           Boolean userConfirmed) {}

    private final JdbcClient jdbc;
    private final AccessPolicy access;
    private final AuditLog audit;
    private final NotificationService notifications;
    private final FeatureFlags flags;

    public CpipService(JdbcClient jdbc, AccessPolicy access, AuditLog audit, NotificationService notifications, FeatureFlags flags) {
        this.jdbc = jdbc;
        this.access = access;
        this.audit = audit;
        this.notifications = notifications;
        this.flags = flags;
    }

    // ---- family pedigree (A141–A143, B170, B171) -------------------------------------

    @Transactional
    public Relative addRelative(CurrentUser user, UUID patientId, Relative r) {
        Basis b = access.canWrite(user, patientId).orElseThrow(() -> deny(user, "create", "family_history", patientId));
        int expectedDegree = degreeOf(r.relative());
        if (r.degree() != expectedDegree) throw new IllegalArgumentException("Degree does not match the relationship");
        UUID id = UUID.randomUUID();
        jdbc.sql("""
                insert into family_history_entry (id, patient_id, relative, side, degree, generation, condition, age_at_diagnosis,
                  deceased, note, source, verification, entered_by) values (?,?,?,?,?,?,?,?,?,?,?,?,?)""")
            .params(id, patientId, r.relative(), r.side(), r.degree(), r.generation(), r.condition().strip(), r.ageAtDiagnosis(),
                r.deceased(), r.note(), b == Basis.TREATMENT_RELATIONSHIP ? "CLINIC" : "PATIENT",
                b == Basis.TREATMENT_RELATIONSHIP ? "CLINICIAN_CONFIRMED" : "UNVERIFIED", user.id())
            .update();
        audit.record(user, "create", "family_history", id, patientId, true, b.name());
        return pedigree(patientId).byGeneration().values().stream().flatMap(List::stream).filter(x -> x.id().equals(id)).findFirst().orElseThrow();
    }

    @Transactional(readOnly = true)
    public Pedigree pedigree(CurrentUser user, UUID patientId) {
        Basis b = access.canRead(user, patientId, "family-history").orElseThrow(() -> deny(user, "view", "family_history", patientId));
        audit.record(user, "view", "family_history", null, patientId, true, b.name());
        return pedigree(patientId);
    }

    private Pedigree pedigree(UUID patientId) {
        Map<Integer, List<Relative>> by = new TreeMap<>();
        jdbc.sql("select * from family_history_entry where patient_id = ? order by generation, degree, relative").param(patientId)
            .query((rs, i) -> new Relative(rs.getObject("id", UUID.class), rs.getString("relative"), rs.getString("side"),
                rs.getInt("degree"), rs.getInt("generation"), rs.getString("condition"), (Integer) rs.getObject("age_at_diagnosis"),
                (Boolean) rs.getObject("deceased"), rs.getString("note"), rs.getString("source"), rs.getString("verification")))
            .list().forEach(r -> by.computeIfAbsent(r.generation(), k -> new java.util.ArrayList<>()).add(r));
        // the patient's own generation counts, so parents + grandparents = 3 generations (B170)
        int gens = (int) java.util.stream.Stream.concat(by.keySet().stream(), java.util.stream.Stream.of(0)).distinct().count();
        return new Pedigree(by, gens, FAMILY_CAVEAT);
    }

    static int degreeOf(String relative) {
        return switch (relative) {
            case "mother", "father", "sister", "brother", "daughter", "son" -> 1;
            case "maternal-grandmother", "maternal-grandfather", "paternal-grandmother", "paternal-grandfather",
                 "maternal-aunt", "maternal-uncle", "paternal-aunt", "paternal-uncle", "half-sister", "half-brother",
                 "granddaughter", "grandson", "niece", "nephew" -> 2;
            case "maternal-cousin", "paternal-cousin" -> 3;
            default -> throw new IllegalArgumentException("Unknown relative");
        };
    }

    // ---- genetics (A144, B174–B178): restricted -----------------------------------------

    /** Only a treating clinician records genetic results (they come from a lab report). */
    @Transactional
    public Genetic addGenetic(CurrentUser user, UUID patientId, String testName, String origin, String gene, String variant,
                              String classification, String interpretationSource, LocalDate reportedOn) {
        if (access.canWrite(user, patientId).orElse(null) != Basis.TREATMENT_RELATIONSHIP) throw deny(user, "create", "genetic_result", patientId);
        if (classification != null && (interpretationSource == null || interpretationSource.isBlank())) {
            throw new IllegalArgumentException("A classification needs its interpretation source (e.g. ClinVar)");
        }
        UUID id = UUID.randomUUID();
        jdbc.sql("""
                insert into genetics.test_result (id, patient_id, test_name, origin, gene, variant, classification,
                  interpretation_source, reported_on, source, verification, entered_by)
                values (?,?,?,?,?,?,?,?,?,'CLINIC','CLINICIAN_CONFIRMED',?)""")
            .params(id, patientId, testName.strip(), origin, gene, variant, classification, interpretationSource, reportedOn, user.id())
            .update();
        audit.record(user, "create", "genetic_result", id, patientId, true, Basis.TREATMENT_RELATIONSHIP.name());
        return genetics(patientId, null).stream().filter(g -> g.id().equals(id)).findFirst().orElseThrow();
    }

    /**
     * Restricted (B174): the patient, a treating clinician, or a clinician with an explicit "genetics" consent.
     * Family members never see genetic results, whatever else they may see.
     */
    @Transactional(readOnly = true)
    public List<Genetic> genetics(CurrentUser user, UUID patientId, String origin) {
        Basis b = (user.is("caregiver") ? java.util.Optional.<Basis>empty() : access.canRead(user, patientId, "genetics"))
            .orElseThrow(() -> deny(user, "view", "genetic_result", patientId));
        audit.record(user, "view", "genetic_result", null, patientId, true, b.name());
        return genetics(patientId, origin);
    }

    private List<Genetic> genetics(UUID patientId, String origin) {
        return jdbc.sql("""
                select * from genetics.test_result where patient_id = ? and (cast(? as text) is null or origin = ?)
                order by reported_on desc nulls last, created_at desc""")
            .params(patientId, origin, origin)
            .query((rs, i) -> {
                String c = rs.getString("classification");
                return new Genetic(rs.getObject("id", UUID.class), rs.getString("test_name"), rs.getString("origin"),
                    rs.getString("gene"), rs.getString("variant"), c, display(c), rs.getString("interpretation_source"),
                    rs.getObject("reported_on", LocalDate.class), rs.getString("verification"));
            }).list();
    }

    static String display(String classification) {
        if (classification == null) return "Təsnif edilməyib / Not classified";
        return switch (classification) {
            case "pathogenic" -> "Patogen / Pathogenic";
            case "likely-pathogenic" -> "Ehtimalən patogen / Likely pathogenic";
            case "vus" -> "Əhəmiyyəti qeyri-müəyyən (VUS) — patogen sayılmır / Uncertain significance — not treated as pathogenic";
            case "likely-benign" -> "Ehtimalən zərərsiz / Likely benign";
            case "benign" -> "Zərərsiz / Benign";
            default -> throw new IllegalStateException(classification);
        };
    }

    // ---- laboratory (A147–A155, B180–B188) --------------------------------------------------

    /**
     * Lab results come from: a laboratory with "lab-entry" consent (lab-push), the patient after confirming
     * an extracted PDF (pdf-confirmed, B182), or a treating clinician (manual). Values are never altered (A152).
     */
    @Transactional
    public Lab addLab(CurrentUser user, UUID patientId, LabInput in) {
        Basis b = access.canWriteFor(user, patientId, "lab-entry").orElseThrow(() -> deny(user, "create", "lab_result", patientId));
        String entry = user.is("lab") ? "lab-push" : in.entry();
        if (user.is("lab") && !"lab-push".equals(in.entry())) throw new IllegalArgumentException("A laboratory pushes results only");
        if (!user.is("lab") && "lab-push".equals(entry)) throw new IllegalArgumentException("Only a laboratory can push results");
        if ("pdf-confirmed".equals(entry) && !Boolean.TRUE.equals(in.userConfirmed())) {
            throw new IllegalArgumentException("Extracted values must be confirmed by the user before saving");
        }
        if ("manual".equals(entry) && b != Basis.TREATMENT_RELATIONSHIP) throw new IllegalArgumentException("Manual entry is for clinicians");
        if (in.collectedAt().isAfter(OffsetDateTime.now().plusMinutes(5))) throw new IllegalArgumentException("Collection time is in the future");
        boolean known = LabUnits.check(in.testCode(), in.unit());
        if ("amended".equals(in.status())) {
            UUID orig = in.amends();
            if (orig == null || jdbc.sql("select count(*) from lab_result where id = ? and patient_id = ?").params(orig, patientId)
                .query(Integer.class).single() == 0) throw new IllegalArgumentException("An amended result must point at the original");
        }
        String source = user.is("lab") ? "CLINIC" : b == Basis.TREATMENT_RELATIONSHIP ? "CLINIC" : "PATIENT";
        String verification = user.is("lab") ? "SOURCE_VERIFIED" : b == Basis.TREATMENT_RELATIONSHIP ? "CLINICIAN_CONFIRMED" : "UNVERIFIED";
        UUID id = UUID.randomUUID();
        jdbc.sql("""
                insert into lab_result (id, patient_id, test_code, test_name, value_num, value_text, unit, ref_low, ref_high, ref_text,
                  collected_at, reported_at, status, lab_name, entry, amends, source, verification, entered_by)
                values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""")
            .params(id, patientId, in.testCode(), in.testName().strip(), in.valueNum(), in.valueText(), in.unit(), in.refLow(), in.refHigh(),
                in.refText(), in.collectedAt(), in.reportedAt(), in.status(), in.labName().strip(), entry,
                "amended".equals(in.status()) ? in.amends() : null, source, verification, user.id())
            .update();
        audit.record(user, "create", "lab_result", id, patientId, true, b.name());
        if (flags.isEnabled("notifications")) {   // A137: tell the patient a new result is available
            jdbc.sql("select user_id from patient where id = ? and user_id is not null").param(patientId).query(UUID.class).optional()
                .filter(u -> !u.equals(user.id()))
                .ifPresent(u -> notifications.notify(u, patientId, "lab-result", "info", "Yeni analiz nəticəsi: " + in.testName().strip(),
                    "lab_result", id));
        }
        Lab saved = lab(id);
        return known ? saved : withReview(saved);
    }

    /** A148/B184/A155: values over time with the lab's reference range; amended originals are marked. */
    @Transactional(readOnly = true)
    public List<Lab> labs(CurrentUser user, UUID patientId, String code) {
        Basis b = access.canRead(user, patientId, "labs").orElseThrow(() -> deny(user, "view", "lab_result", patientId));
        audit.record(user, "view", "lab_result", null, patientId, true, b.name());
        return jdbc.sql("""
                select * from lab_result where patient_id = ? and (cast(? as text) is null or test_code = ?)
                order by test_code, collected_at, created_at""")
            .params(patientId, code, code).query(this::labRow).list()
            .stream().map(l -> LabUnits.UNITS.containsKey(l.testCode()) ? l : withReview(l)).toList();
    }

    private Lab lab(UUID id) {
        return jdbc.sql("select * from lab_result where id = ?").param(id).query(this::labRow).single();
    }

    private Lab labRow(ResultSet rs, int i) throws SQLException {
        BigDecimal v = rs.getBigDecimal("value_num"), lo = rs.getBigDecimal("ref_low"), hi = rs.getBigDecimal("ref_high");
        String flag = v == null || (lo == null && hi == null) ? "no-range"
            : lo != null && v.compareTo(lo) < 0 ? "below-range" : hi != null && v.compareTo(hi) > 0 ? "above-range" : "in-range";
        return new Lab(rs.getObject("id", UUID.class), rs.getString("test_code"), rs.getString("test_name"), v, rs.getString("value_text"),
            rs.getString("unit"), lo, hi, rs.getString("ref_text"), rs.getObject("collected_at", OffsetDateTime.class),
            rs.getObject("reported_at", OffsetDateTime.class), rs.getString("status"), rs.getString("lab_name"), rs.getString("entry"),
            rs.getObject("amends", UUID.class), rs.getString("source"), rs.getString("verification"), flag, false);
    }

    private static Lab withReview(Lab l) {
        return new Lab(l.id(), l.testCode(), l.testName(), l.valueNum(), l.valueText(), l.unit(), l.refLow(), l.refHigh(), l.refText(),
            l.collectedAt(), l.reportedAt(), l.status(), l.labName(), l.entry(), l.amends(), l.source(), l.verification(), l.rangeFlag(), true);
    }

    private NotFoundException deny(CurrentUser user, String action, String type, UUID patientId) {
        audit.record(user, action, type, null, patientId, false, null);
        return new NotFoundException();
    }
}
