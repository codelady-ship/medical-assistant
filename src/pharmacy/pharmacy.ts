import type { StockList } from '../care/stock'
import type { Prescription } from '../rx/prescriptions'

/**
 * #18 prototype pharmacy logic — mirrors backend PharmacyService.
 * The QR text is "MA1:" + a random opaque token: no FIN, name, diagnosis or drug (A264).
 * Dispensing never exceeds quantity × (1 + refills) (A273). There is no FIN lookup for pharmacy staff (A269).
 */
export interface RxToken { rxId: string; token: string; expiresAt: string; revoked: boolean }
export interface RxDispense { rxId: string; qty: number; at: string; pharmacyId: string }
export type SupplyStatus = 'REQUESTED' | 'ACCEPTED' | 'IN_TRANSIT' | 'AVAILABLE' | 'REJECTED' | 'CANCELLED'
export interface SupplyReq { id: string; memberId: string; pharmacyId: string; drug: string; qty: number; status: SupplyStatus; at: string }
export interface DemoPharmacy { id: string; name: string; address: string; hours: string; phone: string; chain?: string; verified: boolean; staffFin: string; at: [number, number]; languages: string[] }
export interface PharmacyData { tokens: RxToken[]; dispenses: RxDispense[]; supply: SupplyReq[]; stock?: StockList[] }

export const emptyPharmacy = (): PharmacyData => ({ tokens: [], dispenses: [], supply: [] })

export const DEMO_PHARMACIES: DemoPharmacy[] = [
  { id: 'ph1', name: 'Demo Aptek №1 (demo)', address: 'Bakı (demo ünvan)', hours: '09:00–21:00', phone: '+994 12 000 00 01', chain: 'Demo Şəbəkə', verified: true, staffFin: '1APT001', at: [40.3812, 49.8461], languages: ['az', 'en', 'ru'] },
  { id: 'ph2', name: 'Yoxlanmamış Aptek (demo)', address: 'Sumqayıt (demo ünvan)', hours: '10:00–18:00', phone: '+994 18 000 00 02', verified: false, staffFin: '1APT002', at: [40.5879, 49.6701], languages: ['az'] },
  { id: 'ph3', name: 'Demo Aptek №3 (demo)', address: 'Bakı, Nərimanov (demo ünvan)', hours: '08:00–23:00', phone: '+994 12 000 00 03', verified: true, staffFin: '1APT003', at: [40.4037, 49.8688], languages: ['az', 'ru'] },
]

export const QR_PREFIX = 'MA1:'
export const QR_TTL_HOURS = 72

export function newToken(rand: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  return QR_PREFIX + [...rand(18)].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 32)
}

/** Issue a QR for an approved, still-valid prescription; any older token stops working. */
export function issueQr(d: PharmacyData, rx: Prescription, now: Date, token = newToken()): PharmacyData {
  if (rx.status !== 'approved') throw new Error('QR yalnız təsdiqlənmiş reseptə verilir')
  const validEnd = new Date(rx.validUntil + 'T23:59:59')
  if (validEnd <= now) throw new Error('Reseptin müddəti bitib')
  const ttl = new Date(now.getTime() + QR_TTL_HOURS * 3_600_000)
  const expiresAt = (ttl < validEnd ? ttl : validEnd).toISOString()
  return { ...d, tokens: [...d.tokens.map((t) => (t.rxId === rx.id ? { ...t, revoked: true } : t)), { rxId: rx.id, token, expiresAt, revoked: false }] }
}

export const dispensed = (d: PharmacyData, rxId: string) => d.dispenses.filter((x) => x.rxId === rxId).reduce((s, x) => s + x.qty, 0)
export const allowedTotal = (rx: Prescription) => rx.quantity * (1 + rx.refills)

export type Resolved = { ok: true; rx: Prescription; remaining: number } | { ok: false; reason: 'not-pharmacy' | 'unknown' | 'gone' }

export function resolve(d: PharmacyData, rxs: Prescription[], pharmacistFin: string, input: string, now: Date): Resolved {
  const ph = DEMO_PHARMACIES.find((p) => p.staffFin === pharmacistFin && p.verified)
  if (!ph) return { ok: false, reason: 'not-pharmacy' }
  const tok = d.tokens.find((t) => t.token === input.trim())
  if (!tok) return { ok: false, reason: 'unknown' }
  const rx = rxs.find((r) => r.id === tok.rxId)
  if (!rx || tok.revoked || new Date(tok.expiresAt) <= now || rx.status !== 'approved') return { ok: false, reason: 'gone' }
  return { ok: true, rx, remaining: allowedTotal(rx) - dispensed(d, rx.id) }
}

export const isAmount = (qty: number) => Number.isInteger(qty) && qty >= 1
export const AMOUNT = 'Miqdar 1 və ya daha böyük tam ədəd olmalıdır'

export function dispense(d: PharmacyData, rxs: Prescription[], pharmacistFin: string, input: string, qty: number, now: Date): PharmacyData {
  const r = resolve(d, rxs, pharmacistFin, input, now)
  if (!r.ok) throw new Error(r.reason === 'gone' ? 'QR artıq etibarlı deyil' : 'QR tapılmadı')
  if (!isAmount(qty)) throw new Error(AMOUNT)
  if (qty > r.remaining) throw new Error(`Bu reseptdə yalnız ${r.remaining} qalıb`)
  const pharmacyId = DEMO_PHARMACIES.find((p) => p.staffFin === pharmacistFin)!.id
  return { ...d, dispenses: [...d.dispenses, { rxId: r.rx.id, qty, at: now.toISOString(), pharmacyId }] }
}

/** A259: who may move a supply request where. */
const STAFF_MOVES: Record<string, SupplyStatus[]> = { REQUESTED: ['ACCEPTED', 'REJECTED'], ACCEPTED: ['IN_TRANSIT', 'REJECTED', 'AVAILABLE'], IN_TRANSIT: ['AVAILABLE'] }
export const nextMoves = (s: SupplyStatus, by: 'staff' | 'patient'): SupplyStatus[] =>
  by === 'patient' ? (['REQUESTED', 'ACCEPTED', 'IN_TRANSIT'].includes(s) ? ['CANCELLED'] : []) : STAFF_MOVES[s] ?? []

export function move(d: PharmacyData, id: string, to: SupplyStatus, by: 'staff' | 'patient'): PharmacyData {
  const r = d.supply.find((x) => x.id === id)
  if (!r || !nextMoves(r.status, by).includes(to)) throw new Error('Bu addım mümkün deyil')
  return { ...d, supply: d.supply.map((x) => (x.id === id ? { ...x, status: to } : x)) }
}

export const SUPPLY_TEXT: Record<SupplyStatus, string> = {
  REQUESTED: 'sorğu göndərilib', ACCEPTED: 'aptek qəbul etdi', IN_TRANSIT: 'yoldadır', AVAILABLE: 'aptekdə hazırdır', REJECTED: 'aptek imtina etdi', CANCELLED: 'ləğv edilib',
}
