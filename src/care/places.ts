import { bookable } from '../directory/directory'
import { DEMO_PHARMACIES } from '../pharmacy/pharmacy'
import type { Pro } from '../types'
import { availability, type Availability, type StockItem, type StockList } from './stock'

export type Point = [lat: number, lng: number]
export type PlaceKind = 'doctor' | 'psychologist' | 'pharmacy'
export interface Place { id: string; kind: PlaceKind; name: string; detail: string; where: string; at: Point; languages: string[] }

/** Positions of the demo clinics (invented places, real districts). A clinic without a position is not put on the map. */
const CLINICS: Record<string, Point> = { 'Demo Klinika №1': [40.3771, 49.8534], 'Demo Psixoloji Mərkəz': [40.3998, 49.8549], 'Demo Dializ Mərkəzi': [40.5912, 49.6652] }

/** Approximate centres, for people who do not share their location. Stays in the browser: no address is sent anywhere. */
export const AREAS: { id: string; name: string; at: Point }[] = [
  { id: '28may', name: 'Bakı · 28 May', at: [40.3798, 49.8486] },
  { id: 'iceriseher', name: 'Bakı · İçərişəhər (Old City)', at: [40.366, 49.8316] },
  { id: 'genclik', name: 'Bakı · Gənclik', at: [40.4004, 49.8516] },
  { id: 'nerimanov', name: 'Bakı · Nərimanov', at: [40.4029, 49.8707] },
  { id: '20yanvar', name: 'Bakı · 20 Yanvar', at: [40.4043, 49.8081] },
  { id: 'hezi', name: 'Bakı · Həzi Aslanov', at: [40.3729, 49.9536] },
  { id: 'airport', name: 'Bakı · Heydər Əliyev Airport', at: [40.4675, 50.0467] },
  { id: 'sumqayit', name: 'Sumqayıt', at: [40.5897, 49.6686] },
  { id: 'gence', name: 'Gəncə', at: [40.6828, 46.3606] },
]

export function km([a, b]: Point, [c, d]: Point): number {
  const r = Math.PI / 180, h = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2
  return 12_742 * Math.asin(Math.sqrt(h))
}

/** Only verified specialists and pharmacies are shown (A249, A256). */
export function places(pros: Pro[]): Place[] {
  return [
    ...pros.filter((p) => bookable(p) && CLINICS[p.hospital]).map((p): Place => ({ id: p.id, kind: p.kind === 'psixoloq' ? 'psychologist' : 'doctor', name: p.name, detail: p.specialty, where: `${p.hospital}, ${p.address}`, at: CLINICS[p.hospital], languages: p.languages })),
    ...DEMO_PHARMACIES.filter((p) => p.verified).map((p): Place => ({ id: p.id, kind: 'pharmacy', name: p.name, detail: p.hours, where: p.address, at: p.at, languages: p.languages })),
  ]
}

/** Invented lists, so the demo shows something before a pharmacy uploads its own. */
export function demoStock(now: Date): StockList[] {
  const confirmedAt = new Date(now.getTime() - 2 * 3_600_000).toISOString()
  return [
    { pharmacyId: 'ph1', confirmedAt, items: [{ name: 'Panadol 500 mg', qty: 24, price: 4.5 }, { name: 'Nurofen 400 mg', qty: 0, price: 9.8 }, { name: 'Omeprazol 20 mg', qty: 11, price: 6.2 }] },
    { pharmacyId: 'ph3', confirmedAt, items: [{ name: 'Panadol 500 mg', qty: 5, price: 3.9 }, { name: 'Nurofen 400 mg', qty: 8, price: 10.4 }] },
  ]
}

export interface Hit extends Place { km: number | null; stock?: { status: Availability; items: StockItem[]; confirmedAt: string | null }; price: number | null }
export type SortBy = 'distance' | 'price'

export function search({ all, kind, language, drug, from, sort, lists, now }: { all: Place[]; kind: PlaceKind; language: string; drug: string; from: Point | null; sort: SortBy; lists: StockList[]; now: Date }): Hit[] {
  const rank = { in: 0, unknown: 1, out: 2 }, asked = kind === 'pharmacy' && drug.trim().length >= 2
  const far = (h: Hit) => h.km ?? Infinity, cost = (h: Hit) => h.price ?? Infinity
  const cmp = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1)
  return all.filter((p) => p.kind === kind && (!language || p.languages.includes(language))).map((p): Hit => {
    const list = asked ? lists.find((s) => s.pharmacyId === p.id) : undefined
    const stock = asked ? { ...availability(list, drug, now), confirmedAt: list?.confirmedAt ?? null } : undefined
    // An old list, a sold-out row or a row without a quantity never competes on price
    const prices = stock?.status === 'in' ? stock.items.filter((i) => i.qty !== null && i.qty > 0 && i.price !== null).map((i) => i.price!) : []
    return { ...p, km: from ? km(from, p.at) : null, stock, price: prices.length ? Math.min(...prices) : null }
  }).sort((a, b) => (a.stock && b.stock ? rank[a.stock.status] - rank[b.stock.status] : 0)
    || (asked && sort === 'price' ? cmp(cost(a), cost(b)) : 0) || cmp(far(a), far(b)) || a.name.localeCompare(b.name))
}
