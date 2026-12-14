import type { DialysisReading } from '../types'
import { REQUIRED, type Draft } from './entry'

/**
 * #67 Faster session entry (data entry only, no clinical logic): copy the last session's numbers as a
 * starting point, then change what differs. A copy that is saved unchanged is refused, so a stale
 * session can never be recorded by one tap.
 */
export type FormKey = (typeof REQUIRED)[number] | 'ufLiters'
export const ORDER: FormKey[] = ['weightBefore', 'weightAfter', 'sysBefore', 'diaBefore', 'sysAfter', 'diaAfter', 'pulse', 'ufLiters']

export function latest(readings: DialysisReading[]): DialysisReading | undefined {
  return [...readings].sort((a, b) => a.date.localeCompare(b.date)).pop()
}

/** String form values from the last session (measured UF only if it was recorded). */
export function prefillFrom(last: DialysisReading): Record<FormKey, string> {
  const out = {} as Record<FormKey, string>
  for (const k of ORDER) {
    const v = last[k]
    out[k] = v === undefined || v === null ? '' : String(v)
  }
  return out
}

/** True when every required value equals the last session: an untouched copy. */
export function sameAsLast(d: Draft, last: DialysisReading | undefined): boolean {
  if (!last) return false
  return REQUIRED.every((k) => d[k] !== undefined && d[k] === last[k])
}

/** Enter moves to the next field; null after the last one (then the form is submitted). */
export function nextField(k: FormKey): FormKey | null {
  const i = ORDER.indexOf(k)
  return i >= 0 && i < ORDER.length - 1 ? ORDER[i + 1] : null
}
