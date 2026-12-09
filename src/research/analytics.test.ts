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
