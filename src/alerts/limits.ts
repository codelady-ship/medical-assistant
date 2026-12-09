import { DEMO_LIMITS, type Limits } from '../rules'
import type { LimitSet } from '../types'

/**
 * #8 — patient-specific limits set by clinicians (A095, B142, B155). Pure functions.
 * A draft becomes active only when a DIFFERENT clinician approves it; approving retires the previous
 * version. Without an approved set the app falls back to the labelled DEMO limits (prototype only, B146).
 */
export function activeLimits(sets: LimitSet[], memberId: string): { L: Limits; source: string; active?: LimitSet } {
  const a = sets.find((s) => s.memberId === memberId && s.status === 'active')
  return a ? { L: a.values, source: `Həkim həddi v${a.version}`, active: a } : { L: DEMO_LIMITS, source: 'DEMO hədd' }
}

export const versionsOf = (sets: LimitSet[], memberId: string) =>
  sets.filter((s) => s.memberId === memberId).sort((a, b) => b.version - a.version)

export type LimitProblem = 'range' | 'order' | 'note'

/** Data-entry plausibility only (typing errors) — NOT clinical advice about what a limit should be. */
export function validateLimits(v: Limits, note: string): LimitProblem[] {
  const p: LimitProblem[] = []
  const inRange = (x: number, lo: number, hi: number) => Number.isFinite(x) && x >= lo && x <= hi
  if (!inRange(v.sysHigh, 60, 260) || !inRange(v.sysLow, 50, 200) || !inRange(v.pulseHigh, 40, 220)
    || !inRange(v.pulseLow, 20, 150) || !inRange(v.gainWarnKg, 0.1, 15) || !inRange(v.gainDangerKg, 0.1, 15)) p.push('range')
  if (!(v.sysLow < v.sysHigh) || !(v.pulseLow < v.pulseHigh) || !(v.gainWarnKg < v.gainDangerKg)) p.push('order')
  if (note.trim().length < 3) p.push('note')
  return p
}

export function draftLimits(sets: LimitSet[], memberId: string, values: Limits, note: string, by: string, at: string, id: string): LimitSet[] {
  const max = Math.max(0, ...versionsOf(sets, memberId).map((s) => s.version))
  // an older unapproved draft is replaced by the new one
  const rest = sets.filter((s) => !(s.memberId === memberId && s.status === 'draft'))
  return [...rest, { id, memberId, version: max + 1, values, note: note.trim(), draftBy: by, draftAt: at, status: 'draft' }]
}

export type ApproveError = 'not-found' | 'not-draft' | 'same-clinician'

export function approveLimits(sets: LimitSet[], id: string, by: string, at: string): LimitSet[] | ApproveError {
  const d = sets.find((s) => s.id === id)
  if (!d) return 'not-found'
  if (d.status !== 'draft') return 'not-draft'
  if (d.draftBy === by) return 'same-clinician'
  return sets.map((s) => {
    if (s.id === id) return { ...s, status: 'active', approvedBy: by, approvedAt: at }
    if (s.memberId === d.memberId && s.status === 'active') return { ...s, status: 'retired' }
    return s
  })
}
