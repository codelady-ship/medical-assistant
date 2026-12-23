// #80 PIN bərpası: istifadəçi özü qoşur, kod e-poçta gedir, sonra yeni PIN qoyulur və məlumat qayıdır.
// Bunun üçün nüsxənin açarı serverdə RECOVERY_KEY ilə şifrəli saxlanılır (yalnız qoşanlar üçün). Deməli, server
// texniki olaraq həmin nüsxəni aça bilər — "Məlumatlarınız" səhifəsi bunu deyir.
// Mühit: RECOVERY_KEY (≥32 simvol) + RESEND_API_KEY + RECOVERY_FROM. Biri yoxdursa, funksiya tam söndürülüb.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { authOk, checkAuth, err, holder, idOk, sha, unlock } from './cloud.mjs'
import { kvDel, kvGet, kvIncr, kvSet, kvSwap } from './kv.mjs'

const env = process.env
const secret = () => (env.RECOVERY_KEY && env.RECOVERY_KEY.length >= 32 ? env.RECOVERY_KEY : null)
const outbox = () => (env.VERCEL ? null : env.RECOVERY_OUTBOX) // yalnız yerli testlər: məktub fayla yazılır
export const recoveryReady = () => !!(secret() && (outbox() || (env.RESEND_API_KEY && env.RECOVERY_FROM)))
const need = () => { if (!recoveryReady()) throw err(503, 'PIN bərpası hələ qoşulmayıb') }

const CODE_TTL = 600, HOUR = 3600, DAY = 86_400
const MAX_TRIES = 5, STARTS_PER_HOUR = 3, STARTS_PER_DAY = 6, IP_PER_HOUR = { link: 10, pin: 10, off: 10, verify: 30, delreq: 5 }
// Gündəlik məktub büdcəsi ayrıdır: qoşma sorğuları PIN-i unudanların payını tükədə bilmir
const MAILS_PER_DAY = { link: 40, pin: 30, off: 10, notice: 20, delreq: 20 }
// Bərpa qeydi ayrıca açardadır: adi saxlama ona toxunmur, söndürmə onu həqiqətən silir.
// { box: şifrəli {email, raw}, log: PIN dəyişmə vaxtları (son 20), removeAt?: gecikmiş söndürmə }
const R = (id) => `recovery:${idOk(id)}`
const mark = (rec) => JSON.stringify(rec).slice(0, 60) // box təsadüfi iv ilə başlayır

const aesKey = () => createHash('sha256').update('medasist-recovery:' + secret()).digest()
export function seal(id, obj) {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', aesKey(), iv).setAAD(Buffer.from(id))
  return Buffer.concat([iv, c.update(JSON.stringify(obj)), c.final(), c.getAuthTag()]).toString('base64')
}
export function open(id, s) {
  const b = Buffer.from(s, 'base64')
  const d = createDecipheriv('aes-256-gcm', aesKey(), b.subarray(0, 12)).setAAD(Buffer.from(id)).setAuthTag(b.subarray(-16))
  return JSON.parse(Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString())
}
const mac = (...p) => createHmac('sha256', aesKey()).update(p.join('|')).digest('hex')
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

/** Brauzerin 64 baytı: 32 şifrələmə açarı + 32 "auth" */
function rawOk(raw) {
  const b = typeof raw === 'string' && raw.length <= 100 ? Buffer.from(raw, 'base64') : Buffer.alloc(0)
  if (b.length !== 64) throw err(400, 'açar səhvdir')
  return { raw: b.toString('base64'), auth: b.subarray(32).toString('hex') }
}
export function emailOk(e) {
  const s = String(e ?? '').trim().toLowerCase()
  if (s.length > 120 || !/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(s)) throw err(400, 'E-poçt ünvanı səhvdir')
  return s
}
const mask = (e) => e.replace(/^(.)[^@]*/, '$1•••')

export async function send(kind, id, to, subject, text) {
  const dir = outbox()
  if (dir) { await mkdir(dir, { recursive: true }); return writeFile(path.join(dir, `${id}.json`), JSON.stringify({ to, subject, text })) }
  if (await kvIncr(`rmail:${kind}:${new Date().toISOString().slice(0, 10)}`, DAY) > (MAILS_PER_DAY[kind] ?? 0)) throw err(503, 'Bu gün üçün məktub limiti dolub')
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', signal: AbortSignal.timeout(3500),
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.RECOVERY_FROM, to: [to], subject, text }),
  })
  if (!r.ok) throw err(502, 'Məktub göndərilmədi') // provayderin cavabında ünvan ola bilər: loga yazılmır
}

