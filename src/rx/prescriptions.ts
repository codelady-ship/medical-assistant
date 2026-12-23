/**
 * #13 prototype prescriptions — mirrors backend PrescriptionService.
 * draft → (same doctor) approve with a MOCK signature → revoke with a reason. Approved content never changes.
 * Only a doctor treating the member writes; psychologists, patients, admins never do (A181).
 * Controlled drugs need a configured maximum validity; with none configured they cannot be approved.
 */
export interface Prescription {
  id: string
  memberId: string
  prescriberFin: string
  drug: string
  ingredient: string
  dose: string
  regimen: string
  durationDays: number
  quantity: number
  refills: number
  validUntil: string // YYYY-MM-DD
  controlled: boolean
  status: 'draft' | 'approved' | 'revoked'
  approvedAt?: string
  signature?: string
  revokeReason?: string
}

export type RxDraft = Pick<Prescription, 'drug' | 'ingredient' | 'dose' | 'regimen' | 'durationDays' | 'quantity' | 'refills' | 'validUntil' | 'controlled'>

/** Owner decision pending: no legal maximum validity for controlled drugs is configured in the demo. */
export const CONTROLLED_MAX_DAYS: number | null = null

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

export function validateDraft(d: RxDraft, today: string): string | null {
  if (d.drug.trim().length < 2) return 'Dərmanın adını yazın'
  if (d.ingredient.trim().length < 2) return 'Təsiredici maddəni yazın'
  if (!d.dose.trim()) return 'Dozanı yazın'
  if (d.regimen.trim().length < 2) return 'Qəbul rejimini yazın'
  if (!(d.durationDays >= 1 && d.durationDays <= 365)) return 'Müddət 1–365 gün olmalıdır'
  if (!(d.quantity >= 1 && d.quantity <= 1000)) return 'Miqdar 1–1000 olmalıdır'
  if (!(d.refills >= 0 && d.refills <= 12)) return 'Təkrar 0–12 olmalıdır'
  if (![d.durationDays, d.quantity, d.refills].every(Number.isInteger)) return 'Müddət, miqdar və təkrar tam ədəd olmalıdır'
  if (!d.validUntil || d.validUntil <= today || days(today, d.validUntil) > 365) return 'Etibarlılıq tarixi gələcəkdə və 1 il içində olmalıdır'
  return null
}

export function canPrescribe(role: string, treating: boolean): boolean {
  return role === 'doctor' && treating
}

/** Not a cryptographic or legal signature — a visible marker that this is a mock. */
function mockSignature(s: string): string {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return 'MOCK-' + (h >>> 0).toString(16).padStart(8, '0')
}

export function approve(rx: Prescription, fin: string, now: string, controlledMaxDays = CONTROLLED_MAX_DAYS): Prescription {
  if (rx.prescriberFin !== fin) throw new Error('Yalnız resepti yazan həkim təsdiqləyə bilər')
  if (rx.status !== 'draft') throw new Error('Resept artıq ' + rx.status)
  if (rx.controlled) {
    if (!controlledMaxDays) throw new Error('Nəzarətli dərman qaydaları (maksimum müddət) təyin edilməyib — təsdiq mümkün deyil')
    if (days(now.slice(0, 10), rx.validUntil) > controlledMaxDays) throw new Error(`Nəzarətli resept ən çox ${controlledMaxDays} gün etibarlı ola bilər`)
  }
  const content = [rx.id, rx.memberId, fin, rx.drug, rx.ingredient, rx.dose, rx.regimen, rx.durationDays, rx.quantity, rx.refills, rx.validUntil, rx.controlled, now].join('|')
  return { ...rx, status: 'approved', approvedAt: now, signature: mockSignature(content) }
}

export function revokeRx(rx: Prescription, fin: string, reason: string): Prescription {
  if (rx.prescriberFin !== fin) throw new Error('Yalnız resepti yazan həkim ləğv edə bilər')
  if (rx.status !== 'approved') throw new Error('Yalnız təsdiqlənmiş resept ləğv olunur')
  if (reason.trim().length < 3) throw new Error('Səbəb yazın')
  return { ...rx, status: 'revoked', revokeReason: reason.trim() }
}

/** The patient side sees approved and revoked prescriptions; drafts only their author. */
export const visibleRx = (all: Prescription[], memberId: string, fin: string) =>
  all.filter((r) => r.memberId === memberId && (r.status !== 'draft' || r.prescriberFin === fin))
