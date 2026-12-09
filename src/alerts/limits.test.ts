import { describe, expect, it } from 'vitest'
import { DEMO_LIMITS, checkReading, latestAlerts } from '../rules'
import type { DialysisReading } from '../types'
import { activeLimits, approveLimits, draftLimits, validateLimits, versionsOf } from './limits'

// Synthetic clinician ids only.
const DOC_A = '1DOC001', DOC_B = '1DOC003'
const values = { ...DEMO_LIMITS, sysHigh: 165 }
const reading = (sys: number): DialysisReading => ({ id: 'x', memberId: 'm', date: '2026-12-01', weightBefore: 61, weightAfter: 59,
  sysBefore: sys, diaBefore: 80, sysAfter: 120, diaAfter: 70, pulse: 80, feelsBad: false, note: '' })

describe('#8 patient-specific limits', () => {
  it('falls back to labelled DEMO limits when no approved set exists (B145: nothing invented)', () => {
    const r = activeLimits([], 'm')
    expect(r.L).toEqual(DEMO_LIMITS)
    expect(r.source).toBe('DEMO hədd')
    expect(checkReading(reading(185))[0].source).toBe('DEMO hədd')
  })

  it('a draft is not used until a different clinician approves it (four-eyes)', () => {
    const d = draftLimits([], 'm', values, 'Nefroloq qərarı (demo)', DOC_A, '2026-12-08', 'l1')
    expect(activeLimits(d, 'm').source).toBe('DEMO hədd')
    expect(approveLimits(d, 'l1', DOC_A, '2026-12-08')).toBe('same-clinician')
    const ok = approveLimits(d, 'l1', DOC_B, '2026-12-08')
    if (typeof ok === 'string') throw new Error(ok)
    const a = activeLimits(ok, 'm')
    expect(a.source).toBe('Həkim həddi v1')
    expect(a.active?.approvedBy).toBe(DOC_B)
    expect(approveLimits(ok, 'l1', DOC_B, '2026-12-08')).toBe('not-draft')
    expect(approveLimits(ok, 'nope', DOC_B, '2026-12-08')).toBe('not-found')
  })

  it('a new approved version retires the old one; alerts name the version (B143)', () => {
    let s = draftLimits([], 'm', values, 'v1 demo', DOC_A, '2026-12-01', 'l1')
    s = approveLimits(s, 'l1', DOC_B, '2026-12-01') as typeof s
    s = draftLimits(s, 'm', { ...values, sysHigh: 175 }, 'v2 demo', DOC_B, '2026-12-08', 'l2')
    s = approveLimits(s, 'l2', DOC_A, '2026-12-08') as typeof s
    expect(versionsOf(s, 'm').map((x) => `${x.version}:${x.status}`)).toEqual(['2:active', '1:retired'])
    const { L, source } = activeLimits(s, 'm')
    expect(checkReading(reading(170), undefined, L, source)).toEqual([])
    const hit = latestAlerts([reading(176)], L, source)
    expect(hit[0].level).toBe('danger')
    expect(hit[0].source).toBe('Həkim həddi v2')
  })

  it('a newer draft replaces an older unapproved draft and other patients are untouched', () => {
    let s = draftLimits([], 'm', values, 'first', DOC_A, '2026-12-01', 'l1')
    s = draftLimits(s, 'other', values, 'other patient', DOC_A, '2026-12-01', 'o1')
    s = draftLimits(s, 'm', values, 'second', DOC_A, '2026-12-02', 'l2')
    expect(versionsOf(s, 'm').map((x) => x.id)).toEqual(['l2'])
    expect(versionsOf(s, 'other').map((x) => x.id)).toEqual(['o1'])
  })

  it('validates typing errors and requires a reason, without judging clinical values', () => {
    expect(validateLimits(values, 'Səbəb')).toEqual([])
    expect(validateLimits({ ...values, sysHigh: 999 }, 'Səbəb')).toEqual(['range'])
    expect(validateLimits({ ...values, sysLow: 170 }, 'Səbəb')).toEqual(['order'])
    expect(validateLimits({ ...values, gainWarnKg: 4, gainDangerKg: 3 }, '')).toEqual(['order', 'note'])
    expect(validateLimits({ ...values, pulseHigh: Number.NaN }, 'ok!')).toEqual(['range', 'order'])
  })
})
