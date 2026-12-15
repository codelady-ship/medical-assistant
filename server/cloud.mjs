// Bulud ehtiyat nüsxəsi + "Web versiya" qoşulması (WhatsApp Web kimi).
// Brauzer FİN+PIN-dən açar düzəldir (PBKDF2) və AES-GCM ilə şifrələyir.
// Server yalnız şifrəli bloku və "auth" heşini saxlayır; səhv PIN 5 dəfə → 15 dəq blok.
// Hamısı kv.mjs-dədir (Vercel-də Redis) — serverless funksiyalar arasında yaddaş itmir.
import { createHash, randomInt } from 'node:crypto'
import { kvDel, kvGet, kvSet } from './kv.mjs'

export const sha = (s) => createHash('sha256').update(String(s)).digest('hex')
export const err = (code, m) => Object.assign(new Error(m), { code })
export const idOk = (id) => { if (!/^[0-9a-f]{64}$/.test(String(id))) throw err(400, 'id səhvdir'); return String(id) }
const B = (id) => `backup:${idOk(id)}`
// Silinmə qeydi (#80): id heşi, vaxtlar (son 20 hadisə) və saxlama söndürülü olduğu müddətdə PIN yoxlama heşi.
// `verifier` varsa, saxlama söndürülüb: server nüsxəni vermir və yenisini qəbul etmir (başqa qoşulu cihaz onu
// avtomatik qaytarmasın). Yenidən açmaq eyni FİN+PIN tələb edir: FİN-i bilmək silməni ləğv etməyə kifayət deyil.
const D = (id) => `deleted:${idOk(id)}`
const deletion = async (id) => (await kvGet(D(id))) ?? { log: [] }
const gone = () => err(410, 'Serverdəki nüsxə silinib, avtomatik saxlama söndürülüb')
export const authOk = (a) => { if (typeof a !== 'string' || !/^[0-9a-f]{64}$/.test(a)) throw err(400, 'auth səhvdir'); return a }
const F = (id) => `fails:${id}`
const L = (code) => `link:${String(code).replace(/\D/g, '').slice(0, 8)}`

/** Bu FİN-in hazırkı qeydi: nüsxə və ya (saxlama söndürülübsə) silinmə qeydi. İkisində də verifier və recovery ola bilər. */
export async function holder(id) {
  const d = await deletion(id)
  if (d.verifier) return { key: D(id), rec: d, off: true }
  const rec = await kvGet(B(id))
  return rec ? { key: B(id), rec, off: false } : null
}
export const unlock = (id) => kvDel(F(id))

export async function checkAuth(rec, id, auth) {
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
    if (!auth || typeof iv !== 'string' || !iv || iv.length > 64 || typeof blob !== 'string') throw err(400, 'məlumat natamamdır')
    authOk(auth)
    if (blob.length > 4_000_000) throw err(413, 'Ehtiyat nüsxə çox böyükdür')
    const d = await deletion(id)
    let recovery = d.recovery // PIN bərpası (recovery.mjs) adi saxlamada itmir
    if (d.verifier) {
      await checkAuth(d, id, auth)
      if (resume !== true) { await kvDel(B(id)); throw gone() } // yarımçıq qalmış silməni tamamla
    } else {
      const rec = await kvGet(B(id))
      if (rec) await checkAuth(rec, id, auth) // başqası üzərinə yaza bilməz
      recovery = rec?.recovery
    }
    const savedAt = new Date().toISOString()
    await kvSet(B(id), { verifier: sha(auth), iv, blob, savedAt, ...(recovery && { recovery }) })
    if (d.verifier) {
      // yalnız yeni nüsxə yazılandan sonra açılır: yazı alınmasa, saxlama söndürülü qalır
      await kvSet(D(id), { log: [...d.log.slice(0, -1), { ...d.log.at(-1), resumedAt: savedAt }] })
    } else if ((await deletion(id)).verifier) { // silmə ilə eyni anda gedən yazı nüsxəni geri gətirməsin
      await kvDel(B(id)); throw gone()
    }
    return { savedAt }
  },
  '/api/backup/delete': async ({ id, auth }) => {
    authOk(auth)
    const d = await deletion(id)
    const rec = d.verifier ? d : await kvGet(B(id))
    if (rec) await checkAuth(rec, id, auth) // yalnız FİN+PIN sahibi; səhv cəhdlər eyni bloka düşür
    // Əvvəl qeyd, sonra silmə: paralel yazı qeydi görür, DEL alınmasa da nüsxə artıq verilmir.
    // Nüsxə hələ yoxdursa da qeyd yazılır: yolda olan ilk avtomatik yazı silmədən sonra qalmasın.
    if (!d.verifier) await kvSet(D(id), { verifier: sha(auth), ...(rec?.recovery && { recovery: rec.recovery }), log: [...d.log, { deletedAt: new Date().toISOString() }].slice(-20) })
    await kvDel(B(id)) // təkrar cəhd yarımçıq silməni tamamlayır
    return { deleted: true }
  },
  '/api/backup/get': async ({ id, auth }) => {
    const rec = (await deletion(id)).verifier ? null : await kvGet(B(id))
    if (!rec) throw err(404, 'Bu FİN üçün serverdə ehtiyat nüsxə tapılmadı')
    await checkAuth(rec, id, auth)
    return { iv: rec.iv, blob: rec.blob, savedAt: rec.savedAt }
  },
  '/api/backup/exists': async ({ id }) => {
    const rec = (await deletion(id)).verifier ? null : await kvGet(B(id))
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
