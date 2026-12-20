import { describe, expect, it } from 'vitest'
import { crisisWords, isUrgent } from './urgent'

describe('103 banner, shown before any AI answer', () => {
  it.each(['Qanaxma var', 'Huşunu itirdi', 'Nəfəs darlığı başladı', 'Sinə ağrısı var', 'Ürək ağrısı', 'Yaşamaq istəmirəm', 'Özümü öldürmək istəyirəm',
    'Ölmək istəyirəm', 'Nəfəsim çatmır', 'Qarnımda şiddətli ağrı var', 'Ağrı dözülməzdir'])('urgent: %s', (t) => expect(isUrgent(t)).toBe(true))
  // phone auto-capital, Latin I, dotted İ, caps lock, keyboards without ı
  it.each(['Intihar etmək istəyirəm', 'INTIHAR', 'İntihar', 'İNTİHAR', 'NƏFƏS ALA BILMIR', 'NƏFƏS ALA BİLMİR', 'QICOLMA keçirir', 'qicolma', 'ŞİDDƏTLİ BAŞ AĞRISI', 'ŞIDDƏTLI AĞRI', 'sinə ağrisi'])('any I/İ/ı/i: %s', (t) => expect(isUrgent(t)).toBe(true))
  it.each(['Körpənin hərarəti 39-dur', 'Körpəm əmmir', 'Körpə əmmək istəmir', 'Körpə döş tutmur', 'Yenidoğulmuş əmə bilmir', '2 aylıq oğlumun hərarəti var', 'İki həftəlik qızım əmmir', '15 günlük qızımın hərarəti var'])('infant: %s', (t) => expect(isUrgent(t)).toBe(true))
  it.each(['Dializ xəstəsi nə qədər maye içə bilər?', 'Yüngül baş ağrısı var', 'Hamiləlikdə baş ağrısı nə vaxt təhlükəlidir?', 'Körpəyə hansı paltar alım?', '2 aylıq müalicə planı', 'Salam'])('not urgent: %s', (t) => expect(isUrgent(t)).toBe(false))
})

describe('crisis words in the psychologist chat, checked without the AI', () => {
  it.each([['İntihar haqqında düşünürəm', 'self'], ['ÖLMƏK İSTƏYİRƏM', 'self'], ['INTIHAR', 'self'], ['Uşağı QAPIYA BAĞLAYIB', 'child'], ['uşağımı döyürəm', 'child'], ['Uşağı vurdum, yaşamaq istəmirəm', 'self'], ['Salam', null], ['', null]])('%s → %s', (text, crisis) => expect(crisisWords(text)).toBe(crisis))
})

it('warns for other common phrases and in English, not for everyday ones', () => {
  for (const t of ['Sinəm ağrıyır', 'ürəyim çox ağrıyır', 'nəfəsi daralır', 'nəfəs almaqda çətinlik çəkir', 'Cannot breathe', "can't breathe", 'chest pain', 'unbearable pain', 'She fainted', 'shortness of breath',
    'sinəsi ağrıyır', 'sinəsində ağrı var', 'sinəmdə ağrı var', 'nəfəs almır', 'nəfəsi kəsildi', 'bayılıb', 'özündən getdi', 'qan axır',
    'not breathing', 'could not breathe', "couldn't breathe", 'pain in my chest', 'my chest is hurting', 'feels faint', 'stroke']) expect(isUrgent(t), t).toBe(true)
  for (const t of ['my knee hurts a little', 'mild pain in the hand', 'dizim ağrıyır', 'breathing is fine', 'ürəyim istəyir', 'qan analizi', 'bu rəngə bayılıram']) expect(isUrgent(t), t).toBe(false)
})
