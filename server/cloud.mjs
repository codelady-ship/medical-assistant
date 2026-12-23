// Bulud ehtiyat nüsxəsi + "Web versiya" qoşulması (WhatsApp Web kimi).
// Brauzer FİN+PIN-dən açar düzəldir (PBKDF2) və AES-GCM ilə şifrələyir.
// Server yalnız şifrəli bloku və "auth" heşini saxlayır; səhv PIN 5 dəfə → 15 dəq blok.
// Hamısı kv.mjs-dədir (Vercel-də Redis) — serverless funksiyalar arasında yaddaş itmir.
import { createHash, randomInt } from 'node:crypto'
import { kvDel, kvGet, kvRefund, kvSet, kvSwap, kvTry } from './kv.mjs'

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

/** Qeydin dəyişmədiyini yoxlayan başlanğıc: `verifier` və `iv` ilk sahələrdir (hər yazının iv-si təsadüfidir),
 *  yəni PIN və ya nüsxə arada dəyişibsə, yazı keçmir */
export const same = (rec) => (rec ? (rec.verifier ? JSON.stringify({ verifier: rec.verifier, iv: rec.iv }).slice(0, -1) : '{"log"') : null)
/** Bu FİN-in hazırkı qeydi: nüsxə və ya (saxlama söndürülübsə) silinmə qeydi. `checks`: kvSwap üçün "heç nə dəyişməyib" */
export async function holder(id) {
  const raw = await kvGet(D(id)), d = raw ?? { log: [] }
  const rec = d.verifier ? d : await kvGet(B(id))
  return { key: d.verifier ? D(id) : B(id), rec, off: !!d.verifier, log: d.log,
    checks: d.verifier ? [[D(id), same(d)]] : [[D(id), same(raw)], [B(id), same(rec)]] }
}
const newer = () => err(409, 'Serverdə başqa cihazdan yazılmış daha yeni məlumat var. Səhifəni yeniləyib yenidən cəhd edin.')
const busy = () => err(409, 'Başqa cihaz eyni anda yazır. Yenidən cəhd edin.')
/** Oxu → yoxla → atomik yaz; arada nəsə dəyişibsə, yenidən oxuyub PIN-i yenidən yoxlayır */
async function change(id, auth, plan) {
  for (let i = 0; i < 4; i++) {
    const h = await holder(id)
    if (h.rec) await checkAuth(h.rec, id, auth)
    const { writes, done } = plan(h)
    if (await kvSwap(h.checks, writes)) return done()
  }
  throw busy()
}
export const unlock = (id) => kvDel(F(id))

/** Cəhd PIN yoxlanmazdan ƏVVƏL atomik sayılır: paralel sorğular da 15 dəqiqədə 5 səhvdən çoxunu yoxlaya bilmir.
 *  Düz PIN yalnız öz cəhdini geri qaytarır; rədd edilən sorğu sayğaca toxunmur. */
export async function checkAuth(rec, id, auth) {
  const n = await kvTry(F(id), 900, 5)
  if (!n) throw err(429, 'Çox səhv cəhd. 15 dəqiqə sonra yenidən yoxlayın.')
  if (rec.verifier !== sha(auth)) throw err(403, n === 5 ? 'Çox səhv cəhd. 15 dəqiqə gözləyin.' : `PIN səhvdir (qalan cəhd: ${5 - n})`)
  await kvRefund(F(id))
}

export const cloudRoutes = {
  /** `savedAt`: cihazın bildiyi son nüsxənin vaxtı (null = heç birini görməyib); server başqasını saxlayırsa → 409.
   *  `sent`: cavabı itmiş əvvəlki yazıların iv-ləri (siyahı və ya bir mətn) — serverdəki nüsxə onlardan biridirsə, cihazın özününküdür.
   *  `savedAt` ümumiyyətlə yoxdursa (yeniləmədən əvvəl açılmış səhifə), əvvəlki kimi qəbul olunur. */
  '/api/backup/put': async ({ id, auth, iv, blob, resume, savedAt: known, sent }) => {
    if (!auth || typeof iv !== 'string' || !iv || iv.length > 64 || typeof blob !== 'string') throw err(400, 'məlumat natamamdır')
    authOk(auth)
    if (known != null && typeof known !== 'string') throw err(400, 'savedAt səhvdir')
    if (blob.length > 4_000_000) throw err(413, 'Ehtiyat nüsxə çox böyükdür')
    return change(id, auth, ({ rec, off, log }) => {
      if (off && resume !== true) return { writes: [[B(id), null]], done: () => { throw gone() } } // köhnə qalıq varsa, silinir
      if (!off && rec && known !== undefined && rec.savedAt !== known && ![sent].flat().slice(-20).includes(rec.iv)) throw newer()
      const savedAt = new Date().toISOString()
      const writes = [[B(id), { verifier: sha(auth), iv, blob, savedAt }]]
      if (off) writes.push([D(id), { log: [...log.slice(0, -1), { ...log.at(-1), resumedAt: savedAt }] }])
      return { writes, done: () => ({ savedAt }) }
    })
  },
  '/api/backup/delete': async ({ id, auth }) => {
    authOk(auth)
    // Nüsxə hələ yoxdursa da qeyd yazılır: yolda olan ilk avtomatik yazı silmədən sonra qalmasın
    return change(id, auth, ({ off, log }) => ({
      writes: [[B(id), null], ...(off ? [] : [[D(id), { verifier: sha(auth), log: [...log, { deletedAt: new Date().toISOString() }].slice(-20) }]])],
      done: () => ({ deleted: true }),
    }))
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
