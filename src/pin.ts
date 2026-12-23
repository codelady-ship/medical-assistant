/** PIN records of this browser and the one lock shared by every place that asks for the PIN (login, demo signature). */
const KEY = 'medasist.pins'
const SIGN_KEY = 'medasist.signfails' // a linked computer has no PIN record; it still needs a limit
const MAX = 5
const LOCK_MS = 5 * 60_000
interface Fails { fails: number; lockUntil: number }
interface PinRec extends Fails { salt: string; hash: string }

const read = <T,>(key: string): Record<string, T> => { try { const v = JSON.parse(localStorage.getItem(key) || '{}'); return v && typeof v === 'object' ? v : {} } catch { return {} } }
/** Unreadable records count as absent */
export const loadPins = () => Object.fromEntries(Object.entries(read<PinRec>(KEY)).filter(([, r]) => typeof r?.hash === 'string' && typeof r.salt === 'string'))
async function hash(pin: string, salt: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`))
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
}
export async function rememberPin(fin: string, pin: string) {
  const salt = crypto.getRandomValues(new Uint32Array(2)).join('-')
  const rec = { salt, hash: await hash(pin, salt), fails: 0, lockUntil: 0 }
  localStorage.setItem(KEY, JSON.stringify({ ...loadPins(), [fin]: rec }))
}

export type PinResult = { ok: true } | { ok: false; left: number; lockedMs: number }

/** `verify` is used only when this browser has no PIN record for the FIN. Five wrong PINs lock it for five minutes. */
export async function checkPin(fin: string, pin: string, verify?: (pin: string) => Promise<boolean>): Promise<PinResult> {
  const key = loadPins()[fin] ? KEY : SIGN_KEY
  const before = read<Partial<PinRec> & Fails>(key)[fin]
  if (before && before.lockUntil > Date.now()) return { ok: false, left: 0, lockedMs: before.lockUntil - Date.now() }
  const ok = before?.hash && before.salt ? (await hash(pin, before.salt)) === before.hash : !!verify && await verify(pin)
  const all = read<Partial<PinRec> & Fails>(key)
  // another check (a second tab) may have locked it meanwhile: that lock stays, also for a right PIN
  const locked = (all[fin]?.lockUntil ?? 0) - Date.now()
  if (locked > 0) return { ok: false, left: 0, lockedMs: locked }
  const rec = { ...all[fin], fails: ok ? 0 : (all[fin]?.fails ?? 0) + 1, lockUntil: 0 }
  if (rec.fails >= MAX) { rec.fails = 0; rec.lockUntil = Date.now() + LOCK_MS }
  localStorage.setItem(key, JSON.stringify({ ...all, [fin]: rec }))
  return ok ? { ok } : { ok: false, left: rec.lockUntil ? 0 : MAX - rec.fails, lockedMs: rec.lockUntil ? LOCK_MS : 0 }
}
