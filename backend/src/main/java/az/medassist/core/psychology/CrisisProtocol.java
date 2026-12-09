package az.medassist.core.psychology;

import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * B195 / P019 crisis safety protocol. Deterministic keyword match, independent of any AI and of feature
 * flags, so it works even when every model is switched off. It never stores or logs the text it checks.
 * It is a referral, not an assessment: a match only ever ADDS emergency contacts — it never diagnoses
 * and a non-match is never presented as "no risk". The keyword list needs clinical review (#12).
 */
public final class CrisisProtocol {

    public record Contact(String number, String labelAz, String labelEn) {}
    public record Result(boolean crisis, String category, List<Contact> contacts, String message) {}

    static final List<Contact> CONTACTS = List.of(
        new Contact("112", "Vahid təcili xidmət", "Emergency services"),
        new Contact("103", "Təcili tibbi yardım", "Ambulance"),
        new Contact("102", "Polis", "Police"),
        new Contact("116 111", "Uşaq qaynar xətti", "Child helpline"));

    static final Map<String, List<String>> KEYWORDS = Map.of(
        "self-harm", List.of("intihar", "özümü öldür", "ozumu oldur", "yaşamaq istəmirəm", "yasamaq istemirem", "özümə zərər",
            "ozume zerer", "ölmək istəyirəm", "olmek isteyirem", "suicide", "kill myself", "self-harm", "self harm",
            "want to die", "end my life", "убить себя", "покончить с собой", "суицид"),
        "violence", List.of("məni döyür", "meni doyur", "uşağı döyür", "usagi doyur", "zorakılıq", "zorakiliq", "təhdid edir",
            "hits me", "beats me", "abuse", "abused", "меня бьет", "насилие"));

    private CrisisProtocol() {}

    public static Result check(String text) {
        String t = text == null ? "" : text.toLowerCase(Locale.ROOT);
        for (String category : List.of("self-harm", "violence")) {
            if (KEYWORDS.get(category).stream().anyMatch(t::contains)) {
                return new Result(true, category, CONTACTS,
                    "Təhlükə varsa dərhal 112 və ya 103-ə zəng edin. Siz tək deyilsiniz. / If you are in danger, call 112 or 103 now. You are not alone.");
            }
        }
        return new Result(false, "none", CONTACTS,
            "Təcili vəziyyətdə 112-yə zəng edin. / In an emergency, call 112.");
    }
}
