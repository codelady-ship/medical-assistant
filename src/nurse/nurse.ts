import type { Member } from '../types'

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
const same = (a: string, b: string) => a.trim().toLocaleLowerCase('az') === b.trim().toLocaleLowerCase('az')

/** 'repeat' = this medicine is already recorded for the patient on that day, by any nurse; the nurse has to confirm. */
export function giveDose(d: NurseData, nurseFin: string, x: DoseInput, id: string, now: string, confirmed = false): NurseData | DoseError {
  if (!hasConsent(d, x.memberId, nurseFin)) return 'no-access'
  if (x.drug.trim().length < 2) return 'drug'
  if (!x.dose.trim()) return 'dose'
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(x.at)) return 'time'
  if (x.at > now) return 'future'
  if (!confirmed && d.given.some((g) => !g.cancelled && g.memberId === x.memberId && g.at.slice(0, 10) === x.at.slice(0, 10) && same(g.drug, x.drug))) return 'repeat'
  return { ...d, given: [...d.given, { id, nurseFin, memberId: x.memberId, drug: x.drug.trim(), dose: x.dose.trim(), note: x.note.trim(), at: x.at }] }
}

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
  d.given.filter((g) => g.nurseFin === nurseFin && g.at.startsWith(day) && hasConsent(d, g.memberId, nurseFin)).sort(newest)
export const nurseName = (d: NurseData, fin: string) => d.names[fin] || fin
