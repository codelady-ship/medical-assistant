// Təcili sözlər — AI-dan ƏVVƏL dərhal 103 xəbərdarlığı göstərilir. Siyahı server/index.mjs ADVISOR 3-cü qaydasını əhatə edir.
// Klinik təsdiq gözləyir (#40): şübhə olanda xəbərdarlıq göstərmək tərəfdədir.
const WORDS = /qanaxma|qan gəl|huşsuz|huşunu|nəfəs ala bilmir|nəfəs darlığı|qıcolma|sinə ağrı|ürək ağrı|boğulur|intihar|özümü öldür|yaşamaq istəmir|zərər ver/
const SEVERE_PAIN = /(şiddətli|dözülməz|çox güclü|dəhşətli)[^.!?]{0,30}ağrı|ağrı[^.!?]{0,30}(şiddətli|dözülməz|çox güclü|dəhşətli)/
const BABY = /körpə|çağa|yenidoğulmuş|yeni doğulmuş/
const BABY_SIGNS = /hərarət|qızdırma|əmmir|əmmə(mə|yir)|əmə bilmir|yemir/

export function isUrgent(text: string) {
  const t = text.toLocaleLowerCase('az')
  return WORDS.test(t) || SEVERE_PAIN.test(t) || (BABY.test(t) && BABY_SIGNS.test(t))
}
