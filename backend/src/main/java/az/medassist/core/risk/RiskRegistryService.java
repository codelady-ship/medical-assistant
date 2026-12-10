package az.medassist.core.risk;

import az.medassist.core.access.AccessPolicy;
import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.web.ConflictException;
import az.medassist.core.web.NotFoundException;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * #19 model & evidence registry. The registry stores what a model is, who leads it, its licence and
 * its validation evidence. It does NOT compute anyone's risk: an assessment request always returns 409
 * until a model is clinically approved, licence-confirmed, enabled and has a validated implementation
 * (B258, B267) — none is in this MVP. Approval needs a named clinical lead, a confirmed licence, at
 * least one validation run and an approver other than the registrant (B265, A288).
 */
@Service
public class RiskRegistryService {

    public record Model(String key, String disease, String name, String version, String outputKind, String sourceRef,
                        String licenseStatus, String dataRequirements, String limitations, String population, String status,
                        String clinicalLead, boolean enabled, int validations) {}
    public record Validation(UUID id, String modelKey, String cohortLabel, ValidationMetrics.Metrics overall,
                             Map<String, ValidationMetrics.Metrics> subgroups, OffsetDateTime at) {}
    public record Evidence(UUID id, String publisher, String title, String url, LocalDate publishedOn, String studyType,
                           String evidenceLevel, String disease, String population, String license, String lang, LocalDate lastReviewed) {}

    static final Set<String> LICENSE = Set.of("unconfirmed", "confirmed", "not-permitted");
    /** B278: study type → evidence level shown to clinicians. */
    static final Map<String, String> LEVEL = Map.of("systematic-review", "1 — systematic review / meta-analysis",
        "guideline", "2 — clinical guideline", "primary-study", "3 — primary study", "expert-opinion", "4 — expert opinion");

    private final JdbcClient jdbc;
    private final AccessPolicy access;
    private final AuditLog audit;
    private final ObjectMapper json;

    public RiskRegistryService(JdbcClient jdbc, AccessPolicy access, AuditLog audit, ObjectMapper json) {
        this.jdbc = jdbc;
        this.access = access;
        this.audit = audit;
        this.json = json;
    }

    private static void requireStaff(CurrentUser u) {
        if (!(u.is("doctor") || u.is("admin") || u.is("researcher"))) throw new NotFoundException();
    }

    public List<Model> models(CurrentUser user) {
        requireStaff(user);
        return jdbc.sql(MODEL_SQL + " order by m.disease, m.model_key").query((rs, i) -> model(rs)).list();
    }

    @Transactional
    public Model governance(CurrentUser admin, String key, String clinicalLead, String licenseStatus) {
        if (!admin.is("admin")) throw new NotFoundException();
        if (!LICENSE.contains(licenseStatus)) throw new IllegalArgumentException("Unknown licence status");
        Model m = model(key);
        if ("approved".equals(m.status())) throw new ConflictException("Approved models change only through a new version (PCCP)");
        jdbc.sql("update risk_model set clinical_lead = ?, license_status = ?, registered_by = coalesce(registered_by, ?) where model_key = ?")
            .params(clinicalLead.strip(), licenseStatus, admin.id(), key).update();
        audit.record(admin, "risk-model-governance", "risk_model", null, null, true, "ADMIN|" + key);
        return model(key);
    }

    @Transactional
    public Validation validate(CurrentUser user, String key, String cohortLabel, double threshold, List<ValidationMetrics.Row> rows) {
        if (!(user.is("researcher") || user.is("admin"))) throw new NotFoundException();
        Model m = model(key);
        if ("retired".equals(m.status())) throw new ConflictException("Model is retired");
        ValidationMetrics.Metrics overall = ValidationMetrics.compute(rows, threshold);
        Map<String, ValidationMetrics.Metrics> sub = ValidationMetrics.bySubgroup(rows, threshold);
        UUID id = UUID.randomUUID();
        jdbc.sql("""
                insert into risk_model_validation (id, model_id, cohort_label, n, metrics, subgroups, created_by)
                select ?, id, ?, ?, ?::jsonb, ?::jsonb, ? from risk_model where model_key = ?""")
            .params(id, cohortLabel.strip(), rows.size(), write(overall), write(sub), user.id(), key).update();
        jdbc.sql("update risk_model set status = 'validating' where model_key = ? and status = 'registered'").param(key).update();
        audit.record(user, "risk-model-validate", "risk_model", id, null, true, "RESEARCH|" + key);
        return new Validation(id, key, cohortLabel.strip(), overall, sub, OffsetDateTime.now());
    }

