import { describe, expect, it } from 'vitest'
import { DEMO_PROS, DEMO_REVIEWS } from '../store'
import { LANG_NAMES, ROLE_TITLES, TOPICS } from '../supportContent'
import { matches } from '../Pros'
import { inner, typed } from './inner'

const AZ = /[əğıöüşçƏĞİÖÜŞÇ]/
const numbers = (s: string) => (s.match(/\d+/g) ?? []).join(' ')

describe('guides in English', () => {
  const all = [...Object.values(LANG_NAMES), ...Object.values(ROLE_TITLES), ...TOPICS.flatMap((t) => [t.title, t.intro, ...t.sections.flatMap((s) => s.points), ...t.videos.flatMap((v) => [v.title, v.channel]), ...t.sources.map((s) => s.name)])]
  it('every title, piece of advice, video and source is translated', () => {
    expect(all.length).toBeGreaterThan(100)
    for (const s of all) expect(inner('en', s), s).not.toMatch(AZ)
    // advice without Azerbaijani letters must not slip through untranslated either
    for (const s of TOPICS.flatMap((t) => [t.title, t.intro, ...t.sections.flatMap((x) => x.points)])) expect(inner('en', s), s).not.toBe(s)
  })
  it('every number stays the same and in the same order (103, compressions, depth, minutes, weeks)', () => {
    for (const s of all) expect(numbers(inner('en', s)), s).toBe(numbers(s))
  })
  it('a "do not" stays a "do not"', () => {
    expect(inner('en', 'Yanıqda: yanmış yeri 20 dəqiqə sərin axar suyun altında saxlayın. Buz, yağ, pasta sürtməyin.')).toContain('Do not put on ice')
    expect(inner('en', 'Böyük boğulursa: kürəyə 5 zərbə, sonra qarına 5 basqı. 1 yaşdan kiçik körpədə qarına yox, sinəyə 5 basqı.')).toContain('not the abdomen: 5 chest thrusts')
  })
})

it('specialist search works in both languages; "ENT" does not find "Centre"', () => {
  const found = (lang: 'az' | 'en', q: string) => DEMO_PROS.filter((p) => matches(p, lang, q)).map((p) => p.id)
  expect(found('en', 'ENT')).toEqual(['p1']); expect(found('en', 'child psych')).toEqual(['p2']); expect(found('en', 'LOR')).toEqual(['p1'])
  expect(found('az', 'böyrək')).toEqual(['p3']); expect(found('az', 'DİALİZ')).toEqual(['p3']); expect(found('az', 'KLİNİKA')).toEqual(['p1']); expect(found('az', 'kidney')).toEqual([]); expect(found('az', ' ')).toHaveLength(3)
})

it('the demo specialists and reviews are translated; what a real person typed is not', () => {
  for (const p of DEMO_PROS) for (const s of [p.specialty, p.hospital, p.address, p.bio, p.education, ...p.works.map((w) => w.title)]) expect(typed('en', s), s).not.toMatch(AZ)
  for (const r of DEMO_REVIEWS) expect(typed('en', r.text), r.text).not.toMatch(AZ)
  expect(typed('en', 'Çox sağ olun')).toBe('Çox sağ olun')
})
