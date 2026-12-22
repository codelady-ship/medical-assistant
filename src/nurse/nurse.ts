import type { DialysisReading, Member } from '../types'

/**
 * Nurse desk (prototype logic). The FIN only finds a patient; the record opens with the consent that the patient or the
 * account owner gave to this nurse, and closes when the consent is withdrawn. The medicine log is a record of what was
 * given: it never suggests a medicine or a dose. Entries are not deleted, only cancelled with a reason by their author.
 */
export interface NurseConsent { memberId: string; nurseFin: string; at: string }
/** Demo stand-in: the PIN is asked again. A real SİMA signature needs a contract and an integration, and is not connected. */
export type Signature = 'DEMO-PIN'
export interface GivenDose {
  id: string; memberId: string; nurseFin: string
  nurseName?: string // as it was when the entry was made
  drug: string; dose: string; note: string
  at: string // local time, YYYY-MM-DDTHH:MM
  cancelled?: { at: string; reason: string; signature: Signature }
}
export interface NurseData { consents: NurseConsent[]; given: GivenDose[]; names: Record<string, string>; since: Record<string, number> }

export const DEMO_NURSE = '4NRS004'
export const emptyNurse = (): NurseData => ({ consents: [], given: [], names: {}, since: {} })
/** Demo: the invented patient has already allowed one invented nurse, so the desk can be tried at once. */
export const demoNurse = (members: Member[]): NurseData => {
  const demo = members.find((m) => m.id === 'demo1')
  return demo ? { ...emptyNurse(), consents: [{ memberId: demo.id, nurseFin: DEMO_NURSE, at: '2026-12-01' }], names: { [DEMO_NURSE]: 'Nigar (demo)' } } : emptyNurse()
}

