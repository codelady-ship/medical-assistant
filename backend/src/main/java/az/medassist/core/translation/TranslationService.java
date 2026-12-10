package az.medassist.core.translation;

import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.web.ConflictException;
import az.medassist.core.web.NotFoundException;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * #23 medical translation pipeline (B288–B290): terminology extraction against a reviewed glossary,
 * a human translation, then validation by a DIFFERENT clinician. Until validated, readers get the
 * original only. No machine translation runs here. Translated evidence is never auto-applied: every
 * report carries the target country's local-applicability rule (B284, B290).
 */
@Service
public class TranslationService {

    public record Term(String en, String az) {}
    public record Report(UUID id, String status, String country, String sourceLang, String targetLang, String original,
                         String translation, List<String> terms, List<String> terminologyWarnings, SourceRef source,
                         String countryRule, String localApplicability, OffsetDateTime validatedAt) {}
    public record SourceRef(String publisher, String title, String url, String publishedOn) {}

    /** Seed glossary (EN↔AZ) — needs review by a medical terminologist before clinical use. */
    static final List<Term> GLOSSARY = List.of(new Term("dialysis", "dializ"), new Term("kidney", "böyrək"),
        new Term("blood pressure", "qan təzyiqi"), new Term("guideline", "klinik tövsiyə"), new Term("screening", "skrininq"),
        new Term("risk", "risk"), new Term("breast cancer", "süd vəzi xərçəngi"), new Term("diabetes", "diabet"),
        new Term("hypertension", "hipertoniya"), new Term("genetic counselling", "genetik məsləhət"));

    /** B290: country rules shown with every report. Content is a process rule, not clinical advice. */
    static final Map<String, String> COUNTRY_RULES = Map.of(
        "AZ", "Azərbaycan: yerli klinik protokollar və dərman mövcudluğu yoxlanmadan tətbiq edilmir. / Azerbaijan: not applied before local clinical protocols and drug availability are checked.",
        "DE", "Germany: report in German; national guidelines and local formulary must be checked by the treating clinician.",
        "GB", "United Kingdom: report in English; national guidance and local formulary must be checked by the treating clinician.",
        "TR", "Türkiye: report in Turkish; national guidelines and local formulary must be checked by the treating clinician.");
    static final Map<String, String> COUNTRY_LANG = Map.of("AZ", "az", "DE", "de", "GB", "en", "TR", "tr");

    private final JdbcClient jdbc;
    private final AuditLog audit;

    public TranslationService(JdbcClient jdbc, AuditLog audit) {
        this.jdbc = jdbc;
        this.audit = audit;
    }

    /** B288 step 1: glossary terms found in the source; warnings when a term's counterpart is missing. */
    static List<String>[] terminology(String sourceLang, String targetLang, String source, String translation) {
        boolean pair = Set.of(sourceLang, targetLang).equals(Set.of("az", "en"));
        List<String> found = new ArrayList<>(), warn = new ArrayList<>();
        String s = source.toLowerCase(Locale.ROOT), t = translation.toLowerCase(Locale.ROOT);
        for (Term term : GLOSSARY) {
            String from = "az".equals(sourceLang) ? term.az() : term.en(), to = "az".equals(sourceLang) ? term.en() : term.az();
            if (s.contains(from)) {
                found.add(term.en() + " ↔ " + term.az());
                if (pair && !t.contains(to)) warn.add("'" + from + "' → expected '" + to + "'");
            }
        }
        @SuppressWarnings("unchecked") List<String>[] out = new List[] {found, warn};
        return out;
    }

    @Transactional
    public Report draft(CurrentUser user, UUID evidenceId, String sourceLang, String targetLang, String country,
                        String sourceText, String translatedText) {
        if (!user.is("doctor")) throw new NotFoundException();
        String expected = COUNTRY_LANG.get(country);
        if (expected == null) throw new IllegalArgumentException("Country has no configured language rules");
        if (!expected.equals(targetLang)) throw new IllegalArgumentException("Target language for " + country + " must be " + expected);
        if (sourceLang.equals(targetLang)) throw new IllegalArgumentException("Source and target language are the same");
        if (evidenceId != null && jdbc.sql("select count(*) from evidence_source where id = ?").param(evidenceId).query(Integer.class).single() == 0) {
            throw new IllegalArgumentException("Unknown evidence source");
        }
        List<String> terms = terminology(sourceLang, targetLang, sourceText, translatedText)[0];
        UUID id = UUID.randomUUID();
        jdbc.sql("""
                insert into medical_translation (id, evidence_id, source_lang, target_lang, country, source_text, translated_text, terms, translated_by)
                values (?,?,?,?,?,?,?,?,?)""")
            .params(id, evidenceId, sourceLang, targetLang, country, sourceText, translatedText, terms.toArray(String[]::new), user.id()).update();
        audit.record(user, "translation-draft", "medical_translation", id, null, true, "CLINICAL");
        return report(user, id);
    }

    /** B288 step 3: expert validation by a clinician who did not translate it. */
    @Transactional
    public Report validate(CurrentUser user, UUID id, boolean approve) {
        if (!user.is("doctor")) throw new NotFoundException();
        UUID translator = jdbc.sql("select translated_by from medical_translation where id = ?").param(id).query(UUID.class).optional()
            .orElseThrow(NotFoundException::new);
        if (translator.equals(user.id())) throw new ConflictException("The translator cannot validate their own translation");
        int n = jdbc.sql("update medical_translation set status = ?, validated_by = ?, validated_at = now() where id = ? and status = 'draft'")
            .params(approve ? "validated" : "rejected", user.id(), id).update();
        if (n == 0) throw new ConflictException("Already reviewed");
        audit.record(user, approve ? "translation-validate" : "translation-reject", "medical_translation", id, null, true, "CLINICAL");
        return report(user, id);
    }

    /** B289: original + validated translation + source. Unvalidated drafts are visible to clinicians only. */
    public Report report(CurrentUser user, UUID id) {
        Report r = jdbc.sql("""
                select t.id, t.status, t.country, t.source_lang, t.target_lang, t.source_text, t.translated_text, t.terms, t.validated_at,
                  e.publisher, e.title, e.url, e.published_on
                from medical_translation t left join evidence_source e on e.id = t.evidence_id where t.id = ?""").param(id)
            .query((rs, i) -> {
                String status = rs.getString(2), src = rs.getString(6), tr = rs.getString(7);
                boolean show = "validated".equals(status) || user.is("doctor");
                List<String> warnings = terminology(rs.getString(4), rs.getString(5), src, tr)[1];
                SourceRef ref = rs.getString(10) == null ? null
                    : new SourceRef(rs.getString(10), rs.getString(11), rs.getString(12), String.valueOf(rs.getDate(13)));
                return new Report(rs.getObject(1, UUID.class), status, rs.getString(3), rs.getString(4), rs.getString(5), src,
                    show && !"rejected".equals(status) ? tr : null, List.of((String[]) rs.getArray(8).getArray()),
                    user.is("doctor") ? warnings : List.of(), ref, COUNTRY_RULES.get(rs.getString(3)),
                    "Tərcümə olunmuş sübut avtomatik tətbiq edilmir. / Translated evidence is never applied automatically.",
                    rs.getObject(9, OffsetDateTime.class));
            }).optional().orElseThrow(NotFoundException::new);
        if (!"validated".equals(r.status()) && !user.is("doctor")) throw new NotFoundException();
        return r;
    }
}
