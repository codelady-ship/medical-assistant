import { describe, expect, it } from 'vitest'
import type { Member } from '../types'
import { aggregate, suppress } from './analytics'

const m = (id: string, sex: string, birthYear = 1960): Member => ({ id, fin: 'FIN' + id, name: 'Demo Ad ' + id, birthYear, condition: 'dializ', ownerFin: 'O', sex })

describe('#21 k-anonymity', () => {
  it('suppresses small cells with a complement and withholds the total', () => {
    expect(suppress([{ group: 'F', count: 10 }, { group: 'M', count: 12 }, { group: 'X', count: 2 }], 5))
      .toEqual({ cells: [{ group: 'F', count: null, suppressed: true }, { group: 'M', count: 12, suppressed: false }, { group: 'X', count: null, suppressed: true }], total: null })
    expect(suppress([{ group: 'F', count: 10 }, { group: 'M', count: 12 }], 5).total).toBe(22)
  })
  it('another dimension cannot give the total that a hidden small group needs', () => {
    // 10 women, one man, one unknown; everyone has the same condition, so its count would be the exact total (12 - 10 = 2 people in 2 groups)
    const ms = [...Array(10).fill('F'), 'M', '?'].map((sex, i) => m(String(i), sex)), ids = ms.map((x) => x.id)
    const sex = aggregate(ms, ids, 'sex', 5, 2026)
    expect(sex).toMatchObject({ total: null, cells: [{ group: '?', count: null }, { group: 'F', count: 10 }, { group: 'M', count: null }] })
    for (const d of ['age', 'condition'] as const) expect(aggregate(ms, ids, d, 5, 2026)).toEqual({ released: true, k: 5, cells: [], total: null, withheld: true })
    // two dimensions with small groups: only the first one shows numbers
    const two = ms.map((x, i) => (i < 2 ? { ...x, birthYear: 1990 } : x))
    expect(aggregate(two, ids, 'age', 5, 2026)).toMatchObject({ cells: [], withheld: true })
  })
  it('releases nothing without a configured k', () => {
    expect(aggregate([m('1', 'F')], ['1'], 'sex', null, 2026)).toEqual({ released: false })
    expect(aggregate([m('1', 'F')], ['1'], 'sex', 1, 2026)).toEqual({ released: false })
  })
  it('counts only opted-in members and never outputs identifiers', () => {
    const ms = [m('1', 'F'), m('2', 'F'), m('3', 'F'), m('4', 'M'), m('5', 'M'), m('6', 'M'), m('7', 'X')]
    const a = aggregate(ms, ['1', '2', '3', '4', '5', '6'], 'sex', 3, 2026)
    expect(a).toEqual({ released: true, k: 3, cells: [{ group: 'F', count: 3, suppressed: false }, { group: 'M', count: 3, suppressed: false }], total: 6 })
    const text = JSON.stringify(a)
    for (const x of ms) { expect(text).not.toContain(x.name); expect(text).not.toContain(x.fin) }
    expect(aggregate(ms, ['1', '2', '3', '4', '5', '6'], 'age', 3, 2026)).toMatchObject({ cells: [{ group: '60+', count: 6 }] })
  })
})
