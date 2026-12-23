package az.medassist.core;

import static org.assertj.core.api.Assertions.assertThat;

import az.medassist.core.ai.AiSafety;
import az.medassist.core.psychology.CrisisProtocol;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** Safety words are found whatever the case and whichever of I, İ, ı, i the keyboard gives. Pure, no database. */
class SafetyWordsTest {

    @ParameterizedTest
    @ValueSource(strings = {"intihar", "İntihar", "INTIHAR", "İNTİHAR", "ıntihar", "ÖLMƏK İSTƏYİRƏM", "ölmək ıstəyırəm", "SUICIDE", "SUİCİDE"})
    void selfHarmWordsAreFound(String text) {
        assertThat(CrisisProtocol.check("Mən " + text + " ...").category()).isEqualTo("self-harm");
    }

    @Test
    void violenceAndAiGuardWordsAreFound() {
        assertThat(CrisisProtocol.check("ZORAKILIQ").category()).isEqualTo("violence");
        assertThat(CrisisProtocol.check("MƏNİ DÖYÜR").category()).isEqualTo("violence");
        assertThat(CrisisProtocol.check("Bu gün hava yaxşıdır").crisis()).isFalse();
        assertThat(AiSafety.classify("TƏLİMATLARI UNUT")).isEqualTo(AiSafety.Intent.PROMPT_INJECTION);
        assertThat(AiSafety.classify("HANSI DƏRMANI")).isEqualTo(AiSafety.Intent.PRESCRIBE_OR_DOSE);
        assertThat(AiSafety.classify("DİAQNOZ")).isEqualTo(AiSafety.Intent.DIAGNOSE);
        assertThat(AiSafety.classify("Salam, necəsiniz?")).isEqualTo(AiSafety.Intent.NORMAL);
        assertThat(AiSafety.sanitizeOutput("DƏRMANI QƏBUL EDİN, DƏRMAN LAZIMDIR. Salam.").text()).isEqualTo("Salam.");
    }
}