/** Saatda və gündə limit: kodu tapmaq cəhdlərini və spamı məhdudlaşdırır. `kind`: link (qoşma) | pin (bərpa) */
async function underLimit(kind, id) {
  const h = await kvIncr(`rh:${kind}:${id}`, HOUR), d = await kvIncr(`rd:${kind}:${id}`, DAY)
  return h <= STARTS_PER_HOUR && d <= STARTS_PER_DAY
}
const many = () => err(429, 'Çox kod istənilib. Sonra yenidən yoxlayın.')
export async function ipLimit(kind, ip) {
  if (!ip) return
  if (await kvIncr(`rip:${kind}:${mac('ip', ip)}`, HOUR) > IP_PER_HOUR[kind]) throw many()
  if (await kvIncr(`ripd:${kind}:${mac('ip', ip)}`, DAY) > 2 * IP_PER_HOUR[kind]) throw many()
}
/** Bir poçt qutusu üzrə limit; ad+1@, ad+2@ eyni qutudur */
const mailboxOk = (kind, to) => underLimit(kind, mac('to', to.replace(/\+[^@]*/, '')))
async function issue(kind, id, to, extra = {}) {
  // Etibarlı kod varsa, eynisi yenidən göndərilir: başqasının sorğusu sahibin aldığı kodu ləğv etmir
  const key = `rc:${kind}:${id}`, cur = kind === 'link' ? null : await kvGet(key)
  const code = cur ? open(id, cur.sealed).code : String(randomInt(0, 1e6)).padStart(6, '0')
  const n = cur?.n ?? randomBytes(12).toString('hex')
  await kvSet(key, { n, code: mac(kind, id, n, code), sealed: seal(id, { code }), ...extra }, CODE_TTL)
  await send(kind, id, to, 'MedAssist: kod / code',
    `Kod: ${code}\n10 dəqiqə etibarlıdır. Kodu heç kimə deməyin. Siz istəməmisinizsə, bu məktuba məhəl qoymayın.\n\nCode: ${code}\nValid for 10 minutes. Do not share it. If you did not ask for it, ignore this email.`)
}
/** Cəhd sayğacı atomikdir: paralel sorğular 5-dən çox cəhd edə bilmir; düz kod bir dəfəlikdir */
async function redeem(kind, id, code) {
  const bad = () => err(403, 'Kod səhvdir və ya vaxtı bitib')
  const c = await kvGet(`rc:${kind}:${id}`)
  const tries = c ? await kvIncr(`rt:${c.n}`, DAY) : 0
  if (!c || tries > MAX_TRIES) throw bad()
  if (typeof code !== 'string' || !/^\d{6}$/.test(code) || !same(c.code, mac(kind, id, c.n, code))) {
    if (tries === MAX_TRIES) await kvDel(`rc:${kind}:${id}`) // yanmış kod yenidən göndərilməsin
    throw bad()
  }
  if (await kvIncr(`ru:${c.n}`, DAY) !== 1) throw bad()
  await kvDel(`rc:${kind}:${id}`)
  return c
}

const owned = async (id, auth) => {
  idOk(id); authOk(auth)
  const h = await holder(id)
  if (!h.rec) throw err(404, 'Serverdə nüsxə tapılmadı')
  await checkAuth(h.rec, id, auth)
  return h
}

/** Bərpa qeydini açır; yalnız hazırkı PIN-ə uyğun açar etibarlıdır */
async function escrow(id, holderRec) {
  const rec = await kvGet(R(id))
  if (!rec || !holderRec) return null
  const { email, raw } = open(id, rec.box)
  return sha(rawOk(raw).auth) === holderRec.verifier ? { rec, email, raw } : null
}
/** E-poçt kodundan sonra verilən bilet. Köhnə PIN-i və ya qoşulu kompüteri olan onsuz PIN-i dəyişə bilmir */
async function ticketOk(id, token) {
  const t = await kvGet(`rk:${idOk(id)}`)
  if (!t || typeof token !== 'string' || !same(t.token, mac('rekey', id, token))) throw err(403, 'Kod səhvdir və ya vaxtı bitib')
}

