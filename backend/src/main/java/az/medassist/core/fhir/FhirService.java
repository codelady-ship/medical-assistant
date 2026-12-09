package az.medassist.core.fhir;

import az.medassist.core.access.AccessPolicy;
import az.medassist.core.access.AccessPolicy.Basis;
import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.web.NotFoundException;
import com.fasterxml.jackson.databind.JsonNode;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * #13 FHIR R4 adapter boundary (A207–A210, A213, B212). Export: a collection Bundle of Patient,
 * Observation, AllergyIntolerance, MedicationRequest and Consent — the FIN is NEVER exported, only the
 * internal id. Import: Observation entries from a SANDBOX adapter only, each checked for the patient
 * link, a known LOINC code, the expected UCUM unit and a non-future time; re-imports are de-duplicated by
 * external reference; every sync (counts and errors) is logged append-only. Imported values are marked
 * UNVERIFIED and for review — a sandbox can never be a verified source. Mapping table: docs/FHIR-MAPPING.md.
 */
@Service
public class FhirService {

    /** internal code → (LOINC, display, UCUM unit, internal unit) */
    record Code(String loinc, String display, String ucum, String unit) {}
    static final Map<String, Code> CODES = Map.of(
        "systolic-bp", new Code("8480-6", "Systolic blood pressure", "mm[Hg]", "mmHg"),
        "diastolic-bp", new Code("8462-4", "Diastolic blood pressure", "mm[Hg]", "mmHg"),
        "heart-rate", new Code("8867-4", "Heart rate", "/min", "/min"),
        "body-weight", new Code("29463-7", "Body weight", "kg", "kg"),
        "body-temperature", new Code("8310-5", "Body temperature", "Cel", "Cel"),
        "blood-glucose", new Code("15074-8", "Glucose [Moles/volume] in Blood", "mmol/L", "mmol/L"));

    public record ImportResult(UUID syncId, String adapter, String mode, int imported, int duplicates, int rejected, List<String> errors) {}

    static final int MAX_ENTRIES = 500;

    private final JdbcClient jdbc;
    private final AccessPolicy access;
    private final AuditLog audit;
    private final IntegrationRegistry registry;

    public FhirService(JdbcClient jdbc, AccessPolicy access, AuditLog audit, IntegrationRegistry registry) {
        this.jdbc = jdbc;
        this.access = access;
        this.audit = audit;
        this.registry = registry;
    }

