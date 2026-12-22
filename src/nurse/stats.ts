import type { Appointment, DialysisReading } from '../types'
import type { NurseData } from './nurse'

/** Yearly activity, counted only from records in this system. Numbers only: no names, no FIN. Newest year first. */
export interface YearStat { year: string; patients: number; visits: number }

function perYear(rows: { patient: string; date: string }[]): YearStat[] {
  const by = new Map<string, { patients: Set<string>; visits: number }>()
  for (const r of rows) {
    const y = r.date.slice(0, 4)
    const s = by.get(y) ?? { patients: new Set<string>(), visits: 0 }
    s.patients.add(r.patient); s.visits++; by.set(y, s)
  }
  return [...by].map(([year, s]) => ({ year, patients: s.patients.size, visits: s.visits })).sort((a, b) => b.year.localeCompare(a.year))
}

/** Doctor / psychologist: appointments that are over and were not cancelled. */
export const proStats = (proId: string, apps: Appointment[], today: string) =>
  perYear(apps.filter((a) => a.proId === proId && a.status === 'ödənilib' && a.date < today).map((a) => ({ patient: a.patientFin, date: a.date })))

/** Nurse: medicines given (without cancelled entries) and dialysis sessions written by this nurse. */
export const nurseStats = (d: NurseData, readings: DialysisReading[], fin: string) =>
  perYear([...d.given.filter((g) => g.nurseFin === fin && !g.cancelled).map((g) => ({ patient: g.memberId, date: g.at })),
    ...readings.filter((r) => r.by === fin && !r.cancelled).map((r) => ({ patient: r.memberId, date: r.date }))])

/** Full years since the declared first year of work; null when it is missing or impossible. */
export const yearsWorked = (since: number | undefined, year: number) => (since && since >= 1950 && since <= year ? year - since : null)