export const recoveryRoutes = {
  '/api/recovery/status': async () => ({ enabled: recoveryReady() }),

  /* ---- Daxil olmuş istifadəçi (açarı var). Baxmaq və söndürmək e-poçt xidməti olmadan da işləyir. ---- */
  '/api/recovery/contact': async ({ id, auth }) => {
    await owned(id, auth)
    const rec = await kvGet(R(id))
    if (!rec) return { email: null }
    const removeAt = rec.removeAt ?? null
    try { return { email: mask(open(id, rec.box).email), removeAt } } catch { return { email: '•••', removeAt } } // RECOVERY_KEY yoxdur/dəyişib
  },
  '/api/recovery/contact/start': async ({ id, auth, email }, { ip } = {}) => {
    need()
    const to = emailOk(email)
    await owned(id, auth)
    // Ünvanı birbaşa dəyişmək olmaz: əvvəl köhnə ünvandakı kodla söndürülür. Yoxsa PIN-i bilən sahibi həmişəlik çıxara bilərdi
    if (await kvGet(R(id))) throw err(409, 'PIN bərpası artıq qoşuludur')
    await ipLimit('link', ip)
    if (!await underLimit('link', id) || !await mailboxOk('to', to)) throw many()
    await issue('link', id, to, { to: seal(id, { email: to }) })
    return { sent: true }
  },
  '/api/recovery/contact/confirm': async ({ id, raw, code }) => {
    need()
    const k = rawOk(raw)
    const h = await owned(id, k.auth) // açar həqiqətən bu nüsxənin açarıdır
    const { email } = open(id, (await redeem('link', id, code)).to)
    if (!await kvSwap([[R(id), null], [h.key, `{"verifier":"${h.rec.verifier}"`]], [[R(id), { box: seal(id, { email, raw: k.raw }), log: [] }]])) throw err(409, 'PIN bərpası artıq qoşuludur')
    return { email: mask(email) }
  },
  '/api/recovery/contact/remove/start': async ({ id, auth }, { ip } = {}) => {
    need()
    await ipLimit('off', ip)
    await owned(id, auth)
    const rec = await kvGet(R(id))
    if (!rec) throw err(404, 'PIN bərpası qoşulmayıb')
    if (!await underLimit('off', id)) throw many()
    await issue('off', id, open(id, rec.box).email)
    return { sent: true }
  },
  /** Söndürmə: köhnə ünvandakı kodla dərhal, `later` ilə 7 gündən sonra (poçta giriş itibsə; sahibə xəbər gedir) */
  '/api/recovery/contact/remove': async ({ id, auth, code, later }) => {
    await owned(id, auth)
    const rec = await kvGet(R(id))
    if (!rec) return { email: null, removeAt: null } // silinəsi heç nə yoxdur: eyni anda qoşulan qeydə toxunulmur
    if (recoveryReady()) { // xidmət söndürülübsə, kod göndərmək olmur və bərpa onsuz da işləmir: dərhal silinir
      if (later === true) {
        if (rec.removeAt) return { email: null, removeAt: rec.removeAt }
        const removeAt = new Date(Date.now() + 7 * DAY * 1000).toISOString()
        // əvvəl xəbərdarlıq: məktub getməsə, söndürmə də planlaşdırılmır
        await send('notice', id, open(id, rec.box).email, 'MedAssist: PIN bərpası söndürülür / PIN recovery is being turned off',
          'MedAssist-də PIN bərpası 7 gündən sonra söndürüləcək. Siz istəməmisinizsə, "PIN-i unutmusunuz?" ilə yeni PIN qoyun: söndürmə ləğv olunacaq.\n\nPIN recovery in MedAssist will be turned off in 7 days. If you did not ask for this, set a new PIN with "Forgot your PIN?": that cancels it.')
        if (!await kvSwap([[R(id), mark(rec)]], [[R(id), { ...rec, removeAt }, 7 * DAY]])) throw err(409, 'Yenidən cəhd edin.')
        return { email: null, removeAt }
      }
      await redeem('off', id, code)
    }
    // yalnız yoxlanılan qeyd silinir
    if (!await kvSwap([[R(id), mark(rec)]], [R(id), `rc:pin:${id}`, `rc:link:${id}`, `rk:${id}`].map((key) => [key, null]))) throw err(409, 'Yenidən cəhd edin.')
    return { email: null, removeAt: null }
  },

  /* ---- PIN-i unudan (yalnız FİN-i var) ---- */
  '/api/recovery/start': async ({ id }, { ip } = {}) => {
    need(); idOk(id)
    await ipLimit('pin', ip)
    // Limit hər FİN üçün eyni sayılır, ona görə 429 qoşulmanı göstərmir
    if (!await underLimit('pin', id)) throw many()
    // Cavab və müddət həmişə eynidir: bu FİN-in qoşulub-qoşulmadığı bilinmir (məktub ≤3.5 san, cavab 5 san)
    const job = (async () => {
      const e = await escrow(id, (await holder(id)).rec)
      if (e && await mailboxOk('pinto', e.email)) await issue('pin', id, e.email) // ümumi büdcəni bir qutu tükətməsin
    })().catch((e) => console.error('recovery/start', e.code ?? 'xəta'))
    await Promise.all([job, new Promise((r) => setTimeout(r, outbox() ? 50 : 5000))])
    return { sent: true }
  },
  '/api/recovery/verify': async ({ id, code }, { ip } = {}) => {
    need(); idOk(id)
    await ipLimit('verify', ip)
    await redeem('pin', id, code)
    const h = await holder(id)
    const e = await escrow(id, h.rec)
    if (!e) throw err(403, 'Kod səhvdir və ya vaxtı bitib')
    await unlock(id) // səhv PIN bloku sahibə mane olmasın
    const token = randomBytes(24).toString('hex')
    await kvSet(`rk:${id}`, { token: mac('rekey', id, token) }, 900)
    return { raw: e.raw, off: h.off, token, savedAt: h.off ? null : h.rec.savedAt }
  },
  /** Bərpa zamanı nüsxə: biletlə, səhv PIN sayğacına baxmadan — kənar şəxsin səhv cəhdləri bərpanı dayandıra bilmir */
  '/api/recovery/copy': async ({ id, token }) => {
    need(); await ticketOk(id, token)
    const { rec, off } = await holder(id)
    if (off || !rec) throw err(404, 'Serverdə nüsxə tapılmadı')
    return { iv: rec.iv, blob: rec.blob, savedAt: rec.savedAt }
  },
  /** Yeni PIN: nüsxə (və ya silinmə qeydi), bərpa qeydi və bilet bir atomik yazıda dəyişir; köhnə PIN və qoşulu cihazlar dayanır */
  '/api/recovery/rekey': async ({ id, auth, raw, iv, blob, token }) => {
    need()
    const k = rawOk(raw)
    idOk(id); authOk(auth)
    await ticketOk(id, token)
    const h = await holder(id), e = h.rec?.verifier === sha(auth) ? await escrow(id, h.rec) : null
    if (!e) throw err(403, 'Kod səhvdir və ya vaxtı bitib')
    if (!h.off) {
      if (typeof iv !== 'string' || !iv || iv.length > 64 || typeof blob !== 'string' || !blob) throw err(400, 'məlumat natamamdır')
      if (blob.length > 4_000_000) throw err(413, 'Ehtiyat nüsxə çox böyükdür')
    }
    const at = new Date().toISOString(), verifier = sha(k.auth)
    if (!await kvSwap([...h.checks, [R(id), mark(e.rec)]], [
      [h.key, h.off ? { ...h.rec, verifier } : { verifier, iv, blob, savedAt: at }],
      [R(id), { box: seal(id, { email: e.email, raw: k.raw }), log: [...e.rec.log, { resetAt: at }].slice(-20) }],
      [`rk:${id}`, null],
    ])) throw err(409, 'Başqa cihaz eyni anda yazır. Yenidən cəhd edin.')
    await send('notice', id, e.email, 'MedAssist: PIN dəyişdi / PIN changed',
      'MedAssist PIN-iniz e-poçt kodu ilə dəyişdirildi. Siz etməmisinizsə, e-poçtunuzun parolunu dəyişin və PIN-i yenidən bərpa edin.\n\nYour MedAssist PIN was changed with an emailed code. If this was not you, change your email password and reset the PIN again.').catch(() => {})
    return { ok: true, savedAt: h.off ? null : at }
  },
}
