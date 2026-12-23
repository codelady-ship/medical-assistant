import type { CredEvent, Pro } from '../types'

/** #17 A248: credential statuses. Derived from the stored flags so old saved data keeps working. */
export type CredStatus = 'yoxlamada' | 'təsdiqli' | 'dayandırılıb'

export function credStatus(p: Pro): CredStatus {
  if (p.suspended) return 'dayandırılıb'
  return p.verified ? 'təsdiqli' : 'yoxlamada'
}

/** A249: only verified, not suspended specialists are listed and bookable. */
export const bookable = (p: Pro) => credStatus(p) === 'təsdiqli'

/** Patient data opens only for a specialist who is verified and not suspended now. */
export const isVerifiedPro = (pros: Pro[], fin: string) => pros.some((p) => p.fin === fin && bookable(p))

/** A suspended doctor sees no patient data. A doctor without a profile is not refused here (known gap: the demo has no doctor registry). */
export const isSuspended = (pros: Pro[], fin: string) => pros.some((p) => p.fin === fin && !!p.suspended)

export type CredProblem = 'reason' | 'same' | 'self'

/** B253/B254: admin decision with a reason; the log is append-only. An admin cannot verify their own profile. */
export function setCredential(pros: Pro[], log: CredEvent[], id: string, to: CredStatus, reason: string, by: string, at: string, eid: string):
  { pros: Pro[]; log: CredEvent[] } | { problem: CredProblem } {
  const p = pros.find((x) => x.id === id)
  if (!p) return { problem: 'same' }
  if (reason.trim().length < 3) return { problem: 'reason' }
  if (p.fin === by) return { problem: 'self' }
  const from = credStatus(p)
  if (from === to) return { problem: 'same' }
  const next = pros.map((x) => (x.id === id ? { ...x, verified: to === 'təsdiqli', suspended: to === 'dayandırılıb' } : x))
  return { pros: next, log: [...log, { id: eid, proId: id, from, to, reason: reason.trim(), by, at }] }
}

/** Editing a verified profile sends it back to review (A247). Suspended profiles cannot be edited. */
export function afterOwnEdit(prev: Pro | undefined, next: Pro): Pro {
  if (!prev) return { ...next, verified: false, suspended: false }
  if (prev.suspended) return prev
  const changed = (['name', 'specialty', 'license', 'hospital'] as const).some((k) => prev[k] !== next[k])
  return { ...next, verified: changed ? false : prev.verified, suspended: false }
}

/** B255: clinics derived from specialist profiles. */
export function clinics(pros: Pro[]): { name: string; sector: Pro['sector']; address: string; verified: number; total: number }[] {
  const by = new Map<string, { name: string; sector: Pro['sector']; address: string; verified: number; total: number }>()
  for (const p of pros) {
    const name = p.hospital.trim()
    if (!name) continue
    const c = by.get(name) ?? { name, sector: p.sector, address: p.address, verified: 0, total: 0 }
    c.total++
    if (bookable(p)) c.verified++
    by.set(name, c)
  }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name, 'az'))
}
