import { describe, expect, it } from 'vitest'
import { DATA_NOTE } from './dataNoteContent'

const all = (lang: 'az' | 'en') => JSON.stringify(DATA_NOTE[lang])

describe('#64 data note', () => {
  it('AZ and EN have the same sections and the same number of points', () => {
    const shape = (lang: 'az' | 'en') => DATA_NOTE[lang].sections.map((s) => [s.id, s.items.length])
    expect(shape('en')).toEqual(shape('az'))
    expect(shape('az').map(([id]) => id)).toEqual(['who', 'where', 'pin', 'withdraw', 'delete'])
  })
  it('no empty text', () => {
    for (const lang of ['az', 'en'] as const) {
      const n = DATA_NOTE[lang]
      for (const s of [n.title, n.intro, n.notLegal, n.back, ...n.sections.flatMap((x) => [x.title, ...x.items])]) expect(s.trim()).not.toBe('')
    }
  })
  it('states the issue\'s required facts in both languages', () => {
    expect(all('az')).toMatch(/Admin tibbi qeydləri görmür/)
    expect(all('en')).toMatch(/Admins do not see medical records/)
    expect(all('az')).toMatch(/pasiyentin razılığı ilə/)
    expect(all('en')).toMatch(/patient's consent/)
    expect(all('az')).toMatch(/sintetik/)
    expect(all('en')).toMatch(/synthetic/)
    expect(all('az')).toMatch(/Ləğv et/)
    expect(all('en')).toMatch(/withdrawn at any time/)
    expect(all('az')).toMatch(/silmə tələbini bu bölmədəki forma ilə göndərin/)
    expect(all('en')).toMatch(/send a deletion request with the form/)
  })
  it('separates demo behaviour from the server (pilot) rules, in both languages', () => {
    expect(DATA_NOTE.az.sections[0].items.filter((x) => x.startsWith('Bu demoda:'))).toHaveLength(2)
    expect(DATA_NOTE.en.sections[0].items.filter((x) => x.startsWith('In this demo:'))).toHaveLength(2)
    expect(all('az')).toMatch(/real razılıq yoxlaması deyil/)
    expect(all('en')).toMatch(/not a real consent check/)
    expect(all('az')).toMatch(/ailə üzvü olmaq kifayət deyil/)
    expect(all('en')).toMatch(/being a family member is not enough/)
  })
  it('discloses that AI helpers send input to an external AI service', () => {
    expect(all('az')).toMatch(/Google Gemini/)
    expect(all('en')).toMatch(/Google Gemini/)
    expect(all('az')).toMatch(/kamera/)
    expect(all('en')).toMatch(/camera/)
  })
  it('does not overclaim backup secrecy', () => {
    expect(all('az')).not.toMatch(/aça bilmir|oxuya bilmir|Serverə yalnız/)
    expect(all('en')).not.toMatch(/cannot open|cannot read|Only an encrypted/)
  })
  it('says that PIN recovery gives the server the key and uses an external email service (#80)', () => {
    expect(all('az')).toMatch(/server texniki olaraq nüsxəni aça bilər/)
    expect(all('en')).toMatch(/server could technically open the copy/)
    for (const lang of ['az', 'en'] as const) expect(all(lang)).toMatch(/Resend/)
  })
  it('says it is not a legal text and makes no legal or certification claims', () => {
    expect(DATA_NOTE.az.notLegal).toMatch(/hüquqi sənəd deyil/)
    expect(DATA_NOTE.en.notLegal).toMatch(/not a legal document/)
    for (const lang of ['az', 'en'] as const) expect(all(lang)).not.toMatch(/GDPR|HIPAA|compliant|certified|sertifikat|uyğundur/i)
  })
  it('describes server-copy deletion, the record that stays, and that pilot accounts have no button yet (#80)', () => {
    expect(all('az')).toMatch(/Serverdəki nüsxəni sil/)
    expect(all('en')).toMatch(/Delete the server copy/)
    expect(all('az')).toMatch(/yalnız silinmə qeydi qalır/)
    expect(all('en')).toMatch(/only a deletion record stays/)
    expect(all('az')).toMatch(/Pilot hesabını silmək üçün avtomatik düymə hələ yoxdur/)
    expect(all('en')).toMatch(/no automatic button yet to delete a pilot account/)
  })
})
