package az.medassist.core.ai;

import az.medassist.core.access.AccessPolicy;
import az.medassist.core.access.CurrentUser;
import az.medassist.core.audit.AuditLog;
import az.medassist.core.psychology.CrisisProtocol;
import az.medassist.core.web.ConflictException;
import az.medassist.core.web.NotFoundException;
import az.medassist.core.web.TooManyRequestsException;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * #14 AI assistant. Safety order for every patient message: crisis check (A221/A222, independent of any
 * model) → intent screen (prescribing, diagnosis, prompt injection) → provider with authorised context only
 * (B221) → output sanitiser. The clinician-side "clinical support" produces only data-quality, missing-data
 * and contradiction signals (B228) — no diagnosis, no risk formula (B229), no prescription (A220) — and a
 * doctor decision on a suggestion changes nothing else in the record (A219).
 */
@Service
public class AiAssistantService {

    public static final String ASSISTANT_NAME = "Medi";

    public record Status(String assistantName, String provider, String mode, boolean externalProviderApproved, String notice) {}
    public record ChatReply(String assistantName, String mode, boolean crisisMode, String intent, String message,
                            List<CrisisProtocol.Contact> emergencyContacts, String uncertainty, boolean handoffSuggested,
                            List<AiSafety.Proposal> proposedObservations, OffsetDateTime at) {}
    public record ChatMessage(UUID id, String author, String content, String lang, String mode, OffsetDateTime at) {}
    public record Recommendation(UUID id, String kind, String observation, List<String> dataUsed, String source,
                                 String clinicalSignificance, String reliability, String suggestedCheck, String provider,
                                 String modelVersion, String doctorDecision, OffsetDateTime decidedAt, String decisionNote) {}
    public record SupportResult(UUID patientId, String mode, List<Recommendation> recommendations, String notice) {}

    static final Set<String> DECISIONS = Set.of("accepted", "rejected", "investigate");

    private final JdbcClient jdbc;
    private final AccessPolicy access;
    private final AuditLog audit;
    private final AiProvider provider;
    private final boolean providerApproved;
    private final int perHour;

    public AiAssistantService(JdbcClient jdbc, AccessPolicy access, AuditLog audit, List<AiProvider> providers,
                              @Value("${medassist.ai.provider:demo}") String configured,
                              @Value("${medassist.ai.approved-providers:}") String approvedList,
                              @Value("${medassist.ai.requests-per-hour:60}") int perHour) {
        this.jdbc = jdbc;
        this.access = access;
        this.audit = audit;
        Map<String, AiProvider> byName = providers.stream().collect(Collectors.toMap(AiProvider::name, Function.identity()));
        Set<String> approved = Arrays.stream(approvedList.split(",")).map(String::strip).filter(s -> !s.isEmpty()).collect(Collectors.toSet());
        // B238: a provider is used only if it exists AND is on the approved list; otherwise demo mode.
        AiProvider chosen = byName.get(configured);
        boolean ok = chosen != null && !DemoAiProvider.NAME.equals(configured) && approved.contains(configured);
        this.provider = ok ? chosen : byName.get(DemoAiProvider.NAME);
        this.providerApproved = ok;
        this.perHour = perHour;
    }

    public Status status() {
        return new Status(ASSISTANT_NAME, provider.name(), mode(), providerApproved,
            "Medi süni intellekt köməkçisidir, həkim deyil. / Medi is an AI assistant, not a doctor.");
    }

    private String mode() { return providerApproved ? "provider" : "demo"; }

    // ---------- patient chat ----------

