// Bulud ehtiyat nüsxəsi + "Web versiya" qoşulması (WhatsApp Web kimi).
// Server məlumatı OXUYA BİLMİR: brauzer FİN+PIN-dən açar düzəldir (PBKDF2) və AES-GCM ilə şifrələyir.
// Server yalnız şifrəli bloku və "auth" heşini saxlayır; səhv PIN 5 dəfə → 15 dəq blok.
import { createHash, randomInt } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'backups')
await mkdir(DIR, { recursive: true })
const sha = (s) => createHash('sha256').update(String(s)).digest('hex')
const err = (code, m) => Object.assign(new Error(m), { code })
const file = (id) => {
  if (!/^[0-9a-f]{64}$/.test(String(id))) throw err(400, 'id səhvdir')
  return path.join(DIR, `${id}.json`)
}
const read = async (id) => JSON.parse(await readFile(file(id), 'utf8').catch(() => 'null'))
const fails = new Map() // id → {n, until}

function checkAuth(rec, id, auth) {
  const f = fails.get(id)
  if (f?.until > Date.now()) throw err(429, `Çox səhv cəhd. ${Math.ceil((f.until - Date.now()) / 60000)} dəq sonra yenidən yoxlayın.`)
  if (rec.verifier !== sha(auth)) {
    const n = (f?.n ?? 0) + 1
    fails.set(id, n >= 5 ? { n: 0, until: Date.now() + 15 * 60_000 } : { n, until: 0 })
    throw err(403, n >= 5 ? 'Çox səhv cəhd. 15 dəqiqə gözləyin.' : `PIN səhvdir (qalan cəhd: ${5 - n})`)
  }
  fails.delete(id)
}

export const cloudRoutes = {
  '/api/backup/put': async ({ id, auth, iv, blob }) => {
    if (!auth || !iv || typeof blob !== 'string') throw err(400, 'məlumat natamamdır')
    if (blob.length > 9_000_000) throw err(413, 'Ehtiyat nüsxə çox böyükdür')
    const rec = await read(id)
    if (rec) checkAuth(rec, id, auth) // başqası üzərinə yaza bilməz
    const savedAt = new Date().toISOString()
    await writeFile(file(id), JSON.stringify({ verifier: sha(auth), iv, blob, savedAt }))
    return { savedAt }
  },
  '/api/backup/get': async ({ id, auth }) => {
    const rec = await read(id)
    if (!rec) throw err(404, 'Bu FİN üçün serverdə ehtiyat nüsxə tapılmadı')
    checkAuth(rec, id, auth)
    return { iv: rec.iv, blob: rec.blob, savedAt: rec.savedAt }
  },
  '/api/backup/exists': async ({ id }) => {
    const rec = await read(id)
    return { exists: !!rec, savedAt: rec?.savedAt ?? null }
  },

  /* ---- Web versiyaya qoşulma: kompüter kod/QR göstərir, telefon təsdiqləyir ---- */
  '/api/link/new': async ({ pub }) => {
    if (typeof pub !== 'string' || pub.length > 400) throw err(400, 'açar səhvdir')
    for (const [c, l] of links) if (l.exp < Date.now()) links.delete(c)
    let code; do { code = String(randomInt(0, 1e8)).padStart(8, '0') } while (links.has(code))
    links.set(code, { pub, payload: null, exp: Date.now() + 3 * 60_000 })
    return { code, expiresIn: 180 }
  },
  '/api/link/info': async ({ code }) => {
    const l = links.get(String(code))
    if (!l || l.exp < Date.now()) throw err(404, 'Kod tapılmadı və ya vaxtı bitib')
    return { pub: l.pub }
  },
  '/api/link/approve': async ({ code, payload }) => {
    const l = links.get(String(code))
    if (!l || l.exp < Date.now()) throw err(404, 'Kod tapılmadı və ya vaxtı bitib')
    if (l.payload) throw err(409, 'Bu kod artıq istifadə olunub')
    if (typeof payload !== 'object' || !payload?.data) throw err(400, 'məlumat yoxdur')
    l.payload = payload
    return { ok: true }
  },
  '/api/link/poll': async ({ code }) => {
    const l = links.get(String(code))
    if (!l || l.exp < Date.now()) throw err(410, 'Kodun vaxtı bitdi')
    if (!l.payload) return { ready: false }
    links.delete(String(code)) // bir dəfəlik
    return { ready: true, payload: l.payload }
  },
}
const links = new Map()