const pad = (n: number) => String(n).padStart(2, '0')
/** The nurse's own clock: in Baku the UTC date is still yesterday until 04:00. */
export const localNow = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`

export const hasConsent = (d: NurseData, memberId: string, nurseFin: string) => d.consents.some((c) => c.memberId === memberId && c.nurseFin === nurseFin)
/** Who may allow a nurse: the patient or the account owner, never another relative. */
export const mayConsent = (m: Member, fin: string) => m.ownerFin === fin || m.fin === fin

export function allow(d: NurseData, m: Member, byFin: string, nurseFin: string, at: string): NurseData {
  if (!mayConsent(m, byFin) || nurseFin === m.fin || hasConsent(d, m.id, nurseFin)) return d
  return { ...d, consents: [...d.consents, { memberId: m.id, nurseFin, at }] }
}
export const withdraw = (d: NurseData, m: Member, byFin: string, nurseFin: string): NurseData =>
  mayConsent(m, byFin) ? { ...d, consents: d.consents.filter((c) => !(c.memberId === m.id && c.nurseFin === nurseFin)) } : d

export const myPatients = (d: NurseData, members: Member[], nurseFin: string) => members.filter((m) => hasConsent(d, m.id, nurseFin))
/** Undefined both for an unknown FIN and for a missing consent: the answer must not reveal who is a patient. */
export const findPatient = (d: NurseData, members: Member[], nurseFin: string, fin: string) => myPatients(d, members, nurseFin).find((m) => m.fin === fin)

export type DoseError = 'no-access' | 'drug' | 'dose' | 'time' | 'future' | 'repeat'
export type DoseInput = Pick<GivenDose, 'memberId' | 'drug' | 'dose' | 'note' | 'at'>
/** Latin I and Turkic İ/ı count as one letter: "Insulin", "INSULIN" and "insulin" are the same medicine. */
const fold = (x: string) => x.trim().replace(/[İIı]/g, 'i').toLowerCase().replace(/\s+/g, ' ')
/** DEMO value, waiting for a clinician's decision: how close two records of one medicine must be to ask again. */
export const REPEAT_HOURS = 12
const hoursApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 3_600_000
/** The latest record of this medicine for the patient on the same day or within REPEAT_HOURS, by any nurse. */
export const findRepeat = (d: NurseData, x: Pick<DoseInput, 'memberId' | 'drug' | 'at'>) =>
  patientLog(d, x.memberId).find((g) => !g.cancelled && fold(g.drug) === fold(x.drug) && (g.at.slice(0, 10) === x.at.slice(0, 10) || hoursApart(g.at, x.at) <= REPEAT_HOURS))

/** 'repeat' = see findRepeat; the nurse has to confirm. 'time' also refuses a mistyped year. */
export function giveDose(d: NurseData, nurseFin: string, x: DoseInput, id: string, now: string, confirmed = false): NurseData | DoseError {
  if (!hasConsent(d, x.memberId, nurseFin)) return 'no-access'
  if (x.drug.trim().length < 2) return 'drug'
  if (!x.dose.trim()) return 'dose'
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(x.at) || Number(x.at.slice(0, 4)) < Number(now.slice(0, 4)) - 1) return 'time'
  if (x.at > now) return 'future'
  if (!confirmed && findRepeat(d, x)) return 'repeat'
  return { ...d, given: [...d.given, { id, nurseFin, nurseName: d.names[nurseFin] || undefined, memberId: x.memberId, drug: x.drug.trim(), dose: x.dose.trim(), note: x.note.trim(), at: x.at }] }
}

/** #103 the same rule for a dialysis session the nurse entered: only the author, once, with a reason and a signature. */
export function cancelReading(list: DialysisReading[], nurseFin: string, id: string, reason: string, at: string, signature: Signature | null): DialysisReading[] | null {
  const r = list.find((x) => x.id === id)
  if (!r || r.by !== nurseFin || r.cancelled || !signature || reason.trim().length < 3) return null
  return list.map((x) => (x.id === id ? { ...x, cancelled: { at, reason: reason.trim().slice(0, 200), signature } } : x))
}
/** #111 notices raised by a session that is now cancelled: kept and marked, never removed. */
export const markNotices = <N extends { readingId?: string; sessionCancelled?: { at: string; reason: string } }>(notices: N[], readings: DialysisReading[], id: string): N[] => {
  const c = readings.find((r) => r.id === id)?.cancelled
  return c ? notices.map((n) => (n.readingId === id && !n.sessionCancelled ? { ...n, sessionCancelled: { at: c.at, reason: c.reason } } : n)) : notices
}
/** Cancelled sessions are kept for the record but never feed trends, alerts or counts. */
export const liveReadings = <T extends { cancelled?: unknown }>(list: T[]) => list.filter((r) => !r.cancelled)

/** Only the author, only once, with a reason and a signature; the entry stays visible as cancelled. */
export function cancelDose(d: NurseData, nurseFin: string, id: string, reason: string, at: string, signature: Signature | null): NurseData | null {
  const g = d.given.find((x) => x.id === id)
  if (!g || g.nurseFin !== nurseFin || g.cancelled || !signature || reason.trim().length < 3) return null
  return { ...d, given: d.given.map((x) => (x.id === id ? { ...x, cancelled: { at, reason: reason.trim(), signature } } : x)) }
}

const newest = (a: GivenDose, b: GivenDose) => b.at.localeCompare(a.at)
export const patientLog = (d: NurseData, memberId: string) => d.given.filter((g) => g.memberId === memberId).sort(newest)
/** One nurse's own day, limited to patients whose consent is still valid. */
export const dayLog = (d: NurseData, nurseFin: string, day: string) =>
  d.given.filter((g) => !!day && g.nurseFin === nurseFin && g.at.startsWith(day) && hasConsent(d, g.memberId, nurseFin)).sort(newest)
/**
 * #103 A name is shown to others with "name not checked" beside it, so it must not say the opposite itself: brackets, ticks,
 * hidden characters and words such as "yoxlanıb" or "verified" are left out. Done when shown: old entries keep what was typed.
 */
// Whole words only: "Təsdiq" is also a person's name. A word list cannot catch every spelling; the badge is always there.
const CLAIM = /^(yoxlan\p{L}*|yoxlamiş|yoxlayib|t[əe]sdiql\p{L}*|(un)?(checked|verified)|approved|confirmed)$/u
export const cleanName = (name = '') => {
  const words = name.normalize('NFKC').replace(/\p{Default_Ignorable_Code_Point}/gu, '').replace(/[^\p{L}\p{M}\s.'’-]/gu, ' ').split(/\s+/)
  const clean = words.filter((w) => w && !fold(w).split(/[.'’-]/).some((part) => CLAIM.test(part))).join(' ')
  return /\p{L}/u.test(clean) ? clean : ''
}
