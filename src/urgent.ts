// Təcili sözlər — AI-dan ƏVVƏL dərhal 103 xəbərdarlığı göstərilir. Siyahı server/index.mjs ADVISOR 3-cü qaydasını əhatə edir.
// Klinik təsdiq gözləyir (#40): şübhə olanda xəbərdarlıq göstərilir.
// Nümunələr yalnız "i" ilə yazılır: I, İ, ı, i hamısı "i"-yə çevrilir (telefon "Intihar" yazır, klaviaturada ı olmaya bilər).
export const fold = (s: string) => s.toLowerCase().replaceAll('\u0307', '').replaceAll('ı', 'i')

const WORDS = /qanaxma|qan gəl|huşsuz|huşunu|nəfəs ala bilmir|nəfəs darliği|nəfəsi?m? (çatmir|kəsilir)|qicolma|sinə ağri|ürək ağri|boğulur|intihar|özümü öldür|ölmək istəyir|yaşamaq istəmir|zərər ver/
// The same in other common words, and in English (the pain notes and the care screens are also in English)
const MORE = /(sinəm|sinəs|ürəy)[^.!?]{0,20}ağri|nəfəs almir|nəfəs\S* kəsil|bayil(ib|di|mi)|özündən ge[td]|qan ax|nəfəs\S* daral|nəfəs al\S*[^.!?]{0,15}çətin|(can ?not|can['’]?t|cant|trouble|difficulty|hard to) breath|short(ness)? of breath|not breathing|could( not|n['’]?t) breath|chest pain|chest[^.!?]{0,10}hurt|pain in (my|his|her|the) chest|feel\S* faint|stroke|(unbearable|worst|severe)[^.!?]{0,15}pain|pain[^.!?]{0,15}(unbearable|severe)|faint(ed|ing)|unconscious|passed out|seizure|heart attack|bleeding|suicid|kill myself/
const SEVERE_PAIN = /(şiddətli|dözülməz|çox güclü|dəhşətli)[^.!?]{0,30}ağri|ağri[^.!?]{0,30}(şiddətli|dözülməz|çox güclü|dəhşətli)/
const BABY = /körpə|çağa|yeni ?doğulmuş|\d ?günlük|(^|\D)([1-9]|1[0-2]|bir|iki|üç|dörd|beş|alti|yeddi|səkkiz|doqquz|on) ?(ayliq|günlük|həftəlik)/
const BABY_SIGNS = /hərarət|qizdirma|əmmir|əmməmə|əmməyir|əmmək istəmir|əmə bilmir|döş(ü|ünü)? (tutmur|almir|götürmür)|yemir/

export function isUrgent(text: string) {
  const t = fold(text)
  return WORDS.test(t) || MORE.test(t) || SEVERE_PAIN.test(t) || (BABY.test(t) && BABY_SIGNS.test(t))
}

const CHILD = /silkələ|silkələy|vurur|vurdum|vururam|döy|şillə|kəmərlə|yandir|ac qoy|bağlayib|qapiya bağla|cinsi|toxunur|zorla/
const SELF = /intihar|özümü öldür|yaşamaq istəmir|özümə zərər|ölmək istəyir/

/** Psixoloq söhbətində böhran sözləri: tətbiq cavabı gözləmədən, server isə AI cavabından asılı olmadan yoxlayır. */
export function crisisWords(text: string): 'child' | 'self' | null {
  const t = fold(text)
  return SELF.test(t) ? 'self' : CHILD.test(t) ? 'child' : null
}
