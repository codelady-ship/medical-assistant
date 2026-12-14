import { describe, expect, it } from 'vitest'
import { DATA_NOTE } from './dataNoteContent'

const all = (lang: 'az' | 'en') => JSON.stringify(DATA_NOTE[lang])

describe('#64 data note', () => {
  it('AZ and EN have the same sections and the same number of points', () => {
    const shape = (lang: 'az' | 'en') => DATA_NOTE[lang].sections.map((s) => [s.id, s.items.length])
    expect(shape('en')).toEqual(shape('az'))
    expect(shape('az').map(([id]) => id)).toEqual(['who', 'where', 'withdraw', 'delete'])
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
    expect(all('az')).toMatch(/razılıq verdikdə/)
    expect(all('en')).toMatch(/patient's consent/)
    expect(all('az')).toMatch(/sintetik/)
    expect(all('en')).toMatch(/synthetic/)
    expect(all('az')).toMatch(/geri götürülür/)
    expect(all('en')).toMatch(/withdrawn at any time/)
    expect(all('az')).toMatch(/silinməsi üçün/)
    expect(all('en')).toMatch(/request/)
  })
  it('says it is not a legal text and makes no legal or certification claims', () => {
    expect(DATA_NOTE.az.notLegal).toMatch(/hüquqi sənəd deyil/)
    expect(DATA_NOTE.en.notLegal).toMatch(/not a legal document/)
    for (const lang of ['az', 'en'] as const) expect(all(lang)).not.toMatch(/GDPR|HIPAA|compliant|certified|sertifikat|uyğundur/i)
  })
  it('does not promise a delete button that the demo does not have', () => {
    expect(all('az')).toMatch(/avtomatik düymə hələ yoxdur/)
    expect(all('en')).toMatch(/no automatic delete button yet/)
  })
})
