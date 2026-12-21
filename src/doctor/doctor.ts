import type { DialysisReading, Member, Notice } from '../types'

/**
 * #9 doctor workspace logic (prototype, browser store). Pure functions, unit-tested.
 * The server version (/clinician/patients, /clinical-notes) enforces relationship/consent; here the
 * doctor's list is the patients they opened by FIN.
 */
export interface ClinicalNote {
  id: string
  memberId: string
  by: string // doctor FIN
  type: 'müayinə' | 'konsultasiya' | 'izləmə' | 'dializ'
  text: string
  at: string // ISO
  version: number
}

export const NOTE_TYPES: ClinicalNote['type'][] = ['müayinə', 'konsultasiya', 'izləmə', 'dializ']

/** Gap after which data is flagged as missing — data quality only, not a clinical judgement. */
export const MISSING_DAYS = 4

export function addToMyPatients(my: Record<string, string[]>, fin: string, memberId: string) {
  const list = my[fin] ?? []
  return list.includes(memberId) ? my : { ...my, [fin]: [...list, memberId] }
}

export interface Row { member: Member; last?: string; missing: boolean; openAlerts: number }

export function dashboard(members: Member[], ids: string[], readings: DialysisReading[], notices: Notice[], fin: string, today: string): Row[] {
  const t = Date.parse(today + 'T00:00:00Z')
  return ids.map((id) => members.find((m) => m.id === id)).filter((m): m is Member => !!m).map((member) => {
    const last = readings.filter((r) => r.memberId === member.id).map((r) => r.date).sort().pop()
    const missing = !last || (t - Date.parse(last + 'T00:00:00Z')) / 86_400_000 > MISSING_DAYS
    const openAlerts = notices.filter((n) => n.memberId === member.id && !n.readBy.includes(fin) && !n.sessionCancelled).length
    return { member, last, missing, openAlerts }
  }).sort((a, b) => b.openAlerts - a.openAlerts || Number(b.missing) - Number(a.missing) || a.member.name.localeCompare(b.member.name))
}

export type NoteError = 'empty' | 'too-long' | 'not-author' | 'stale' | 'not-found'

export function addNote(notes: ClinicalNote[], n: Omit<ClinicalNote, 'version'>): ClinicalNote[] | NoteError {
  const text = n.text.trim()
  if (!text) return 'empty'
  if (text.length > 4000) return 'too-long'
  return [...notes, { ...n, text, version: 0 }]
}

/** Only the author edits; the version must match (another tab may have changed it). */
export function editNote(notes: ClinicalNote[], id: string, by: string, version: number, text: string): ClinicalNote[] | NoteError {
  const n = notes.find((x) => x.id === id)
  if (!n) return 'not-found'
  if (n.by !== by) return 'not-author'
  if (n.version !== version) return 'stale'
  const t = text.trim()
  if (!t) return 'empty'
  if (t.length > 4000) return 'too-long'
  return notes.map((x) => (x.id === id ? { ...x, text: t, version: x.version + 1 } : x))
}
