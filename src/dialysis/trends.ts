// Trend and comparison helpers for dialysis readings (A093, A094, B139, B140).
// Pure functions: no clinical thresholds here — they only describe the data (ADR-0004).
import type { DialysisReading } from '../types'
import { latest, previousSession } from './quick'

export type Metric = 'weight' | 'bpBefore' | 'bpAfter' | 'pulse' | 'fluid'

export interface SeriesDef { key: string; label: { az: string; en: string }; get: (r: DialysisReading) => number | undefined }

export const METRICS: Record<Metric, { unit: string; label: { az: string; en: string }; series: SeriesDef[] }> = {
  weight: { unit: 'kq', label: { az: 'Çəki', en: 'Weight' }, series: [
    { key: 'weightBefore', label: { az: 'əvvəl', en: 'before' }, get: (r) => r.weightBefore },
    { key: 'weightAfter', label: { az: 'sonra', en: 'after' }, get: (r) => r.weightAfter },
  ] },
  bpBefore: { unit: 'mmHg', label: { az: 'Təzyiq dializdən əvvəl', en: 'Blood pressure before dialysis' }, series: [
    { key: 'sysBefore', label: { az: 'yuxarı', en: 'systolic' }, get: (r) => r.sysBefore },
    { key: 'diaBefore', label: { az: 'aşağı', en: 'diastolic' }, get: (r) => r.diaBefore },
  ] },
  bpAfter: { unit: 'mmHg', label: { az: 'Təzyiq dializdən sonra', en: 'Blood pressure after dialysis' }, series: [
    { key: 'sysAfter', label: { az: 'yuxarı', en: 'systolic' }, get: (r) => r.sysAfter },
    { key: 'diaAfter', label: { az: 'aşağı', en: 'diastolic' }, get: (r) => r.diaAfter },
  ] },
  pulse: { unit: '/dəq', label: { az: 'Nəbz', en: 'Pulse' }, series: [
    { key: 'pulse', label: { az: 'nəbz', en: 'pulse' }, get: (r) => r.pulse },
  ] },
  fluid: { unit: 'L', label: { az: 'Ölçülmüş maye çəkilməsi', en: 'Measured fluid removal' }, series: [
    { key: 'ufLiters', label: { az: 'ölçülmüş', en: 'measured' }, get: (r) => r.ufLiters },
  ] },
}

/** Gap (days) after which the chart shows "no data" between two sessions. Usual schedule is ~3×/week. */
export const GAP_DAYS = 4

export interface Point { date: string; value: number; reviewed: boolean; source: string }
export interface Gap { from: string; to: string; days: number }

const day = (d: string) => Date.parse(d + 'T00:00:00Z') / 86_400_000

export const isReviewed = (r: DialysisReading) => r.verification === 'CLINICIAN_CONFIRMED' || r.verification === 'SOURCE_VERIFIED'

/** Points sorted by date (missing values skipped) and the date gaps longer than GAP_DAYS. */
export function series(readings: DialysisReading[], def: SeriesDef): { points: Point[]; missing: string[] } {
  const asc = [...readings].sort((a, b) => a.date.localeCompare(b.date))
  const points: Point[] = []
  const missing: string[] = []
  for (const r of asc) {
    const v = def.get(r)
    if (v === undefined || v === null || Number.isNaN(v)) missing.push(r.date)
    else points.push({ date: r.date, value: v, reviewed: isReviewed(r), source: r.source ?? 'PATIENT' })
  }
  return { points, missing }
}

export function gaps(readings: DialysisReading[]): Gap[] {
  const dates = [...new Set(readings.map((r) => r.date))].sort()
  const out: Gap[] = []
  for (let i = 1; i < dates.length; i++) {
    const d = day(dates[i]) - day(dates[i - 1])
    if (d > GAP_DAYS) out.push({ from: dates[i - 1], to: dates[i], days: d })
  }
  return out
}

export interface Change { key: string; label: { az: string; en: string }; unit: string; last?: number; prev?: number; delta?: number; avg?: number; vsAvg?: number }

const round1 = (n: number) => Math.round(n * 10) / 10

/** Last session compared with the previous one and with the average of up to `window` earlier sessions. */
export function compare(readings: DialysisReading[], window = 6): Change[] {
  const newest = latest(readings)
  const before = newest && previousSession(readings, newest)
  const older = newest ? [...readings].filter((r) => r.date < newest.date).sort((a, b) => a.date.localeCompare(b.date)).slice(-window) : []
  const out: Change[] = []
  for (const m of Object.values(METRICS)) {
    for (const s of m.series) {
      // an old session can hold null (a value that was not a number): it is missing, not 0
      const value = (r?: DialysisReading) => { const v = r && s.get(r); return Number.isFinite(v) ? v : undefined }
      const last = value(newest)
      const prev = value(before)
      const earlier = older.map(value).filter((v): v is number => v !== undefined)
      const avg = earlier.length ? round1(earlier.reduce((a, b) => a + b, 0) / earlier.length) : undefined
      out.push({
        key: s.key, unit: m.unit,
        label: { az: `${m.label.az} — ${s.label.az}`, en: `${m.label.en} — ${s.label.en}` },
        last, prev,
        delta: last !== undefined && prev !== undefined ? round1(last - prev) : undefined,
        avg,
        vsAvg: last !== undefined && avg !== undefined ? round1(last - avg) : undefined,
      })
    }
  }
  return out
}

/** Weight change within one session. Shown as weight change, never as fluid removal (B136). */
export const weightChange = (r: Pick<DialysisReading, 'weightBefore' | 'weightAfter'>) => round1(r.weightBefore - r.weightAfter)
