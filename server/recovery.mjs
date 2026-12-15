// #80 PIN bərpası: istifadəçi özü qoşur, kod e-poçta gedir, sonra yeni PIN qoyulur və məlumat qayıdır.
// Bunun üçün nüsxənin açarı serverdə RECOVERY_KEY ilə şifrəli saxlanılır (yalnız qoşanlar üçün). Deməli, server
// texniki olaraq həmin nüsxəni aça bilər — "Məlumatlarınız" səhifəsi bunu deyir.
// Mühit: RECOVERY_KEY (≥32 simvol) + RESEND_API_KEY + RECOVERY_FROM. Biri yoxdursa, funksiya tam söndürülüb.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { authOk, checkAuth, err, holder, idOk, sha, unlock } from './cloud.mjs'
import { kvDel, kvGet, kvIncr, kvSet } from './kv.mjs'

const env = process.env
const secret = () => (env.RECOVERY_KEY && env.RECOVERY_KEY.length >= 32 ? env.RECOVERY_KEY : null)
const outbox = () => (env.VERCEL ? null : env.RECOVERY_OUTBOX) // yalnız yerli testlər: məktub fayla yazılır
export const recoveryReady = () => !!(secret() && (outbox() || (env.RESEND_API_KEY && env.RECOVERY_FROM)))
const need = () => { if (!recoveryReady()) throw err(503, 'PIN bərpası hələ qoşulmayıb') }

const CODE_TTL = 600, HOUR = 3600, DAY = 86_400
const MAX_TRIES = 5, STARTS_PER_HOUR = 3, STARTS_PER_DAY = 6, MAILS_PER_DAY = 90