    // ---- export ---------------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public Map<String, Object> export(CurrentUser user, UUID patientId) {
        Basis b = access.canRead(user, patientId, "summary").filter(x -> x == Basis.SELF || x == Basis.TREATMENT_RELATIONSHIP)
            .orElseThrow(() -> {
                audit.record(user, "fhir-export", "patient", patientId, patientId, false, "NONE");
                return new NotFoundException();
            });
        List<Map<String, Object>> entries = new ArrayList<>();
        jdbc.sql("select id, display_name, birth_year, sex from patient where id = ?").param(patientId).query(rs -> {
            Map<String, Object> p = obj("resourceType", "Patient", "id", rs.getString("id"),
                "name", List.of(Map.of("text", rs.getString("display_name"))));
            String sex = rs.getString("sex");
            if (sex != null) p.put("gender", switch (sex) { case "F" -> "female"; case "M" -> "male"; default -> "other"; });
            int by = rs.getInt("birth_year");
            if (!rs.wasNull()) p.put("birthDate", String.valueOf(by));
            entries.add(entry(p));
        });
        String subject = "Patient/" + patientId;
        jdbc.sql("""
                select id, code, value_num, unit, effective_at, verification from observation
                where patient_id = ? and value_num is not null order by effective_at""").param(patientId).query(rs -> {
            Code c = CODES.get(rs.getString("code"));
            Map<String, Object> code = obj("text", rs.getString("code"));
            if (c != null) code.put("coding", List.of(Map.of("system", "http://loinc.org", "code", c.loinc(), "display", c.display())));
            Map<String, Object> qty = obj("value", rs.getBigDecimal("value_num"), "unit", rs.getString("unit"));
            if (c != null) { qty.put("system", "http://unitsofmeasure.org"); qty.put("code", c.ucum()); }
            entries.add(entry(obj("resourceType", "Observation", "id", rs.getString("id"),
                "status", "UNVERIFIED".equals(rs.getString("verification")) ? "preliminary" : "final",
                "code", code, "subject", Map.of("reference", subject),
                "effectiveDateTime", rs.getObject("effective_at", OffsetDateTime.class).toString(), "valueQuantity", qty)));
        });
        jdbc.sql("select id, substance, reaction, verification from allergy_intolerance where patient_id = ? and kind = 'allergy'")
            .param(patientId).query(rs -> {
                Map<String, Object> a = obj("resourceType", "AllergyIntolerance", "id", rs.getString("id"),
                    "code", Map.of("text", rs.getString("substance")), "patient", Map.of("reference", subject),
                    "verificationStatus", Map.of("coding", List.of(Map.of(
                        "system", "http://terminology.hl7.org/CodeSystem/allergyintolerance-verification",
                        "code", "UNVERIFIED".equals(rs.getString("verification")) ? "unconfirmed" : "confirmed"))));
                if (rs.getString("reaction") != null) a.put("reaction", List.of(Map.of("manifestation", List.of(Map.of("text", rs.getString("reaction"))))));
                entries.add(entry(a));
            });
        jdbc.sql("""
                select id, prescriber_id, drug, active_ingredient, dose, regimen, duration_days, quantity, refills, valid_until, status, approved_at
                from prescription where patient_id = ? and status <> 'draft' order by approved_at""").param(patientId).query(rs -> { entries.add(entry(obj(
            "resourceType", "MedicationRequest", "id", rs.getString("id"),
            "status", "approved".equals(rs.getString("status")) ? "active" : "revoked", "intent", "order",
            "medicationCodeableConcept", Map.of("text", rs.getString("drug") + " (" + rs.getString("active_ingredient") + ")"),
            "subject", Map.of("reference", subject), "requester", Map.of("reference", "Practitioner/" + rs.getString("prescriber_id")),
            "authoredOn", rs.getObject("approved_at", OffsetDateTime.class).toString(),
            "dosageInstruction", List.of(Map.of("text", rs.getString("dose") + ", " + rs.getString("regimen"))),
            "dispenseRequest", Map.of("quantity", Map.of("value", rs.getInt("quantity")), "numberOfRepeatsAllowed", rs.getInt("refills"),
                "validityPeriod", Map.of("end", rs.getObject("valid_until", LocalDate.class).toString()),
                "expectedSupplyDuration", Map.of("value", rs.getInt("duration_days"), "unit", "d", "system", "http://unitsofmeasure.org", "code", "d"))))); });
        jdbc.sql("""
                select c.id, c.grantee_id, u.role, c.scopes, c.purpose, c.expires_at from consent c join app_user u on u.id = c.grantee_id
                where c.patient_id = ? and c.revoked_at is null and c.expires_at > now()""").param(patientId).query(rs -> { entries.add(entry(obj(
            "resourceType", "Consent", "id", rs.getString("id"), "status", "active",
            "scope", Map.of("coding", List.of(Map.of("system", "http://terminology.hl7.org/CodeSystem/consentscope", "code", "patient-privacy"))),
            "category", List.of(Map.of("text", rs.getString("purpose"))), "patient", Map.of("reference", subject),
            "provision", Map.of("type", "permit",
                "period", Map.of("end", rs.getObject("expires_at", OffsetDateTime.class).toString()),
                "actor", List.of(Map.of("reference", Map.of("reference", ("doctor".equals(rs.getString("role")) || "psychologist".equals(rs.getString("role"))
                    ? "Practitioner/" : "RelatedPerson/") + rs.getString("grantee_id")))),
                "action", List.of(Map.of("text", String.join(",", (String[]) rs.getArray("scopes").getArray()))))))); });
        audit.record(user, "fhir-export", "patient", patientId, patientId, true, b.name());
        return obj("resourceType", "Bundle", "type", "collection", "timestamp", OffsetDateTime.now().toString(),
            "meta", Map.of("tag", List.of(Map.of("system", "urn:medassist:data-mode", "code", "synthetic"))), "entry", entries);
    }

    // ---- import (sandbox only) ------------------------------------------------------------------

    @Transactional
    public ImportResult importBundle(CurrentUser user, String adapter, UUID patientId, JsonNode bundle) {
        IntegrationRegistry.Adapter a = registry.require(adapter, "Observation");
        Basis b = access.canWrite(user, patientId).orElseThrow(() -> {
            audit.record(user, "fhir-import", "patient", patientId, patientId, false, "NONE");
            return new NotFoundException();
        });
        if (bundle == null || !"Bundle".equals(bundle.path("resourceType").asText())) throw new IllegalArgumentException("Expected a FHIR Bundle");
        JsonNode list = bundle.path("entry");
        if (!list.isArray() || list.isEmpty()) throw new IllegalArgumentException("Bundle has no entries");
        if (list.size() > MAX_ENTRIES) throw new IllegalArgumentException("At most " + MAX_ENTRIES + " entries per import");
        int imported = 0, dup = 0;
        List<String> errors = new ArrayList<>();
        for (int i = 0; i < list.size(); i++) {
            JsonNode r = list.get(i).path("resource");
            Optional<String> problem = check(r, patientId);
            if (problem.isPresent()) { errors.add("entry " + i + ": " + problem.get()); continue; }
            String localCode = CODES.entrySet().stream()
                .filter(e -> e.getValue().loinc().equals(r.path("code").path("coding").get(0).path("code").asText())).findFirst().orElseThrow().getKey();
            Code c = CODES.get(localCode);
            String ref = a.key() + ":" + (r.hasNonNull("id") ? r.get("id").asText() : list.get(i).path("fullUrl").asText());
            int n = jdbc.sql("""
                    insert into observation (id, patient_id, category, code, value_num, unit, effective_at, source, verification,
                      needs_review, review_reason, entered_by, external_ref)
                    values (?,?,'vital',?,?,?,?,'GOVERNMENT','UNVERIFIED',true,?,?,?)
                    on conflict (patient_id, external_ref) where external_ref is not null do nothing""")
                .params(UUID.randomUUID(), patientId, localCode, r.path("valueQuantity").path("value").decimalValue(), c.unit(),
                    OffsetDateTime.parse(r.path("effectiveDateTime").asText()), "imported via " + a.key() + " sandbox adapter", user.id(), ref)
                .update();
            if (n == 1) imported++; else dup++;
        }
        UUID syncId = UUID.randomUUID();
        jdbc.sql("""
                insert into integration_sync (id, adapter, mode, patient_id, actor_id, imported, duplicates, rejected, errors)
                values (?,?,'sandbox',?,?,?,?,?,?)""")
            .params(syncId, a.key(), patientId, user.id(), imported, dup, errors.size(), errors.toArray(String[]::new)).update();
        audit.record(user, "fhir-import", "integration_sync", syncId, patientId, true, b.name() + "|" + a.key());
        return new ImportResult(syncId, a.key(), "sandbox", imported, dup, errors.size(), errors);
    }

    /** Returns the reason an entry is rejected, if any. Never echoes values back. */
    static Optional<String> check(JsonNode r, UUID patientId) {
        if (!"Observation".equals(r.path("resourceType").asText())) return Optional.of("unsupported resourceType");
        if (!("Patient/" + patientId).equals(r.path("subject").path("reference").asText())) return Optional.of("patient link does not match");
        JsonNode coding = r.path("code").path("coding");
        if (!coding.isArray() || coding.isEmpty() || !"http://loinc.org".equals(coding.get(0).path("system").asText())) return Optional.of("LOINC code required");
        String loinc = coding.get(0).path("code").asText();
        Code c = CODES.values().stream().filter(x -> x.loinc().equals(loinc)).findFirst().orElse(null);
        if (c == null) return Optional.of("unmapped LOINC code");
        JsonNode q = r.path("valueQuantity");
        if (!q.path("value").isNumber()) return Optional.of("numeric valueQuantity required");
        if (!c.ucum().equals(q.path("code").asText())) return Optional.of("unexpected unit");
        if (q.path("value").decimalValue().compareTo(BigDecimal.ZERO) < 0) return Optional.of("negative value");
        try {
            OffsetDateTime t = OffsetDateTime.parse(r.path("effectiveDateTime").asText());
            if (t.isAfter(OffsetDateTime.now().plusMinutes(5))) return Optional.of("effectiveDateTime in the future");
        } catch (DateTimeParseException e) {
            return Optional.of("effectiveDateTime with offset required");
        }
        return Optional.empty();
    }

    private static Map<String, Object> entry(Map<String, Object> resource) {
        return obj("fullUrl", "urn:uuid:" + resource.get("id"), "resource", resource);
    }

    private static Map<String, Object> obj(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }
}
