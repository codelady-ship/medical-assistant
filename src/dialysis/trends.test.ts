import { describe, expect, it } from 'vitest'
import type { DialysisReading } from '../types'
import { compare, gaps, METRICS, series, weightChange } from './trends'

const r = (date: string, o: Partial<DialysisReading> = {}): DialysisReading => ({
  id: date, memberId: 'm', date, weightBefore: 62, weightAfter: 60, sysBefore: 150, diaBefore: 85,
  sysAfter: 130, diaAfter: 75, pulse: 78, feelsBad: false, note: '', ...o,
})

describe('dialysis trends', () => {
  it('orders points by date and keeps review status and source', () => {
    const s = series([r('2026-12-03', { verification: 'CLINICIAN_CONFIRMED', source: 'CLINIC' }), r('2026-12-01')], METRICS.weight.series[0])
    expect(s.points.map((p) => p.date)).toEqual(['2026-12-01', '2026-12-03'])
    expect(s.points.map((p) => p.reviewed)).toEqual([false, true])
    expect(s.points.map((p) => p.source)).toEqual(['PATIENT', 'CLINIC'])
  })

  it('reports sessions without a value as missing instead of inventing one', () => {
    const s = series([r('2026-12-01', { ufLiters: 2 }), r('2026-12-03')], METRICS.fluid.series[0])
    expect(s.points).toHaveLength(1)
    expect(s.missing).toEqual(['2026-12-03'])
  })

  it('finds gaps longer than the usual schedule', () => {
    expect(gaps([r('2026-11-10'), r('2026-11-24'), r('2026-11-26')])).toEqual([{ from: '2026-11-10', to: '2026-11-24', days: 14 }])
    expect(gaps([r('2026-11-24'), r('2026-11-26'), r('2026-11-28')])).toEqual([])
  })

  it('compares the last session with the previous one and the earlier average', () => {
    const c = compare([r('2026-12-01', { sysBefore: 140 }), r('2026-12-03', { sysBefore: 150 }), r('2026-12-05', { sysBefore: 170 })])
    const sys = c.find((x) => x.key === 'sysBefore')!
    expect(sys).toMatchObject({ last: 170, prev: 150, delta: 20, avg: 145, vsAvg: 25 })
    const fluid = c.find((x) => x.key === 'ufLiters')!
    expect(fluid.delta).toBeUndefined()
  })

  it('a session typed again is compared with the earlier date, not with its first version', () => {
    const c = compare([r('2026-12-01', { weightAfter: 60 }), r('2026-12-03', { weightAfter: 50 }), r('2026-12-03', { id: 'again', weightAfter: 61 })])
    expect(c.find((x) => x.key === 'weightAfter')).toMatchObject({ last: 61, prev: 60, delta: 1, avg: 60 })
  })

  it('an old saved null is a missing value, never 0', () => {
    const none = null as unknown as undefined
    const fluid = (list: DialysisReading[]) => compare(list).find((x) => x.key === 'ufLiters')!
    expect(fluid([r('2026-12-01', { ufLiters: 2 }), r('2026-12-03', { ufLiters: none })])).toMatchObject({ last: undefined, delta: undefined, vsAvg: undefined })
    expect(fluid([r('2026-11-29', { ufLiters: 2 }), r('2026-12-01', { ufLiters: none }), r('2026-12-03', { ufLiters: 3 })])).toMatchObject({ prev: undefined, delta: undefined, avg: 2, vsAvg: 1 })
  })

  it('handles a single session and no sessions', () => {
    expect(compare([r('2026-12-01')]).find((x) => x.key === 'pulse')).toMatchObject({ last: 78, prev: undefined, delta: undefined })
    expect(compare([]).every((x) => x.last === undefined)).toBe(true)
  })

  it('weight change is plain arithmetic, rounded', () => {
    expect(weightChange({ weightBefore: 64.2, weightAfter: 62 })).toBe(2.2)
  })
})
