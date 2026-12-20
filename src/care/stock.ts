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

/** One spelling for numbers: "2,5" = "2.5", "1,000" = "1000"; a full stop or comma after a word or number is dropped. */
const plain = (s: string) => fold(s).replace(/([1-9]\d*),(000)(?!\d)/g, '$1$2').replace(/(\d),(?=\d)/g, '$1.').replace(/[.,](?!\d)|(?<!\d)[.,]/g, ' ')

/** "Panadol 500 mg" and "panadol,  500MG." are the same; "Panadol 500 mg" and "Panadol 250 mg" are not. */
export const drugKey = (s: string) => plain(s).replace(/(\d)\s*(mq|mg|ml|mkg|mcg|q|g)(?!\p{L})/gu, (_, n, u) => n + ({ mq: 'mg', mkg: 'mcg', q: 'g' }[u as string] ?? u)).replace(/[^\p{L}\p{N}.%]+/gu, ' ').trim()

const UNIT = 'mq|mg|mkg|mcg|µg|ml|q|g|%|bv|iu'
const SHARED = new RegExp(`((?:\\d+(?:\\.\\d+)?\\s*/\\s*)+)(\\d+(?:\\.\\d+)?)\\s*(${UNIT})(?!\\p{L})`, 'gu') // 875/125 mg
const PACK = new RegExp(`(?:№|(?<![\\p{L}\\p{N}])(?:n|no|x|×))\\s*(\\d+)(?![\\d.]|\\s*(?:${UNIT})(?!\\p{L}))`, 'gu') // №20, N20, x20
const COUNT = /(?<![\d.])(\d+)(?=\s*(?:ədəd|tab|kaps|caps|ampul|pcs))/gu // 20 tablet
const STRENGTH = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${UNIT})(?!\\p{L})`, 'gu')
const BARE = /(?<![\p{L}\p{N}.])\d+(?:\.\d+)?(?![\p{L}\p{N}])/gu
/** Words that describe the form, not another product ("Extra", "Forte", "Retard" are other products). */
const FORM = /^(tab|tabl|tablet|tabletka|tabletlər|tablets|kaps|kapsul|kapsula|caps|capsule|capsules|ampul|ampula|şərbət|sirop|syrup|suspenziya|məhlul|damci|sprey|gel|krem|məlhəm|şam|toz|ədəd|pcs)$/

function parts(s: string) {
  const strengths: string[] = [], values: string[] = [], packs: string[] = [], bare: string[] = []
  const words = plain(s)
    .replace(SHARED, (_, first: string, last: string, u: string) => [...first.split('/').map((x) => x.trim()).filter(Boolean), last].map((v) => v + u).join(' / '))
    .replace(PACK, (_, n) => { packs.push(n); return ' ' })
    .replace(COUNT, (n) => { packs.push(n); return ' ' })
    .replace(STRENGTH, (_, n: string, u: string) => {
      const [k, unit] = { q: [1000, 'mg'], g: [1000, 'mg'], mkg: [0.001, 'mg'], mcg: [0.001, 'mg'], 'µg': [0.001, 'mg'], mq: [1, 'mg'], bv: [1, 'iu'] }[u] as [number, string] ?? [1, u]
      strengths.push(Number((Number(n) * k).toFixed(6)) + unit); values.push(String(Number(n))); return ' '
    })
    .replace(BARE, (n) => { bare.push(String(Number(n))); return ' ' })
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  return { strengths, values, packs, bare, words }
}
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

/**
 * Is this row the medicine that was asked for? When the search names a strength, every strength must be equal and in the same order,
 * a pack size ("№20") never counts as a strength, and a name with another product word ("Extra") is another medicine.
 * In doubt the answer is no: the visitor then sees "not known, call the pharmacy" instead of a wrong "in stock".
 */
export function matches(name: string, query: string): boolean {
  const key = drugKey(query)
  if (key.length < 2) return false
  if (key === drugKey(name)) return true
  const q = parts(query), n = parts(name)
  if (!q.words.length) return false
  const unfinished = /\p{L}$/u.test(query.trim()) ? q.words.length - 1 : -1 // the word being typed
  if (!q.words.every((w, i) => n.words.some((x) => x === w || (i === unfinished && x.startsWith(w))))) return false
  if (!q.packs.every((p) => n.packs.includes(p))) return false
  if (!q.strengths.length && !q.bare.length) return true
  const strength = q.strengths.length ? same(q.strengths, n.strengths) && q.bare.every((b) => n.packs.includes(b) || n.bare.includes(b)) : same(q.bare, n.values)
  return strength && n.words.every((x) => FORM.test(x) || q.words.some((w, i) => x === w || (i === unfinished && x.startsWith(w))))
}

/**
 * An old list or a drug missing from the list is "unknown", never "out": a list may be incomplete.
 * A row without a quantity is "unknown" too: the pharmacy did not say that it has any (A260).
 */
export function availability(list: StockList | undefined, query: string, now: Date): { status: Availability; items: StockItem[] } {
  const items = list?.items.filter((i) => matches(i.name, query)) ?? []
  if (!list || !items.length || !isFresh(list, now)) return { status: 'unknown', items }
  return { status: items.some((i) => i.qty !== null && i.qty > 0) ? 'in' : items.every((i) => i.qty === 0) ? 'out' : 'unknown', items }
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
