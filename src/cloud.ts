// Şifrəli bulud ehtiyat nüsxəsi və Web versiyaya qoşulma.
// Açar brauzerdə yaranır (FİN + PIN → PBKDF2). Server onu yalnız istifadəçi PIN bərpasını qoşanda alır (recovery/).
const enc = new TextEncoder()
const dec = new TextDecoder()
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))))
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')

export interface CloudKeys { fin: string; raw: string; auth: string; key: CryptoKey }

export async function post<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
    .catch(() => { throw new Error('Serverlə əlaqə yoxdur. İnterneti yoxlayın və yenidən cəhd edin.') }) // the browser's own text is English
  const d = await r.json().catch(() => { throw Object.assign(new Error('Xidmət cavab vermədi. Bir az sonra yenidən cəhd edin.'), { status: r.status }) })
  if (!r.ok) throw Object.assign(new Error(d.error || 'Xəta'), { status: r.status })
  return d as T
}

export const backupId = async (fin: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(`medasist-backup:${fin}`)))

async function fromRaw(fin: string, raw: Uint8Array): Promise<CloudKeys> {
  const key = await crypto.subtle.importKey('raw', raw.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt'])
  return { fin, raw: b64(raw), auth: hex(raw.slice(32).buffer), key }
}

/** FİN + PIN → 64 bayt: 32 şifrələmə açarı + 32 server üçün "auth" */
export async function deriveKeys(fin: string, pin: string): Promise<CloudKeys> {
  const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(`medasist:${fin}`), iterations: 310_000 }, base, 512)
  return fromRaw(fin, new Uint8Array(bits))
}
export const keysFromRaw = (fin: string, raw: string) => fromRaw(fin, unb64(raw))

export async function encryptBackup(k: CloudKeys, data: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k.key, enc.encode(JSON.stringify(data)))
  return { iv: b64(iv), blob: b64(ct) }
}

/* ---------- Which server copy this browser knows (so an old device never overwrites newer data) ----------
 * The data of a browser is shared by every FIN that signs in there, so the edit mark is one per browser and the known copy one per FIN. */
export const SYNC = 'medasist.sync'
const EDIT = 'medasist.edit'
/** `at`: savedAt of the last copy sent or taken. `edit`: the edit mark it contained. `sent`: ivs of the uploads whose answer has not arrived since then. */
interface Synced { at: string | null; edit: string | null; sent?: string[] }
const MAX_SENT = 20
const allSynced = (): Record<string, Synced> => { try { return JSON.parse(localStorage.getItem(SYNC) || '{}') ?? {} } catch { return {} } }
const synced = (fin: string): Synced | undefined => allSynced()[fin]
const setSynced = (fin: string, rec?: Synced) => { const all = allSynced(); if (rec) all[fin] = rec; else delete all[fin]; localStorage.setItem(SYNC, JSON.stringify(all)) }
const editMark = () => localStorage.getItem(EDIT) ?? ''
/** Call after every local change. */
export const markEdited = () => localStorage.setItem(EDIT, crypto.randomUUID())
/** Nothing was changed in this browser since the last copy sent or taken. */
const unchanged = (fin: string) => { const s = synced(fin); return !!s?.at && s.edit === editMark() }
/** The current data of this browser is in the server copy of some FIN, so replacing it here loses nothing. */
export const allSent = () => Object.keys(allSynced()).some(unchanged)
/** The data of this browser was replaced by this copy: what the other FINs knew no longer holds. */
export function adoptedCopy(fin: string, at: string) { markEdited(); localStorage.setItem(SYNC, JSON.stringify({ [fin]: { at, edit: editMark() } })) }
/** The person chose the data of this device over the copy saved at `at`: the next upload may replace exactly that copy. */
export const replaceCopy = (fin: string, at: string) => setSynced(fin, { at, edit: null })

// One upload or download at a time, also between tabs: otherwise a tab would mistake its own or its neighbour's upload for another device
let turn: Promise<unknown> = Promise.resolve()
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  if (globalThis.navigator?.locks) return navigator.locks.request('medasist.backup', job) as Promise<T>
  const mine = turn.then(job); turn = mine.catch(() => {}); return mine
}

async function put(k: CloudKeys, read: () => unknown, resume = false) {
  const edit = editMark() // the mark is read before the data: a change in between is sent again, never skipped
  const data = read()
  const known = synced(k.fin) // after the data: reading damaged data forgets the known copy
  const sent = [known?.sent ?? []].flat()
  const copy = await encryptBackup(k, data)
  const id = await backupId(k.fin)
  setSynced(k.fin, { at: known?.at ?? null, edit: known?.edit ?? null, sent: [...sent, copy.iv].slice(-MAX_SENT) })
  try {
    const r = await post<{ savedAt: string }>('/api/backup/put', { id, auth: k.auth, ...copy, savedAt: known?.at ?? null, sent, ...(resume && { resume }) }, AbortSignal.timeout(60_000))
    setSynced(k.fin, { at: r.savedAt, edit })
    return r
  } catch (e) {
    const s = (e as { status?: number }).status
    if (s && s >= 400 && s < 500) setSynced(k.fin, known) // refused: this copy is not on the server
    throw e
  }
}