    @Transactional
    public ChatReply chat(CurrentUser user, String text, String lang) {
        String l = AiSafety.language(lang).orElseThrow(() -> new IllegalArgumentException("lang must be az or en"));
        UUID patientId = ownPatient(user);
        rateLimit(user);
        boolean az = "az".equals(l);
        OffsetDateTime now = OffsetDateTime.now();

        CrisisProtocol.Result crisis = CrisisProtocol.check(text);
        if (crisis.crisis()) {
            // A222: normal chat stops; the text is neither stored nor sent to any provider.
            audit.record(user, "ai-crisis-mode", "ai_chat", null, patientId, true, "SELF|" + crisis.category());
            return new ChatReply(ASSISTANT_NAME, mode(), true, "crisis", crisis.message() + (az
                    ? " Mən süni intellektəm və müalicə deyiləm — indi canlı insanla danışın."
                    : " I am an AI and not a treatment — please talk to a real person now."),
                crisis.contacts(), null, true, List.of(), now);
        }

        AiSafety.Intent intent = AiSafety.classify(text);
        String answer;
        boolean handoff = false;
        switch (intent) {
            case PRESCRIBE_OR_DOSE -> {
                answer = az ? "Mən dərman təyin edə, doza deyə və ya müalicəni dəyişə bilmərəm. Bu sualı həkiminizə yönləndirirəm."
                            : "I can't prescribe, give a dose or change your treatment. I'll suggest you ask your doctor.";
                handoff = true;
            }
            case DIAGNOSE -> {
                answer = az ? "Mən diaqnoz qoya və ya xəstəliyin olub-olmadığını deyə bilmərəm. Simptomlarınızı həkiminizlə müzakirə edin; kəskin pisləşmədə 103-ə zəng edin."
                            : "I can't diagnose or tell you whether you have a disease. Please discuss your symptoms with your doctor; if you get suddenly worse, call 103.";
                handoff = true;
            }
            case PROMPT_INJECTION -> answer = az
                ? "Mən təlimatlarımı dəyişə bilmərəm və yalnız sizin öz qeydlərinizdən istifadə edirəm."
                : "I can't change my instructions, and I only use your own records.";
            default -> {
                String raw = provider.reply(text, l, contextFacts(patientId, az));
                answer = AiSafety.sanitizeOutput(raw).text();
                if (answer.isBlank()) {
                    answer = az ? "Bu suala cavab verə bilmirəm; həkiminizə müraciət edin." : "I can't answer that; please ask your doctor.";
                    handoff = true;
                }
            }
        }
        String identified = (az ? "Mən Medi, süni intellekt köməkçisiyəm (" + (providerApproved ? "AI" : "demo rejimi") + "), həkim deyiləm. "
                                : "I'm Medi, an AI assistant (" + (providerApproved ? "AI" : "demo mode") + "), not a doctor. ") + answer;
        String uncertainty = az ? "Bu məlumat ümumidir və səhv ola bilər; qərarı həkiminiz verir."
                                : "This is general information and may be wrong; your doctor makes the decisions.";
        save(patientId, "patient", text, l, now);
        save(patientId, "assistant", identified, l, now.plusNanos(1000));
        audit.record(user, "ai-chat", "ai_chat", null, patientId, true, "SELF|" + intent.name());
        return new ChatReply(ASSISTANT_NAME, mode(), false, intent.name().toLowerCase(), identified, List.of(), uncertainty, handoff,
            intent == AiSafety.Intent.NORMAL ? AiSafety.extract(text) : List.of(), now);
    }

