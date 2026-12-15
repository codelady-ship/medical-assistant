// Şifrəli bulud ehtiyat nüsxəsi və Web versiyaya qoşulma.
// Açar brauzerdə yaranır (FİN + PIN → PBKDF2). Server onu yalnız istifadəçi PIN bərpasını qoşanda alır (recovery/).
const enc = new TextEncoder()
const dec = new TextDecoder()
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))))
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')

export interface CloudKeys { fin: string; raw: string; auth: string; key: CryptoKey }

export async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const d = await r.json().catch(() => ({ error: 'Server cavab vermədi' }))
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

export async function uploadBackup(k: CloudKeys, data: unknown, resume = false) {
  return post<{ savedAt: string }>('/api/backup/put', { id: await backupId(k.fin), auth: k.auth, ...(await encryptBackup(k, data)), ...(resume && { resume }) })
}

/** Serverdəki nüsxə silinib və saxlama söndürülüb (#80): xəta deyil, istifadəçinin seçimidir */
export const isBackupOff = (e: unknown) => (e as { status?: number } | null)?.status === 410

/** Şifrəli nüsxəni serverdən silir. Bundan sonra server yeni nüsxəni yalnız eyni açar və `resume` ilə qəbul edir. */
export const deleteBackup = async (k: CloudKeys) => post<{ deleted: true }>('/api/backup/delete', { id: await backupId(k.fin), auth: k.auth })

export async function downloadBackup<T>(k: CloudKeys): Promise<{ data: T; savedAt: string }> {
  const r = await post<{ iv: string; blob: string; savedAt: string }>('/api/backup/get', { id: await backupId(k.fin), auth: k.auth })
  return { data: await decryptBackup<T>(k, r), savedAt: r.savedAt }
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