export const uploadBackup = (k: CloudKeys, data: unknown, resume = false) => inTurn(() => put(k, () => data, resume))
/** Automatic saving: sends nothing when this browser has no change since the last copy (another tab may have sent it already). */
export const autoBackup = (k: CloudKeys, read: () => unknown): Promise<string> =>
  inTurn(async () => (unchanged(k.fin) ? synced(k.fin)!.at! : (await put(k, read)).savedAt))

export type Opened = { state: 'none' } | { state: 'newer' } | { state: 'same' | 'taken'; savedAt: string; /** changes made here are not on the server yet */ unsent?: boolean }
/** On sign-in: takes the server copy when it is newer and nothing was changed here. If both changed, nothing is touched ('newer').
 *  `isLocal`: the copy equals the data of this browser. `force`: the person chose the server copy. `take` writes the data and returns false if it could not (signed out meanwhile, storage full). */
export const openBackup = <T>(k: CloudKeys, take: (data: T) => boolean, force = false, isLocal: (data: T) => boolean = () => false): Promise<Opened> => inTurn(async () => {
  const c = await downloadBackup<T>(k).catch((e) => { if (e.status === 404) return null; throw e })
  if (!c) { setSynced(k.fin); return { state: 'none' } }
  const known = synced(k.fin)
  if (!force) {
    if (known?.at === c.savedAt) return { state: 'same', savedAt: c.savedAt, unsent: !unchanged(k.fin) }
    if ([known?.sent ?? []].flat().includes(c.iv)) { replaceCopy(k.fin, c.savedAt); return { state: 'same', savedAt: c.savedAt, unsent: true } } // our own upload, its answer was lost
    if (isLocal(c.data)) { setSynced(k.fin, { at: c.savedAt, edit: editMark() }); return { state: 'same', savedAt: c.savedAt } }
    if (!unchanged(k.fin)) return { state: 'newer' }
  }
  if (!take(c.data)) return { state: 'newer' }
  adoptedCopy(k.fin, c.savedAt)
  return { state: 'taken', savedAt: c.savedAt }
})

/** The server has a copy written by another device (409) */
export const isNewerCopy = (e: unknown) => (e as { status?: number } | null)?.status === 409

/** Serverdəki nüsxə silinib və saxlama söndürülüb (#80): xəta deyil, istifadəçinin seçimidir */
export const isBackupOff = (e: unknown) => (e as { status?: number } | null)?.status === 410

/** Şifrəli nüsxəni serverdən silir. Bundan sonra server yeni nüsxəni yalnız eyni açar və `resume` ilə qəbul edir. */
export const deleteBackup = async (k: CloudKeys) => post<{ deleted: true }>('/api/backup/delete', { id: await backupId(k.fin), auth: k.auth })

export async function downloadBackup<T>(k: CloudKeys): Promise<{ data: T; savedAt: string; iv: string }> {
  const r = await post<{ iv: string; blob: string; savedAt: string }>('/api/backup/get', { id: await backupId(k.fin), auth: k.auth }, AbortSignal.timeout(60_000))
  return { data: await decryptBackup<T>(k, r), savedAt: r.savedAt, iv: r.iv }
}
export async function decryptBackup<T>(k: CloudKeys, r: { iv: string; blob: string }): Promise<T> {
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(r.iv) }, k.key, unb64(r.blob)))) as T
}

export const backupExists = async (fin: string) => post<{ exists: boolean; savedAt: string | null }>('/api/backup/exists', { id: await backupId(fin) })

/* ---------- Web versiya: kompüter ↔ telefon (ECDH ilə uçdan-uca şifrəli ötürmə) ---------- */

async function shared(priv: CryptoKey, pubB64: string) {
  const pub = await crypto.subtle.importKey('raw', unb64(pubB64), { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  return crypto.subtle.deriveKey({ name: 'ECDH', public: pub }, priv, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

/** Kompüter: yeni qoşulma kodu */
export async function startLink() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey'])
  const pub = b64(await crypto.subtle.exportKey('raw', kp.publicKey))
  const { code } = await post<{ code: string }>('/api/link/new', { pub })
  return { code, priv: kp.privateKey }
}

/** Kompüter: telefon təsdiqləyənə qədər gözləyir */
export async function pollLink(code: string, priv: CryptoKey): Promise<{ fin: string; raw: string; role: string } | null> {
  const r = await post<{ ready: boolean; payload?: { pub: string; iv: string; data: string } }>('/api/link/poll', { code })
  if (!r.ready || !r.payload) return null
  const k = await shared(priv, r.payload.pub)
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(r.payload.iv) }, k, unb64(r.payload.data))
  return JSON.parse(dec.decode(pt))
}

/** Telefon: kodu təsdiqləyir — açarı yalnız kompüterin açarı ilə şifrələyib göndərir */
export async function approveLink(code: string, keys: CloudKeys, role: string) {
  const { pub } = await post<{ pub: string }>('/api/link/info', { code })
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey'])
  const k = await shared(kp.privateKey, pub)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, enc.encode(JSON.stringify({ fin: keys.fin, raw: keys.raw, role })))
  await post('/api/link/approve', { code, payload: { pub: b64(await crypto.subtle.exportKey('raw', kp.publicKey)), iv: b64(iv), data: b64(data) } })
}