const aesKey = () => createHash('sha256').update('medasist-recovery:' + secret()).digest()
function seal(id, obj) {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', aesKey(), iv).setAAD(Buffer.from(id))
  return Buffer.concat([iv, c.update(JSON.stringify(obj)), c.final(), c.getAuthTag()]).toString('base64')
}
function open(id, s) {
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
function emailOk(e) {
  const s = String(e ?? '').trim().toLowerCase()
  if (s.length > 120 || !/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(s)) throw err(400, 'E-poçt ünvanı səhvdir')
  return s
}
const mask = (e) => e.replace(/^(.)[^@]*/, '$1•••')

async function send(id, to, subject, text) {
  const dir = outbox()
  if (dir) { await mkdir(dir, { recursive: true }); return writeFile(path.join(dir, `${id}.json`), JSON.stringify({ to, subject, text })) }
  if (await kvIncr(`rmail:${new Date().toISOString().slice(0, 10)}`, DAY) > MAILS_PER_DAY) throw err(503, 'Bu gün üçün məktub limiti dolub')
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', signal: AbortSignal.timeout(8000),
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
async function issue(kind, id, to, extra = {}) {
  const code = String(randomInt(0, 1e6)).padStart(6, '0'), n = randomBytes(12).toString('hex')
  await kvSet(`rc:${kind}:${id}`, { n, code: mac(kind, id, n, code), ...extra }, CODE_TTL)
  await send(id, to, 'MedAssist: kod / code',
    `Kod: ${code}\n10 dəqiqə etibarlıdır. Kodu heç kimə deməyin. Siz istəməmisinizsə, bu məktuba məhəl qoymayın.\n\nCode: ${code}\nValid for 10 minutes. Do not share it. If you did not ask for it, ignore this email.`)
}
/** Cəhd sayğacı atomikdir: paralel sorğular 5-dən çox cəhd edə bilmir; düz kod bir dəfəlikdir */
async function redeem(kind, id, code) {
  const bad = () => err(403, 'Kod səhvdir və ya vaxtı bitib')
  const c = await kvGet(`rc:${kind}:${id}`)
  if (!c || await kvIncr(`rt:${c.n}`, CODE_TTL) > MAX_TRIES) throw bad()
  if (typeof code !== 'string' || !/^\d{6}$/.test(code) || !same(c.code, mac(kind, id, c.n, code))) throw bad()
  if (await kvIncr(`ru:${c.n}`, CODE_TTL) !== 1) throw bad()
  await kvDel(`rc:${kind}:${id}`)
  return c
}

const owned = async (id, auth) => {
  need(); idOk(id); authOk(auth)
  const h = await holder(id)
  if (!h) throw err(404, 'Serverdə nüsxə tapılmadı')
  await checkAuth(h.rec, id, auth)
  return h
}

export const recoveryRoutes = {
  '/api/recovery/status': async () => ({ enabled: recoveryReady() }),

  /* ---- Daxil olmuş istifadəçi (açarı var) ---- */
  '/api/recovery/contact': async ({ id, auth }) => {
    const { rec } = await owned(id, auth)
    return { email: rec.recovery ? mask(open(id, rec.recovery).email) : null }
  },
  '/api/recovery/contact/start': async ({ id, auth, email }) => {
    const to = emailOk(email)
    await owned(id, auth)
    if (!await underLimit('link', id)) throw err(429, 'Çox kod istənilib. Sonra yenidən yoxlayın.')
    await issue('link', id, to, { to: seal(id, { email: to }) })
    return { sent: true }
  },
  '/api/recovery/contact/confirm': async ({ id, raw, code }) => {
    const k = rawOk(raw)
    await owned(id, k.auth) // açar həqiqətən bu nüsxənin açarıdır
    const c = await redeem('link', id, code)
    const { email } = open(id, c.to)
    const h = await owned(id, k.auth) // ən son nüsxə ilə birgə yazılır
    await kvSet(h.key, { ...h.rec, recovery: seal(id, { email, raw: k.raw }) })
    return { email: mask(email) }
  },
  '/api/recovery/contact/remove': async ({ id, auth }) => {
    const { key, rec } = await owned(id, auth)
    const { recovery: _, ...rest } = rec
    await kvSet(key, rest)
    await kvDel(`rc:pin:${idOk(id)}`)
    return { email: null }
  },

  /* ---- PIN-i unudan (yalnız FİN-i var) ---- */
  '/api/recovery/start': async ({ id }) => {
    need(); idOk(id)
    // Cavab və müddət həmişə eynidir: bu FİN-in qoşulub-qoşulmadığı bilinmir
    const wait = new Promise((r) => setTimeout(r, outbox() ? 50 : 2500))
    const job = (async () => {
      if (!await underLimit('pin', id)) return
      const h = await holder(id)
      if (h?.rec.recovery) await issue('pin', id, open(id, h.rec.recovery).email)
    })().catch((e) => console.error('recovery/start', e.code ?? 'xəta'))
    await Promise.all([wait, Promise.race([job, new Promise((r) => setTimeout(r, 9000).unref())])])
    return { sent: true }
  },
  '/api/recovery/verify': async ({ id, code }) => {
    need(); idOk(id)
    await redeem('pin', id, code)
    const h = await holder(id)
    if (!h?.rec.recovery) throw err(403, 'Kod səhvdir və ya vaxtı bitib')
    await unlock(id) // səhv PIN bloku sahibə mane olmasın
    return { raw: open(id, h.rec.recovery).raw, off: h.off }
  },
  /** Yeni PIN: yoxlama heşi, nüsxə və ehtiyat açar bir yazıda dəyişir; köhnə PIN və qoşulu cihazlar dayanır */
  '/api/recovery/rekey': async ({ id, auth, raw, iv, blob }) => {
    const k = rawOk(raw)
    const { key, rec, off } = await owned(id, auth)
    if (!rec.recovery) throw err(403, 'PIN bərpası qoşulmayıb')
    const recovery = seal(id, { email: open(id, rec.recovery).email, raw: k.raw })
    if (off) await kvSet(key, { ...rec, verifier: sha(k.auth), recovery })
    else {
      if (typeof iv !== 'string' || !iv || iv.length > 64 || typeof blob !== 'string' || !blob) throw err(400, 'məlumat natamamdır')
      if (blob.length > 4_000_000) throw err(413, 'Ehtiyat nüsxə çox böyükdür')
      await kvSet(key, { verifier: sha(k.auth), iv, blob, savedAt: new Date().toISOString(), recovery })
    }
    return { ok: true }
  },
}
