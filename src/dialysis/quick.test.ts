import { describe, expect, it } from 'vitest'
import type { DialysisReading } from '../types'
import { latest, nextField, ORDER, prefillFrom, sameAsLast } from './quick'

const r = (date: string, sys: number, uf?: number): DialysisReading => ({ id: date, memberId: 'm', date, weightBefore: 62, weightAfter: 60, sysBefore: sys, diaBefore: 90,
  sysAfter: 140, diaAfter: 85, pulse: 78, ufLiters: uf, feelsBad: false, note: '' } as DialysisReading)

describe('#67 quick session entry', () => {
  it('latest picks the most recent date regardless of order', () => {
    expect(latest([r('2026-12-03', 150), r('2026-12-10', 160), r('2026-12-07', 170)])?.date).toBe('2026-12-10')
    expect(latest([])).toBeUndefined()
  })
  it('prefill copies numbers as strings; missing UF stays empty', () => {
    const p = prefillFrom(r('2026-12-10', 160))
    expect(p).toMatchObject({ weightBefore: '62', sysBefore: '160', pulse: '78', ufLiters: '' })
    expect(prefillFrom(r('2026-12-10', 160, 2.5)).ufLiters).toBe('2.5')
  })
  it('an unchanged copy is detected; one changed value is enough', () => {
    const last = r('2026-12-10', 160)
    const copy = { weightBefore: 62, weightAfter: 60, sysBefore: 160, diaBefore: 90, sysAfter: 140, diaAfter: 85, pulse: 78 }
    expect(sameAsLast(copy, last)).toBe(true)
    expect(sameAsLast({ ...copy, weightAfter: 59.6 }, last)).toBe(false)
    expect(sameAsLast(copy, undefined)).toBe(false)
    expect(sameAsLast({ ...copy, pulse: undefined }, last)).toBe(false)
  })
  it('Enter order walks every field once and ends after UF', () => {
    const seen = ['weightBefore']
    let k = nextField('weightBefore')
    while (k) { seen.push(k); k = nextField(k) }
    expect(seen).toEqual(ORDER)
  })
})
