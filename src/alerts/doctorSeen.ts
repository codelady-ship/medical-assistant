import type { LimitSet, Notice } from '../types'

/**
 * #66 Doctor-seen status and empty states for the family. Uses the existing acknowledgement
 * (doctor presses "Qəbul etdim"); clinical logic is unchanged. Display only.
 */
export type SeenStatus = { kind: 'seen'; at: string } | { kind: 'notSeen' } | { kind: 'noDoctor' }
export type CareGap = 'noDoctor' | 'noLimits' | null

/** A doctor is connected when any doctor has this member in their patient list (server: care relationship). */
export const doctorConnected = (myPatients: Record<string, string[]>, memberId: string) =>
  Object.values(myPatients).some((ids) => ids.includes(memberId))

export function seenStatus(n: Notice, connected: boolean): SeenStatus {
  if (n.doctorSeen) return { kind: 'seen', at: n.doctorSeen.at }
  return connected ? { kind: 'notSeen' } : { kind: 'noDoctor' }
}

/** First doctor acknowledgement is recorded with its time; later ones only add the reader. */
export function ackByDoctor(n: Notice, fin: string, at: string): Notice {
  const readBy = n.readBy.includes(fin) ? n.readBy : [...n.readBy, fin]
  return { ...n, readBy, doctorSeen: n.doctorSeen ?? { fin, at } }
}

export function careGap(myPatients: Record<string, string[]>, sets: LimitSet[], memberId: string): CareGap {
  if (!doctorConnected(myPatients, memberId)) return 'noDoctor'
  return sets.some((s) => s.memberId === memberId && s.status === 'active') ? null : 'noLimits'
}
