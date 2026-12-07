// Dialysis entry: validation that mirrors the server (B132) and a rule-based chat-text reader
// with preview + confirmation (B137). The reader is NOT AI; nothing is saved without confirmation.
import type { DialysisReading } from '../types'

export type Draft = Partial<Pick<DialysisReading,
  'weightBefore' | 'weightAfter' | 'sysBefore' | 'diaBefore' | 'sysAfter' | 'diaAfter' | 'pulse' | 'ufLiters'>> & { feelsBad?: boolean }

export const REQUIRED = ['weightBefore', 'weightAfter', 'sysBefore', 'diaBefore', 'sysAfter', 'diaAfter', 'pulse'] as const

const RANGES: Record<string, [number, number]> = {
  weightBefore: [20, 300], weightAfter: [20, 300], sysBefore: [40, 300], sysAfter: [40, 300],
  diaBefore: [20, 200], diaAfter: [20, 200], pulse: [20, 250], ufLiters: [0, 10],
}

export type Problem = { field?: string; code: 'required' | 'range' | 'bp' | 'future' }

/** Same rules as the API (DialysisController/Validation): data-entry checks, not clinical limits. */
export function validate(d: Draft, date: string, today = new Date().toISOString().slice(0, 10)): Problem[] {
  const out: Problem[] = []
  for (const f of REQUIRED) if (d[f] === undefined || Number.isNaN(d[f])) out.push({ field: f, code: 'required' })
  for (const [f, [lo, hi]] of Object.entries(RANGES)) {
    const v = d[f as keyof Draft] as number | undefined
    if (v !== undefined && !Number.isNaN(v) && (v < lo || v > hi)) out.push({ field: f, code: 'range' })
  }
  if (d.sysBefore !== undefined && d.diaBefore !== undefined && d.sysBefore <= d.diaBefore) out.push({ field: 'sysBefore', code: 'bp' })
  if (d.sysAfter !== undefined && d.diaAfter !== undefined && d.sysAfter <= d.diaAfter) out.push({ field: 'sysAfter', code: 'bp' })
  if (date > today) out.push({ code: 'future' })
  return out
}

export const num = (s: string) => {
  const t = s.trim().replace(',', '.')
  return t === '' ? undefined : Number(t)
}

const N = String.raw`(\d{1,3}(?:[.,]\d{1,2})?)`
const BP = String.raw`(\d{2,3})\s*[/\\-]\s*(\d{2,3})`

/**
 * Reads values from a short message such as
 * "çəki əvvəl 64,2 sonra 62; təzyiq əvvəl 145/88 sonra 128/79; nəbz 76; maye 2.1 l; özümü pis hiss edirəm".
 * Returns only what it recognised; the user reviews and corrects the preview before saving.
 */
export function readChat(text: string): Draft {
  const t = text.toLowerCase().replace(/ə/g, 'e').replace(/ç/g, 'c').replace(/ş/g, 's').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ğ/g, 'g')
  const d: Draft = {}
  const n = (s?: string) => (s === undefined ? undefined : Number(s.replace(',', '.')))
  const w = t.match(new RegExp(String.raw`(?:ceki|weight)[^\d]{0,20}?${N}(?:\s*kq|\s*kg)?[^\d]{0,25}?(?:sonra|after)[^\d]{0,10}?${N}`))
  if (w) { d.weightBefore = n(w[1]); d.weightAfter = n(w[2]) }
  const bp = t.match(new RegExp(String.raw`(?:tezyiq|bp|pressure)[^\d]{0,20}?${BP}[^\d]{0,25}?(?:sonra|after)[^\d]{0,10}?${BP}`))
  if (bp) { d.sysBefore = n(bp[1]); d.diaBefore = n(bp[2]); d.sysAfter = n(bp[3]); d.diaAfter = n(bp[4]) }
  const p = t.match(new RegExp(String.raw`(?:nebz|pulse)[^\d]{0,10}?(\d{2,3})`))
  if (p) d.pulse = n(p[1])
  const uf = t.match(new RegExp(String.raw`(?:maye|fluid|uf)[^\d]{0,20}?(\d{1,5}(?:[.,]\d{1,2})?)\s*(ml|litr|l)?(?![a-z])`))
  if (uf) { const v = n(uf[1])!; d.ufLiters = uf[2] === 'ml' || v > 20 ? Math.round(v) / 1000 : v }
  if (/(pis hiss|ozumu pis|bas gicell|unwell|feel bad|feel sick)/.test(t)) d.feelsBad = true
  return d
}
