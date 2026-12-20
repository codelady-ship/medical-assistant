import { describe, expect, it } from 'vitest'
import { DEMO_PROS, load } from '../store'
import { AREAS, demoStock, km, places, search, type Point } from './places'

const now = new Date('2026-12-19T12:00:00Z'), all = places(DEMO_PROS), center: Point = [40.3798, 49.8486]
const base = { all, kind: 'pharmacy' as const, language: '', drug: '', from: center, sort: 'distance' as const, lists: demoStock(now), now }
const ids = (o: Partial<Parameters<typeof search>[0]>) => search({ ...base, ...o }).map((h) => h.id)

describe('care finder', () => {
  it('shows verified places only', () => {
    expect(all.map((p) => p.id).sort()).toEqual(['p1', 'p2', 'ph1', 'ph3'])
  })
  it('measures distance', () => {
    expect(km(center, center)).toBe(0)
    expect(km([40.3798, 49.8486], [40.5897, 49.6686])).toBeGreaterThan(25)
    expect(km([40.3798, 49.8486], [40.5897, 49.6686])).toBeLessThan(31)
  })
  it('filters by kind and language, nearest first; works without a position', () => {
    expect(ids({ language: 'en' })).toEqual(['ph1'])
    expect(ids({ kind: 'doctor', language: 'en' })).toEqual(['p1'])
    expect(ids({ kind: 'psychologist', language: 'en' })).toEqual(['p2'])
    expect(ids({})).toEqual(['ph1', 'ph3'])
    expect(ids({ from: AREAS.find((a) => a.id === 'nerimanov')!.at })).toEqual(['ph3', 'ph1'])
    expect(search({ ...base, from: null }).every((h) => h.km === null)).toBe(true)
  })
  it('a returning visitor with older saved data still finds the English-speaking psychologist', () => {
    const old = JSON.stringify({ pros: DEMO_PROS.map((p) => (p.id === 'p2' ? { ...p, languages: ['az', 'tr'] } : p)) })
    expect(ids({ all: places(load(old).pros), kind: 'psychologist', language: 'en' })).toEqual(['p2'])
  })
  it('a row without a quantity has no price in the comparison', () => {
    const lists = [{ pharmacyId: 'ph1', confirmedAt: now.toISOString(), items: [{ name: 'Panadol 500 mg', qty: null, price: 1 }] }]
    expect(search({ ...base, drug: 'Panadol', lists }).find((h) => h.id === 'ph1')).toMatchObject({ price: null, stock: { status: 'unknown' } })
  })
  it('compares a medicine by distance or by price, sold out last', () => {
    expect(ids({ drug: 'Panadol' })).toEqual(['ph1', 'ph3'])
    expect(ids({ drug: 'Panadol', sort: 'price' })).toEqual(['ph3', 'ph1'])
    const n = search({ ...base, drug: 'nurofen', sort: 'price' })
    expect(n.map((h) => [h.id, h.stock!.status, h.price])).toEqual([['ph3', 'in', 10.4], ['ph1', 'out', null]])
  })
  it('an old list loses its price and its claim', () => {
    const lists = demoStock(now).map((l) => (l.pharmacyId === 'ph3' ? { ...l, confirmedAt: '2026-12-10T09:00:00Z' } : l))
    const h = search({ ...base, drug: 'Panadol', sort: 'price', lists })
    expect(h.map((x) => [x.id, x.stock!.status, x.price])).toEqual([['ph1', 'in', 4.5], ['ph3', 'unknown', null]])
  })
})
