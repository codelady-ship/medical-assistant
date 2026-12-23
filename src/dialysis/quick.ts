import type { DialysisReading } from '../types'
import { isDate } from '../family/family'
import { FIELD_KEYS, type FieldKey } from './draft'

/**
 * #67 Faster session entry (data entry only, no clinical logic). The last session's numbers can fill
 * the EMPTY fields as a starting point. Every copied field stays marked until the user edits it, and
 * saving with any copied-but-untouched field needs an explicit confirmation listing those fields, so
 * an old value is never recorded as today's without the user saying so.
 */
export type FormKey = FieldKey
export const ORDER: readonly FormKey[] = FIELD_KEYS

/** False for an empty or impossible date, also for a half-typed year such as 0026: it would sort as the oldest session. */
export const isSessionDate = (date: string) => isDate(date) && date >= '1900'

/** The newest session; when several have the same date, the last one entered. One without a real date counts only if there is no other. */
export function latest(readings: DialysisReading[]): DialysisReading | undefined {
  return readings.filter((r) => isSessionDate(r.date)).sort((a, b) => a.date.localeCompare(b.date)).pop() ?? readings.at(-1)
}

/** The session before `r`: strictly earlier dates only, so a session typed again is never compared with its first version. */
export const previousSession = (readings: DialysisReading[], r: DialysisReading): DialysisReading | undefined =>
  latest(readings.filter((x) => x.memberId === r.memberId && isSessionDate(x.date) && isSessionDate(r.date) && x.date < r.date))

const usable = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Fills only empty fields from the last session; returns the new fields and which ones were copied. */
export function prefillInto(form: Record<FormKey, string>, last: DialysisReading): { fields: Record<FormKey, string>; copied: FormKey[] } {
  const fields = { ...form }
  const copied: FormKey[] = []
  for (const k of ORDER) {
    const v = last[k]
    if (fields[k].trim() === '' && usable(v)) { fields[k] = String(v); copied.push(k) }
  }
  return { fields, copied }
}

/** Enter moves to the next field; null after the last one. */
export function nextField(k: FormKey): FormKey | null {
  const i = ORDER.indexOf(k)
  return i >= 0 && i < ORDER.length - 1 ? ORDER[i + 1] : null
}
