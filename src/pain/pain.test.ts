import { describe, expect, it } from 'vitest'
import { load } from '../store'
import { addPain, key, markWrong, needsHelpNow, painOf, placesOf, type PainInput } from './pain'
import { AUTHORS, FEELS, LEVELS, SIGNS, painText, placeName } from './text'

const input = (o: Partial<PainInput> = {}): PainInput => ({ memberId: 'm', byFin: 'REL0001', by: 'relative', places: ['front:lower'], level: 2, feels: [], signs: [], note: '', ...o })

describe('pain notes', () => {
  it('need a place or something observed; unknown places and repeats are dropped', () => {
    expect(addPain([], input({ places: [] }), '1', 'T')).toBeNull()
    expect(addPain([], input({ places: ['front:tail'] }), '1', 'T')).toBeNull()
    expect(addPain([], input({ places: [], signs: ['moan'], level: 'cannot' }), '1', 'T')).toHaveLength(1)
    expect(addPain([], input({ places: ['front:lower', 'front:lower', 'x'] }), '1', 'T')![0].places).toEqual(['front:lower'])
  })
  it('only the author marks a mistake, once, and nothing is erased', () => {
    const l = addPain([], input(), '1', '2026-12-20T09:00')!
    expect(markWrong(l, '1', 'OTHER01', 'T')[0].wrong).toBeUndefined()
    const m = markWrong(l, '1', 'REL0001', 'T1')
    expect(m[0]).toMatchObject({ places: ['front:lower'], wrong: 'T1' })
    expect(markWrong(m, '1', 'REL0001', 'T2')[0].wrong).toBe('T1')
  })
  it('lists one patient, newest first', () => {
    const l = addPain(addPain(addPain([], input(), '1', '2026-12-19T09:00')!, input({ memberId: 'other' }), '2', '2026-12-20T08:00')!, input(), '3', '2026-12-20T09:00')!
    expect(painOf(l, 'm').map((r) => r.id)).toEqual(['3', '1'])
    expect(painOf(addPain(l, input(), '4', '2026-12-20T09:00')!, 'm').map((r) => r.id)).toEqual(['4', '3', '1']) // same minute: the later one first
  })
  it('shows 103 for the strongest pain, the chest and urgent words, not for an ordinary note', () => {
    expect(needsHelpNow(input())).toBe(false)
    expect(needsHelpNow(input({ level: 4 }))).toBe(true)
    expect(needsHelpNow(input({ places: ['front:chest'] }))).toBe(true)
    expect(needsHelpNow(input({ places: ['back:chest'] }))).toBe(false)
    expect(needsHelpNow(input({ note: 'Nəfəs ala bilmir' }))).toBe(true)
  })
})
it('every place has its own name in both languages, and left and right are never mixed', () => {
  const all = [...placesOf('front'), ...placesOf('back')]
  for (const l of ['az', 'en'] as const) {
    const names = all.map((p) => placeName(l, key(p)))
    expect(new Set(names).size).toBe(all.length)
    all.forEach((p, i) => { if (p.side) expect(names[i]).toMatch(l === 'az' ? (p.side === 'R' ? /^sağ / : /^sol /) : p.side === 'R' ? /^right / : /^left /) })
  }
  expect(placeName('az', 'back:lower')).toBe('belin aşağısı')
  expect(placeName('az', 'back:knee:L')).toBe('sol diz (arxa)')
})
it('AZ and EN have the same words and neither sounds like a diagnosis', () => {
  for (const d of [LEVELS, FEELS, SIGNS, AUTHORS]) expect(Object.keys(d.en)).toEqual(Object.keys(d.az))
  expect(painText('az').who).toMatch(/diaqnoz .*deyil/); expect(painText('en').who).toMatch(/not a diagnosis/)
})
it('a profile saved before this feature still opens', () => {
  const g = globalThis as { localStorage?: unknown }; g.localStorage ??= { setItem() {}, getItem: () => null }
  expect(load(JSON.stringify({ members: [] })).pain).toEqual([])
})
