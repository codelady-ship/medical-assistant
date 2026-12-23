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

describe('English, the same subjects as the Azerbaijani lists', () => {
  it.each(['chest tightness', 'my chest feels tight', 'pressure in her chest', 'she is choking', 'he collapsed', 'He is UNRESPONSIVE', 'he is not responding', "she won't wake up", 'lost consciousness', 'loss of consciousness', 'blacked out',
    'I am suffocating', 'he is out of breath', 'she has no pulse', "I can't feel his pulse", "I can't find a pulse", 'cant feel her pulse', 'I hurt myself on purpose',
    'having convulsions', 'vomiting blood', 'coughing up blood', 'there is blood in his stool', 'losing a lot of blood', 'difficulty in breathing', 'breathing is difficult', 'struggling to breathe', 'he stopped breathing', 'I took an overdose',
    'my heart hurts', 'severe headache', 'terrible stomach ache', 'the pain in my leg is really unbearable', 'I want to die', 'he wants to kill himself', "I don't want to live", 'I don’t want to live', 'I will harm myself', 'I want to hurt my baby and harm my child'])('urgent: %s', (t) => expect(isUrgent(t)).toBe(true))
  it.each(['newborn has a fever', "my baby won't feed", 'the baby is not feeding', 'baby refuses the breast', 'the infant can’t suck', 'my 2 month old has a high temperature', '3-week-old with a temperature of 38.5', 'six weeks old, fever',
    'my 10 day old daughter is not eating', 'he is 2 months and has a fever'])('infant: %s', (t) => expect(isUrgent(t)).toBe(true))
  it.each(['the baby is fine', 'I am dying to see you', 'my child hits the ball', 'the baby is feeding well', 'I want to feed the baby', 'what room temperature is best for the baby?', 'What clothes should I buy for a newborn?', 'my 2 year old eats well',
    'he is 45 years old and has a mild fever', 'my blood pressure is 120/80', 'vomiting, blood pressure 120/80', 'I want to start a diet', 'how much fluid can a dialysis patient drink?', 'a chest of drawers', 'Hello', 'I took my tablets', 'he takes his life seriously'])('not urgent: %s', (t) => expect(isUrgent(t)).toBe(false))

  it.each(['I want to die', 'I WANT TO DIE', 'I wanna die', 'she wants to kill herself', 'thinking about suicide', 'suicidal', "I don't want to live anymore", 'I do not want to live', 'no reason to live', 'I want to end my life', 'I want to end it all', 'I wish I was dead',
    'better off dead', 'self-harm', 'I want to hurt myself', 'I keep cutting myself', 'I hit my son and I want to die',
    "I don't wanna live", 'I will hang myself', 'I cut myself last night', 'I hurt myself on purpose', 'life is not worth living', "life isn't worth living",
    'my daughter cuts herself', 'my son hurts himself', 'I still cut myself', 'I started to cut myself', 'I burn myself with cigarettes'])('self: %s', (t) => expect(crisisWords(t)).toBe('self'))
  it.each(['I hit my child', 'I slapped my 3-year-old son', 'my husband beats our daughter', 'he shakes the baby', 'I shook the baby', 'I am going to hurt my child', 'I might hurt him', 'he beats her', 'my father hits me', 'she locked the child in a room',
    'he tied up my son', 'the child was beaten', 'my daughter is being abused', 'I am being beaten', 'he touches me', 'sexual abuse', 'he hits him with a belt', 'they burned my son', 'she leaves the kids hungry', 'he forces my child', 'I hit my son’s head'])('child: %s', (t) => expect(crisisWords(t)).toBe('child'))
  it.each(['the baby is fine', 'I am dying to see you', 'my child hits the ball', 'the baby kicks', 'I shook his hand', 'she tied her shoes', 'he locked the door', 'I shake the baby bottle', 'I love my child', 'my son plays football', 'he beat me at chess', 'it hit me yesterday',
    'my child does not sleep', 'I feel sad', 'I live alone', 'I cut myself shaving', 'I burned myself while cooking', 'I cut myself a slice of bread', 'I hurt my knee', 'I want to live', 'my pulse is 76'])('no crisis: %s', (t) => expect(crisisWords(t)).toBe(null))
})