    @Transactional
    public Model approve(CurrentUser admin, String key) {
        if (!admin.is("admin")) throw new NotFoundException();
        Model m = model(key);
        if (!"validating".equals(m.status())) throw new ConflictException("A model needs at least one validation run before approval");
        if (m.clinicalLead() == null || m.clinicalLead().isBlank()) throw new ConflictException("A named clinical lead is required");
        if (!"confirmed".equals(m.licenseStatus())) throw new ConflictException("Licence is not confirmed");
        UUID registrant = jdbc.sql("select registered_by from risk_model where model_key = ?").param(key).query(UUID.class).optional().orElse(null);
        if (admin.id().equals(registrant)) throw new ConflictException("The registrant cannot approve their own model");
        jdbc.sql("update risk_model set status = 'approved', approved_by = ?, approved_at = now() where model_key = ?").params(admin.id(), key).update();
        audit.record(admin, "risk-model-approve", "risk_model", null, null, true, "ADMIN|" + key);
        return model(key);
    }

    /** B258/B267/A283: no percentage is ever produced by an unapproved or unimplemented model. */
    public void assess(CurrentUser user, UUID patientId, String key) {
        if (!user.is("doctor") || access.canRead(user, patientId, "summary").isEmpty()) {
            audit.record(user, "risk-assess", "patient", null, patientId, false, null);
            throw new NotFoundException();
        }
        Model m = model(key);
        audit.record(user, "risk-assess", "patient", null, patientId, false, "NOT-AVAILABLE|" + key);
        if (!m.enabled()) {
            throw new ConflictException("Model '" + key + "' is " + m.status()
                + " and not clinically approved for this population; no risk is shown");
        }
        throw new ConflictException("No validated implementation of '" + key + "' is deployed; no risk is shown");
    }

    public List<Evidence> evidence(CurrentUser user, String disease) {
        requireStaff(user);
        return jdbc.sql("""
                select id, publisher, title, url, published_on, study_type, disease, population, license, lang, last_reviewed
                from evidence_source where (?::text is null or disease = ?) order by published_on desc limit 200""")
            .params(disease, disease).query((rs, i) -> evidence(rs)).list();
    }

    @Transactional
    public Evidence addEvidence(CurrentUser admin, String publisher, String title, String url, LocalDate publishedOn, String studyType,
                                String disease, String population, String license, String lang) {
        if (!admin.is("admin")) throw new NotFoundException();
        if (!LEVEL.containsKey(studyType)) throw new IllegalArgumentException("Unknown study type");
        if (publishedOn.isAfter(LocalDate.now())) throw new IllegalArgumentException("Publication date is in the future");
        String domain = jdbc.sql("select domain from trusted_publisher where code = ?").param(publisher).query(String.class).optional()
            .orElseThrow(() -> new IllegalArgumentException("Publisher is not in the trusted catalogue"));
        URI uri;
        try { uri = URI.create(url.strip()); } catch (IllegalArgumentException e) { throw new IllegalArgumentException("Invalid URL"); }
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
        if (!"https".equals(uri.getScheme()) || !(host.equals(domain) || host.endsWith("." + domain))) {
            throw new IllegalArgumentException("URL must be https on the publisher's domain " + domain);
        }
        UUID id = UUID.randomUUID();
        jdbc.sql("""
                insert into evidence_source (id, publisher, title, url, published_on, study_type, disease, population, license, lang, added_by)
                values (?,?,?,?,?,?,?,?,?,?,?)""")
            .params(id, publisher, title.strip(), uri.toString(), publishedOn, studyType, disease, population.strip(), license.strip(), lang, admin.id()).update();
        audit.record(admin, "evidence-add", "evidence_source", id, null, true, "ADMIN");
        return jdbc.sql("""
                select id, publisher, title, url, published_on, study_type, disease, population, license, lang, last_reviewed
                from evidence_source where id = ?""").param(id).query((rs, i) -> evidence(rs)).single();
    }

    // ---------- helpers ----------

    private static final String MODEL_SQL = """
            select m.model_key, m.disease, m.name, m.version, m.output_kind, m.source_ref, m.license_status, m.data_requirements,
              m.limitations, m.population, m.status, m.clinical_lead, m.enabled,
              (select count(*) from risk_model_validation v where v.model_id = m.id) as validations
            from risk_model m""";

    private Model model(String key) {
        return jdbc.sql(MODEL_SQL + " where m.model_key = ?").param(key).query((rs, i) -> model(rs)).optional()
            .orElseThrow(NotFoundException::new);
    }

    private static Model model(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new Model(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5), rs.getString(6),
            rs.getString(7), rs.getString(8), rs.getString(9), rs.getString(10), rs.getString(11), rs.getString(12),
            rs.getBoolean(13), rs.getInt(14));
    }

    private static Evidence evidence(java.sql.ResultSet rs) throws java.sql.SQLException {
        String type = rs.getString(6);
        return new Evidence(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4),
            rs.getObject(5, LocalDate.class), type, LEVEL.get(type), rs.getString(7), rs.getString(8), rs.getString(9),
            rs.getString(10), rs.getObject(11, LocalDate.class));
    }

    private String write(Object o) {
        try { return json.writeValueAsString(o); } catch (JsonProcessingException e) { throw new IllegalStateException(e); }
    }
}
