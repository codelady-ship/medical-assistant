// Bulud ehtiyat nüsxəsi + "Web versiya" qoşulması (WhatsApp Web kimi).
// Server məlumatı OXUYA BİLMİR: brauzer FİN+PIN-dən açar düzəldir (PBKDF2) və AES-GCM ilə şifrələyir.
// Server yalnız şifrəli bloku və "auth" heşini saxlayır; səhv PIN 5 dəfə → 15 dəq blok.
// Hamısı kv.mjs-dədir (Vercel-də Redis) — serverless funksiyalar arasında yaddaş itmir.
import { createHash, randomInt } from 'node:crypto'
import { kvDel, kvGet, kvSet } from './kv.mjs'

const sha = (s) => createHash('sha256').update(String(s)).digest('hex')
const err = (code, m) => Object.assign(new Error(m), { code })
const idOk = (id) => { if (!/^[0-9a-f]{64}$/.test(String(id))) throw err(400, 'id səhvdir'); return String(id) }
const B = (id) => `backup:${idOk(id)}`
// Silinmə jurnalı (#80): yalnız id heşi və vaxtlar, son 20 hadisə; yenidən açmaq onu silmir. Son hadisə açıq
// silmədirsə, server nüsxəni vermir və yenisini qəbul etmir (başqa qoşulu cihaz onu avtomatik qaytarmasın).
// PIN yoxlama heşi qəsdən saxlanmır: buna görə yenidən açmaq köhnə PIN tələb etmir, heç vaxt istifadə
// olunmamış id ilə eynidir. Köhnə məlumata giriş vermir, çünki nüsxə artıq silinib.
const D = (id) => `deleted:${idOk(id)}`
const deletions = async (id) => (await kvGet(D(id)))?.log ?? []
const isOff = (log) => log.length > 0 && !log.at(-1).resumedAt
const gone = () => err(410, 'Serverdəki nüsxə silinib, avtomatik saxlama söndürülüb')
const F = (id) => `fails:${id}`
const L = (code) => `link:${String(code).replace(/\D/g, '').slice(0, 8)}`

async function checkAuth(rec, id, auth) {
  const f = await kvGet(F(id))
  if (f?.until > Date.now()) throw err(429, `Çox səhv cəhd. ${Math.ceil((f.until - Date.now()) / 60000)} dəq sonra yenidən yoxlayın.`)
  if (rec.verifier !== sha(auth)) {
    const n = (f?.n ?? 0) + 1
    await kvSet(F(id), n >= 5 ? { n: 0, until: Date.now() + 15 * 60_000 } : { n, until: 0 }, 3600)
    throw err(403, n >= 5 ? 'Çox səhv cəhd. 15 dəqiqə gözləyin.' : `PIN səhvdir (qalan cəhd: ${5 - n})`)
  }
  if (f) await kvDel(F(id))
}

export const cloudRoutes = {
  '/api/backup/put': async ({ id, auth, iv, blob, resume }) => {
    if (!auth || !iv || typeof blob !== 'string') throw err(400, 'məlumat natamamdır')
    if (blob.length > 4_000_000) throw err(413, 'Ehtiyat nüsxə çox böyükdür')
    const log = await deletions(id)
    if (isOff(log)) {
      await kvDel(B(id)) // yarımçıq qalmış silməni tamamla
      if (resume !== true) throw gone()
      await kvSet(D(id), { log: [...log.slice(0, -1), { ...log.at(-1), resumedAt: new Date().toISOString() }] })
    }
    const rec = await kvGet(B(id))
    if (rec) await checkAuth(rec, id, auth) // başqası üzərinə yaza bilməz
    const savedAt = new Date().toISOString()
    await kvSet(B(id), { verifier: sha(auth), iv, blob, savedAt })
    // silmə ilə eyni anda gedən yazı nüsxəni geri gətirməsin
    if (isOff(await deletions(id))) { await kvDel(B(id)); throw gone() }
    return { savedAt }
  },
  '/api/backup/delete': async ({ id, auth }) => {
    const log = await deletions(id)
    if (isOff(log)) { await kvDel(B(id)); return { deleted: true } } // təkrar cəhd yarımçıq silməni tamamlayır
    const rec = await kvGet(B(id))
    if (!rec) throw err(404, 'Serverdə silinəcək nüsxə tapılmadı')
    await checkAuth(rec, id, auth) // yalnız FİN+PIN sahibi; səhv cəhdlər eyni bloka düşür
    // əvvəl qeyd, sonra silmə: paralel yazı qeydi görür, DEL alınmasa da nüsxə artıq verilmir
    await kvSet(D(id), { log: [...log, { deletedAt: new Date().toISOString() }].slice(-20) })
    await kvDel(B(id))
    return { deleted: true }
  },
  '/api/backup/get': async ({ id, auth }) => {
    const rec = isOff(await deletions(id)) ? null : await kvGet(B(id))
    if (!rec) throw err(404, 'Bu FİN üçün serverdə ehtiyat nüsxə tapılmadı')
    await checkAuth(rec, id, auth)
    return { iv: rec.iv, blob: rec.blob, savedAt: rec.savedAt }
  },
  '/api/backup/exists': async ({ id }) => {
    const rec = isOff(await deletions(id)) ? null : await kvGet(B(id))
    return { exists: !!rec, savedAt: rec?.savedAt ?? null }
  },

  /* ---- Web versiyaya qoşulma: kompüter kod/QR göstərir, telefon təsdiqləyir ---- */
  '/api/link/new': async ({ pub }) => {
    if (typeof pub !== 'string' || pub.length > 400) throw err(400, 'açar səhvdir')
    let code
    do { code = String(randomInt(0, 1e8)).padStart(8, '0') } while (await kvGet(L(code)))
    await kvSet(L(code), { pub, payload: null }, 180)
    return { code, expiresIn: 180 }
  },
  '/api/link/info': async ({ code }) => {
    const l = await kvGet(L(code))
    if (!l) throw err(404, 'Kod tapılmadı və ya vaxtı bitib')
    return { pub: l.pub }
  },
  '/api/link/approve': async ({ code, payload }) => {
    const l = await kvGet(L(code))
    if (!l) throw err(404, 'Kod tapılmadı və ya vaxtı bitib')
    if (l.payload) throw err(409, 'Bu kod artıq istifadə olunub')
    if (typeof payload !== 'object' || !payload?.data) throw err(400, 'məlumat yoxdur')
    await kvSet(L(code), { ...l, payload }, 120)
    return { ok: true }
  },
  '/api/link/poll': async ({ code }) => {
    const l = await kvGet(L(code))
    if (!l) throw err(410, 'Kodun vaxtı bitdi')
    if (!l.payload) return { ready: false }
    await kvDel(L(code)) // bir dəfəlik
    return { ready: true, payload: l.payload }
  },
}
