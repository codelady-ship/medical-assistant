import { fold } from '../urgent'

/**
 * Pharmacy stock list. A pharmacy uploads a PDF, AI copies the rows, and the pharmacist checks and confirms them.
 * A260: "in stock" is shown only while the confirmation is fresh; after that the answer is "ask the pharmacy".
 * The price is the one the pharmacy wrote in its list (owner decision 2026-12-19), shown with its date. No patient data.
 */
export interface StockItem { name: string; qty: number | null; price: number | null } // null: the list does not say it
export interface StockList { pharmacyId: string; confirmedAt: string; items: StockItem[] }
export type Availability = 'in' | 'out' | 'unknown'

export const STOCK_FRESH_HOURS = 24
export const MAX_STOCK_ITEMS = 500

export const isFresh = (s: Pick<StockList, 'confirmedAt'>, now: Date) => {
  const age = now.getTime() - new Date(s.confirmedAt).getTime()
  return age >= 0 && age <= STOCK_FRESH_HOURS * 3_600_000
}

/** "Panadol 500 mg" and "panadol  500MG" are the same; "Panadol 500 mg" and "Panadol 250 mg" are not. */
export const drugKey = (s: string) => fold(s).replace(/(\d)[\s]*(mq|mg|ml|mkg|mcg|q|g)(?![a-z])/g, (_, n, u) => n + ({ mq: 'mg', mkg: 'mcg', q: 'g' }[u as string] ?? u)).replace(/[^\p{L}\p{N}.,%]+/gu, ' ').trim()

/** Every word of the search must be a word of the name (the last one may be unfinished); "500" also finds "500 mg". */
export function matches(name: string, query: string): boolean {
  const q = drugKey(query).split(' ').filter(Boolean), words = drugKey(name).split(' ')
  return q.length > 0 && q.join('').length >= 2 && q.every((w, i) => words.some((x) => x === w || (/^\d+([.,]\d+)?$/.test(w) && /^(mg|mcg|ml|g)$/.test(x.startsWith(w) ? x.slice(w.length) : '')) || (i === q.length - 1 && !/\d/.test(w) && x.startsWith(w))))
}

/** An old list or a drug missing from the list is "unknown", never "out": a list may be incomplete. */
export function availability(list: StockList | undefined, query: string, now: Date): { status: Availability; items: StockItem[] } {
  const items = list?.items.filter((i) => matches(i.name, query)) ?? []
  if (!list || !items.length || !isFresh(list, now)) return { status: 'unknown', items }
  return { status: items.some((i) => i.qty === null || i.qty > 0) ? 'in' : 'out', items }
}

/** Rows checked by the pharmacist → a new list. Bad rows stop the confirmation instead of disappearing. */
export function confirmStock(pharmacyId: string, rows: { name: string; qty: string; price: string }[], now: Date): StockList {
  const used = rows.filter((r) => r.name.trim() || r.qty.trim() || r.price.trim())
  if (!used.length) throw new Error('Siyahı boşdur')
  if (used.length > MAX_STOCK_ITEMS) throw new Error(`Bir siyahıda ən çoxu ${MAX_STOCK_ITEMS} dərman ola bilər`)
  const seen = new Map<string, number>()
  const items = used.map((r, i) => {
    const name = r.name.trim().slice(0, 120), q = r.qty.trim(), p = r.price.trim().replace(',', '.')
    if (name.length < 2) throw new Error(`${i + 1}-ci sətir: dərmanın adını yazın`)
    if (q && !/^\d{1,6}$/.test(q)) throw new Error(`${name}: miqdar tam ədəd olmalıdır`)
    if (p && !(/^\d{1,5}(\.\d{1,2})?$/.test(p) && Number(p) > 0)) throw new Error(`${name}: qiyməti manatla yazın, məsələn 4,50`)
    const k = drugKey(name)
    if (seen.has(k)) throw new Error(`${name} iki dəfə yazılıb (${seen.get(k)! + 1}-ci və ${i + 1}-ci sətir)`)
    seen.set(k, i)
    return { name, qty: q ? Number(q) : null, price: p ? Number(p) : null }
  })
  return { pharmacyId, confirmedAt: now.toISOString(), items }
}
