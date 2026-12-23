// Təcili sözlər — AI-dan ƏVVƏL dərhal 103 xəbərdarlığı göstərilir. Siyahı server/index.mjs ADVISOR 3-cü qaydasını əhatə edir.
// Klinik təsdiq gözləyir (#40): şübhə olanda xəbərdarlıq göstərilir.
// Nümunələr yalnız "i" ilə yazılır: I, İ, ı, i hamısı "i"-yə çevrilir (telefon "Intihar" yazır, klaviaturada ı olmaya bilər).
export const fold = (s: string) => s.toLowerCase().replaceAll('\u0307', '').replaceAll('ı', 'i')

const WORDS = /qanaxma|qan gəl|huşsuz|huşunu|nəfəs ala bilmir|nəfəs darliği|nəfəsi?m? (çatmir|kəsilir)|qicolma|sinə ağri|ürək ağri|boğulur|intihar|özümü öldür|ölmək istəyir|yaşamaq istəmir|zərər ver/
// The same in other common words, and in English (the pain notes and the care screens are also in English)
const MORE = /(sinəm|sinəs|ürəy)[^.!?]{0,20}ağri|nəfəs almir|nəfəs\S* kəsil|bayil(ib|di|mi)|özündən ge[td]|qan ax|nəfəs\S* daral|nəfəs al\S*[^.!?]{0,15}çətin|(can ?not|can['’]?t|cant|trouble|difficulty|hard to) breath|short(ness)? of breath|not breathing|could( not|n['’]?t) breath|chest pain|chest[^.!?]{0,10}hurt|pain in (my|his|her|the) chest|feel\S* faint|stroke|(unbearable|worst|severe)[^.!?]{0,15}pain|pain[^.!?]{0,15}(unbearable|severe)|faint(ed|ing)|unconscious|passed out|seizure|heart attack|bleeding|suicid|kill myself/
const SEVERE_PAIN = /(şiddətli|dözülməz|çox güclü|dəhşətli)[^.!?]{0,30}ağri|ağri[^.!?]{0,30}(şiddətli|dözülməz|çox güclü|dəhşətli)/
// English, the same subjects as the Azerbaijani lists. WAITING FOR A CLINICIAN (#40): when in doubt the warning is shown.
const EN = new RegExp([
  String.raw`chest[^.!?]{0,15}(tight|pressure|heav|ache\b|aching|burn|squeez)|(tight|pressure|heav|squeez|discomfort)[^.!?]{0,15}chest`,
  String.raw`(difficult|trouble|hard|struggl|unable|problem|(is|are|was|does|do|did)( not|n['’]?t)|stopp|stops)[^.!?]{0,12}breath|breathing[^.!?]{0,8}(difficult|hard\b|stopp)|breathless|gasping|suffocat|out of breath|\b(no|without a|(not|n['’]?t) (feel|find)( a| his| her| the)?) pulse\b`,
  String.raw`\bchok(e|es|ed|ing)\b|collaps(e|es|ed|ing)\b|unresponsive|(not|n['’]?t) respond|(not|won['’]?t|can['’]?t|couldn['’]?t) wak(e|ing)`,
  String.raw`\blos[^.!?]{0,12} consciousness|black(ed|ing) out|passing out|convuls|(having|had|has) (a )?fits?\b|heart[^.!?]{0,10}(hurt|pain|ache\b|aching)|pain in (my|his|her|the) heart`,
  String.raw`(vomit|cough|throw|threw|spit|spat|pass)[^.!?]{0,15}\bblood\b(?! (pressure|test|sugar|type|group))|blood in[^.!?]{0,8} (vomit|stool|urine|cough)|\blo(st|sing)[^.!?]{0,12} blood\b(?! (pressure|test|sugar))|\bbleeds?\b`,
  String.raw`overdos|(took|taken|swallowed)[^.!?]{0,12} too many|poison(ed|ing)`,
  String.raw`(unbearable|worst|severe|terribl|horribl|awful|dreadful|excruciating|extreme|intense|agoni[sz]ing|very strong)[^.!?]{0,30}(pain|ache\b|aching)|(pain|ache\b)[^.!?]{0,30}(unbearable|severe|terribl|horribl|awful|dreadful|excruciating|extreme|intense|very strong)|in agony`,
  String.raw`\b(i|he|she|they)( am| is| are|['’]?m|['’]?s|['’]re) dying\b(?! (to|for))`,
].join('|'))
const SELVES = String.raw`(myself|himself|herself|themselves|themself|yourself)`
const SELF_EN = new RegExp([
  String.raw`suicid|\bkill(s|ed|ing)? ${SELVES}|\bwan(t|ts|ted|ting|na)( to)? (die|be dead)\b|\b(wish|rather|ready to|better off)[^.!?]{0,15} (die|dead)\b`,
  String.raw`(not|n['’]?t|no longer|never) wan(t|ts|ted|na)( to)? (live|be alive|exist)\b|(no|any) reason to live|tired of living|(not|n['’]?t) worth living`,
  String.raw`\bend(ing)? (it all|(my|his|her|their)( own)? life)|\b(take|taking|took) (my|his|her|their) own life`,
  String.raw`self[- ]?harm|\bharm(s|ed|ing)? ${SELVES}|\b(hurting|cutting|hanging) ${SELVES}|\b(hang|hangs|hanged|hung) ${SELVES}|\b(i|he|she|they)( have| has|['’]ve| just| also| often| sometimes| always)* (cut|cuts|hurt|hurts|burnt|burned) ${SELVES}\b(?! (while |when )?(shaving|cooking|falling|playing))|\b(wan(t|ts|ted|na)|going|gonna|plan|think|thought|feel like|might|will|try|tried|urge)[^.!?]{0,15} (hurt|cut|injure) ${SELVES}`,
].join('|'))
const KID = String.raw`(child|children|kids?|baby|babies|infant|newborn|toddler|son|sons|daughters?|boys?|girls?|grandson|granddaughter|grandchild(ren)?)`
const BABY_EN = /\b(baby|babies|new-? ?born|infant|neonate)\b|\d ?-?days?[- ]old|\b\d+[- ]?weeks?[- ]old|(^|\D)([1-9]|1[0-2]) ?-?months?[- ]old|\b(a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|few)[- ](days?|weeks?|months?)[- ]old|\b(is|aged?)( only| just)? ([1-9]|1[0-2]) (days?|weeks?|months?)\b/
const BABY_SIGNS_EN = /fever|(high|raised|(has|have|had|got|running|with)( an?)?) temperature|temperature[^.!?]{0,15}(3[89]|4[0-2]|10[0-5]|high|rising)|((is|are|was|does|do|did|has|had|will|can|could|would|baby|newborn|infant|son|daughter|he|she|old)( ?not|n['’]?t)|won['’]?t|can['’]?t|stopp?ed|stops|refus(es|ed|ing)|unable)( to| the| his| her| any| want| wanting| take| taking| been| able){0,4} (feed|eat|suck|drink|nurs|latch|breast|bottle|milk)/
const BABY = /körpə|çağa|yeni ?doğulmuş|\d ?günlük|(^|\D)([1-9]|1[0-2]|bir|iki|üç|dörd|beş|alti|yeddi|səkkiz|doqquz|on) ?(ayliq|günlük|həftəlik)/
const BABY_SIGNS = /hərarət|qizdirma|əmmir|əmməmə|əmməyir|əmmək istəmir|əmə bilmir|döş(ü|ünü)? (tutmur|almir|götürmür)|yemir/

export function isUrgent(text: string) {
  const t = fold(text)
  return WORDS.test(t) || MORE.test(t) || SEVERE_PAIN.test(t) || EN.test(t) || SELF_EN.test(t) || HARM_KID.test(t)
    || ((BABY.test(t) || BABY_EN.test(t)) && (BABY_SIGNS.test(t) || BABY_SIGNS_EN.test(t)))
}

const CHILD = /silkələ|silkələy|vurur|vurdum|vururam|döy|şillə|kəmərlə|yandir|ac qoy|bağlayib|qapiya bağla|cinsi|toxunur|zorla/
const SELF = /intihar|özümü öldür|yaşamaq istəmir|özümə zərər|ölmək istəyir/

// English child harm, WAITING FOR A CLINICIAN (#40). Somebody must be the target: "my child hits the ball" is not harm.
const DET = String.raw`(up |my |the |our |his |her |their |your |this |that |a |own |little |small |\S{1,12}[- ]years?[- ]old )*`
const HIT = String.raw`(hit|hits|hitting|beat|beats|beating|slap(s|ped|ping)?|smack(s|ed|ing)?|spank(s|ed|ing)?|punch(es|ed|ing)?|kick(s|ed|ing)?|shak(e|es|ing)|shook|burn(s|ed|t|ing)?|starv(e|es|ed|ing)|whip(s|ped|ping)?|strangl(e|es|ed|ing)|chok(e|es|ed|ing)|abus(e|es|ed|ing)|hurt(s|ing)?|harm(s|ed|ing)?|kill(s|ed)?|touch(es|ed|ing)|forc(e|es|ed|ing)|tie[sd]?|tying|chain(s|ed)?|lock(s|ed|ing)?)`
const HURT = String.raw`(hit|beaten|slapped|smacked|spanked|punched|kicked|shaken|burn(ed|t)|starved|whipped|abused|hurt by|harmed|tied|chained|locked)`
const HARM_KID = new RegExp(String.raw`\bharm(s|ed|ing)? ${DET}${KID}\b`)
const CHILD_EN = new RegExp([
  String.raw`\b${HIT} ${DET}${KID}\b(?!(['’]s)? (bottle|food|formula|powder|milk|hands?|hair|shoe|lace|gate|seat))`,
  String.raw`\b(i|we|he|she|they|dad|father|mom|mum|mother|stepfather|stepdad|stepmother|husband|wife|partner|parents|teacher|nanny|uncle|aunt)( am| is| are| was| have| has| had|['’]m|['’]s|['’]ve| just| always| often| sometimes| nearly| almost| keeps?| wants?| wanted| going| to| will| might| could| may| even| never){0,4} ${HIT}( up)? (him|her|them|me)\b(?! (at|hands?|hair|shoe|lace))`,
  String.raw`\b${KID} ([^.!?]{0,20} )?(is|was|are|were|gets?|got|been|being)( being)? ${HURT}\b`,
  String.raw`\bi( am| was|['’]m| get| got| have been|['’]ve been)( being)? ${HURT}\b(?! (up|by work))`,
  String.raw`\b(hit|beat|whip|strik|struck)[^.!?]{0,25} belt\b|sexual|molest|\brap(e|es|ed|ing)\b`,
  String.raw`\b(leav(e|es|ing)|left|keep|keeps|kept|sen[dt])[^.!?]{0,8} ${DET}${KID}[^.!?]{0,15} (hungry|without (food|eating|dinner))`,
].join('|'))

/** Psixoloq söhbətində böhran sözləri: tətbiq cavabı gözləmədən, server isə AI cavabından asılı olmadan yoxlayır. */
export function crisisWords(text: string): 'child' | 'self' | null {
  const t = fold(text)
  return SELF.test(t) || SELF_EN.test(t) ? 'self' : CHILD.test(t) || CHILD_EN.test(t) ? 'child' : null
}