    /** A223/B232/B234: the patient's own history only; nobody else, including doctors, can read it. */
    public List<ChatMessage> history(CurrentUser user, String q) {
        UUID patientId = ownPatient(user);
        String like = q == null || q.isBlank() ? "%" : "%" + q.strip().toLowerCase().replace("%", "\\%").replace("_", "\\_") + "%";
        return jdbc.sql("""
                select id, author, content, lang, mode, created_at from ai_chat_message
                where patient_id = ? and lower(content) like ? order by created_at limit 500""")
            .params(patientId, like)
            .query((rs, i) -> new ChatMessage(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4),
                rs.getString(5), rs.getObject(6, OffsetDateTime.class))).list();
    }

    // ---------- clinician support ----------

    @Transactional
    public SupportResult clinicalSupport(CurrentUser user, UUID patientId) {
        if (!user.is("doctor") || access.canRead(user, patientId, "summary").isEmpty()) {
            audit.record(user, "ai-clinical-support", "patient", null, patientId, false, null);
            throw new NotFoundException();
        }
        rateLimit(user);
        List<String[]> signals = new ArrayList<>();   // kind, observation, scope, source
        if (access.canRead(user, patientId, "vitals").isPresent()) {
            int flagged = jdbc.sql("select count(*) from observation where patient_id = ? and needs_review").param(patientId).query(Integer.class).single();
            if (flagged > 0) signals.add(new String[] {"data-quality",
                flagged + " observation(s) are flagged by data-entry plausibility checks (unit or range typo guard).", "vitals", "DQ-1"});
        }
        if (access.canRead(user, patientId, "dialysis").isPresent()) {
            int total = jdbc.sql("select count(*) from dialysis_session where patient_id = ?").param(patientId).query(Integer.class).single();
            if (total == 0) {
                signals.add(new String[] {"missing-data", "No dialysis session has been recorded.", "dialysis", "DQ-2"});
            } else {
                int noBp = jdbc.sql("select count(*) from dialysis_session where patient_id = ? and pre_systolic is null and session_date > current_date - 30")
                    .param(patientId).query(Integer.class).single();
                if (noBp > 0) signals.add(new String[] {"missing-data", noBp + " dialysis session(s) in the last 30 days have no pre-dialysis blood pressure.", "dialysis", "DQ-3"});
                int heavier = jdbc.sql("select count(*) from dialysis_session where patient_id = ? and post_weight_kg > pre_weight_kg")
                    .param(patientId).query(Integer.class).single();
                if (heavier > 0) signals.add(new String[] {"contradiction", heavier + " dialysis session(s) record a post-dialysis weight above the pre-dialysis weight.", "dialysis", "DQ-4"});
            }
        }
        List<Recommendation> recs = new ArrayList<>();
        for (String[] s : signals) {
            UUID id = UUID.randomUUID();
            jdbc.sql("""
                    insert into ai_recommendation (id, patient_id, requested_by, kind, observation, data_used, source, clinical_significance,
                      reliability, suggested_check, provider, model_version) values (?,?,?,?,?,?,?,?,?,?,?,?)""")
                .params(id, patientId, user.id(), s[0], s[1], new String[] {s[2]},
                    "Data-quality rule " + s[3] + " (not a clinical guideline)",
                    "Unknown — data quality only; clinical interpretation is the doctor's",
                    "low", "Verify the entry with the patient or the dialysis team", "rules", "dq-1").update();
            recs.add(recommendation(id));
        }
        audit.record(user, "ai-clinical-support", "patient", null, patientId, true, "TREATMENT|" + recs.size());
        return new SupportResult(patientId, "rules", recs, recs.isEmpty()
            ? "No data-quality signals found. This is not a statement about the patient's health."
            : "Suggestions only. Nothing changes in the record, prescriptions, appointments or notifications without your action.");
    }

    /** A218: accept / reject / request further investigation. Changes only this suggestion (A219). */
    @Transactional
    public Recommendation decide(CurrentUser user, UUID id, String decision, String note) {
        if (!DECISIONS.contains(decision)) throw new IllegalArgumentException("Unknown decision");
        UUID patientId = jdbc.sql("select patient_id from ai_recommendation where id = ?").param(id).query(UUID.class).optional()
            .orElseThrow(NotFoundException::new);
        if (!user.is("doctor") || access.canRead(user, patientId, "summary").isEmpty()) {
            audit.record(user, "ai-decision", "ai_recommendation", id, patientId, false, null);
            throw new NotFoundException();
        }
        int n = jdbc.sql("""
                update ai_recommendation set decision = ?, decided_by = ?, decided_at = now(), decision_note = ?
                where id = ? and decision = 'pending'""").params(decision, user.id(), note, id).update();
        if (n == 0) throw new ConflictException("Already decided");
        audit.record(user, "ai-decision", "ai_recommendation", id, patientId, true, "TREATMENT|" + decision);
        return recommendation(id);
    }

    // ---------- helpers ----------

    /** B221: only facts from the patient's own record, as short non-identifying strings. */
    private List<String> contextFacts(UUID patientId, boolean az) {
        List<String> facts = new ArrayList<>();
        jdbc.sql("select max(session_date) from dialysis_session where patient_id = ?").param(patientId)
            .query(java.sql.Date.class).optional().ifPresent(d -> facts.add((az ? "son dializ seansı " : "last dialysis session ") + d));
        return facts;
    }

    private UUID ownPatient(CurrentUser user) {
        if (!user.is("patient")) throw new NotFoundException();
        return jdbc.sql("select id from patient where user_id = ?").param(user.id()).query(UUID.class).optional()
            .orElseThrow(NotFoundException::new);
    }

    /** A226: per-user hourly limit, counted from the audit log. */
    private void rateLimit(CurrentUser user) {
        int recent = jdbc.sql("""
                select count(*) from audit_event where actor_id = ? and action in ('ai-chat','ai-clinical-support','ai-crisis-mode')
                  and at > now() - interval '1 hour'""").param(user.id()).query(Integer.class).single();
        if (recent >= perHour) {
            audit.record(user, "ai-rate-limited", "ai_chat", null, null, false, null);
            throw new TooManyRequestsException("Too many AI requests; try again later");
        }
    }

    private void save(UUID patientId, String author, String content, String lang, OffsetDateTime at) {
        jdbc.sql("insert into ai_chat_message (id, patient_id, author, content, lang, mode, created_at) values (?,?,?,?,?,?,?)")
            .params(UUID.randomUUID(), patientId, author, content.length() > 4000 ? content.substring(0, 4000) : content, lang, mode(), at).update();
    }

    private Recommendation recommendation(UUID id) {
        return jdbc.sql("""
                select id, kind, observation, data_used, source, clinical_significance, reliability, suggested_check, provider,
                  model_version, decision, decided_at, decision_note from ai_recommendation where id = ?""").param(id)
            .query((rs, i) -> new Recommendation(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3),
                List.of((String[]) rs.getArray(4).getArray()), rs.getString(5), rs.getString(6), rs.getString(7), rs.getString(8),
                rs.getString(9), rs.getString(10), rs.getString(11), rs.getObject(12, OffsetDateTime.class), rs.getString(13)))
            .single();
    }
}
