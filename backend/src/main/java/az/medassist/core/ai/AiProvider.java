package az.medassist.core.ai;

import java.util.List;

/**
 * B217 AI provider abstraction. A provider only turns text into text; it never sees identifiers,
 * never receives more than the authorised context facts, and its output always passes
 * {@link AiSafety#sanitizeOutput} before anyone sees it.
 */
public interface AiProvider {

    String name();

    String modelVersion();

    /** Reply to the patient's message in {@code lang} ("az"/"en") using only {@code contextFacts}. */
    String reply(String message, String lang, List<String> contextFacts);
}
