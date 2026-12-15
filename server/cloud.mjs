// Bulud ehtiyat nüsxəsi + "Web versiya" qoşulması (WhatsApp Web kimi).
// Brauzer FİN+PIN-dən açar düzəldir (PBKDF2) və AES-GCM ilə şifrələyir.
// Server yalnız şifrəli bloku və "auth" heşini saxlayır; səhv PIN 5 dəfə → 15 dəq blok.
// Hamısı kv.mjs-dədir (Vercel-də Redis) — serverless funksiyalar arasında yaddaş itmir.
import { createHash, randomInt } from 'node:crypto'
import { kvDel, kvGet, kvIncr, kvSet, kvSetIf } from './kv.mjs'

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
const F = (id) => `tries:${id}`
const L = (code) => `link:${String(code).replace(/\D/g, '').slice(0, 8)}`

/** Bu FİN-in hazırkı qeydi: nüsxə və ya (saxlama söndürülübsə) silinmə qeydi. */
export async function holder(id) {
  const d = await deletion(id)
  if (d.verifier) return { key: D(id), rec: d, off: true }
  const rec = await kvGet(B(id))
  return rec ? { key: B(id), rec, off: false } : null
}
/** Şərti yazı üçün: `verifier` qeydin ilk sahəsidir, yəni PIN arada dəyişibsə, köhnə yazı keçmir */
export const same = (rec) => (rec ? `{"verifier":"${rec.verifier}"` : null)
export const unlock = (id) => kvDel(F(id))

/** Cəhd PIN yoxlanmazdan ƏVVƏL atomik sayılır: paralel sorğular da 15 dəqiqədə 5 səhvdən çoxunu yoxlaya bilmir.
 *  Düz PIN yalnız öz cəhdini geri qaytarır, yəni sahibin adi yazıları başqasının səhvlərini silmir. */
export async function checkAuth(rec, id, auth) {
  const n = await kvIncr(F(id), 900)
  if (n > 5) {
    await kvIncr(F(id), 900, -1) // PIN yoxlanmadı, cəhd sayılmır: düz PIN-in paralel sorğuları özünü bloklamasın
    throw err(429, 'Çox səhv cəhd. 15 dəqiqə sonra yenidən yoxlayın.')
  }
  if (rec.verifier !== sha(auth)) throw err(403, n === 5 ? 'Çox səhv cəhd. 15 dəqiqə gözləyin.' : `PIN səhvdir (qalan cəhd: ${5 - n})`)
  await kvIncr(F(id), 900, -1)
}

async function put({ id, auth, iv, blob, resume }, tries = 3) {
  if (!auth || typeof iv !== 'string' || !iv || iv.length > 64 || typeof blob !== 'string') throw err(400, 'məlumat natamamdır')
  authOk(auth)
  if (blob.length > 4_000_000) throw err(413, 'Ehtiyat nüsxə çox böyükdür')
  const d = await deletion(id)
  let rec = null
  if (d.verifier) {
    await checkAuth(d, id, auth)
    if (resume !== true) { await kvDel(B(id)); throw gone() } // yarımçıq qalmış silməni tamamla
  } else {
    rec = await kvGet(B(id))
    if (rec) await checkAuth(rec, id, auth) // başqası üzərinə yaza bilməz
  }
  const savedAt = new Date().toISOString()
  const next = { verifier: sha(auth), iv, blob, savedAt }
  if (d.verifier) await kvSet(B(id), next)
  else if (!await kvSetIf(B(id), next, same(rec))) {
    // arada başqa yazı, silmə və ya yeni PIN olub: yenidən oxuyub yoxla
    if (tries > 0) return put({ id, auth, iv, blob, resume }, tries - 1)
    throw err(409, 'Başqa cihaz eyni anda yazır. Yenidən cəhd edin.')
  }
  if (d.verifier) {
    // yalnız yeni nüsxə yazılandan sonra açılır: yazı alınmasa, saxlama söndürülü qalır
    if (!await kvSetIf(D(id), { log: [...d.log.slice(0, -1), { ...d.log.at(-1), resumedAt: savedAt }] }, same(d))) {
      await kvDel(B(id)) // arada yeni PIN qoyulub: köhnə PIN-lə yazılan nüsxə qalmasın
      throw err(409, 'Başqa cihaz eyni anda yazır. Yenidən cəhd edin.')
    }
  } else if ((await deletion(id)).verifier) { // silmə ilə eyni anda gedən yazı nüsxəni geri gətirməsin
    await kvDel(B(id)); throw gone()
  }
  return { savedAt }
}

export const cloudRoutes = {
  '/api/backup/put': (body) => put(body),
  '/api/backup/delete': async ({ id, auth }) => {
    authOk(auth)
    const d = await deletion(id)
    const rec = d.verifier ? d : await kvGet(B(id))
    if (rec) await checkAuth(rec, id, auth) // yalnız FİN+PIN sahibi; səhv cəhdlər eyni bloka düşür
    // Əvvəl qeyd, sonra silmə: paralel yazı qeydi görür, DEL alınmasa da nüsxə artıq verilmir.
    // Nüsxə hələ yoxdursa da qeyd yazılır: yolda olan ilk avtomatik yazı silmədən sonra qalmasın.
    if (!d.verifier) {
      await kvSet(D(id), { verifier: sha(auth), log: [...d.log, { deletedAt: new Date().toISOString() }].slice(-20) })
      const now = await kvGet(B(id))
      if (now && now.verifier !== sha(auth)) { // yoxlamadan sonra PIN dəyişib: köhnə PIN qüvvəyə qayıtmasın
        await kvSet(D(id), { log: d.log })
        throw err(409, 'PIN bu anda dəyişdirilib. Yeni PIN ilə daxil olun.')
      }
    }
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
