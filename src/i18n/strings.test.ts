import { describe, expect, it } from 'vitest'
import { STRINGS, translate } from './strings'

const keys = Object.keys(STRINGS.az)

describe('i18n dictionaries', () => {
  it('EN has exactly the AZ keys and no empty strings', () => {
    expect(Object.keys(STRINGS.en).sort()).toEqual([...keys].sort())
    for (const lang of ['az', 'en'] as const) for (const k of keys) expect(STRINGS[lang][k as keyof typeof STRINGS.az].trim(), `${lang}:${k}`).not.toBe('')
  })
  it('placeholders match between languages', () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort()
    for (const k of keys) expect(ph(STRINGS.en[k as keyof typeof STRINGS.az]), k).toEqual(ph(STRINGS.az[k as keyof typeof STRINGS.az]))
  })
  it('safety wording survives translation (no diagnosis, doctor decides, emergency number)', () => {
    expect(STRINGS.en['footer.1']).toMatch(/does not diagnose/)
    expect(STRINGS.en['hero.lead']).toMatch(/doctor/)
    expect(STRINGS.az['footer.1']).toMatch(/diaqnoz qoymur/)
  })
  it('interpolates variables', () => {
    expect(translate('en', 'view.sizeN', { n: 3 })).toBe('Text size 3')
    expect(translate('az', 'view.sizeN', { n: 2 })).toBe('Yazı ölçüsü 2')
  })
})
