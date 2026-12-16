// #80 Silmə tələbi forması. Sərbəst mətn və FİN qəbul edilmir: yalnız növ + cavab üçün e-poçt (RECOVERY_KEY ilə şifrəli).
// Heç nə avtomatik silinmir: məsul şəxs `node scripts/deletion-requests.mjs` ilə baxır, kimliyi yoxlayır, sonra silir.
// Mühit: PIN bərpasının açarları + DELETION_NOTIFY_TO (məsul şəxsin e-poçtu) + server yaddaşı. Biri yoxdursa, forma söndürülüdür.
import { randomInt } from 'node:crypto'
import { err } from './cloud.mjs'
import { kvGet, kvIncr, kvReady, kvSwap } from './kv.mjs'
import { emailOk, ipLimit, open, recoveryReady, seal, send } from './recovery.mjs'

const DAY = 86_400, KEEP_DAYS = 180, PER_DAY = 20 // recovery.mjs-dəki delreq məktub limiti ilə eynidir: hər tələb üçün bildiriş gedir
const KINDS = ['copy', 'recovery', 'pilot', 'unsure']
const INDEX = 'delreq:index' // [{ ref, at }] — şəxsi məlumat yoxdur
const R = (ref) => `delreq:r:${ref}`
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // oxşar simvollar (0/O, 1/I/L) yoxdur
const newRef = () => 'ST-' + Array.from({ length: 8 }, () => ABC[randomInt(ABC.length)]).join('')
const notifyTo = () => process.env.DELETION_NOTIFY_TO
export const deletionReady = () => !!(notifyTo() && kvReady() && recoveryReady())

/** Oxu → atomik yaz: siyahı arada dəyişibsə, yenidən cəhd edir (massivin tam JSON-u yalnız özünə bərabərdir) */
async function changeIndex(plan) {
  for (let i = 0; i < 6; i++) {
    const cur = await kvGet(INDEX)
    const since = Date.now() - KEEP_DAYS * DAY * 1000
    const { list, writes } = plan((cur ?? []).filter((x) => Date.parse(x.at) > since))
    if (await kvSwap([[INDEX, cur && JSON.stringify(cur)]], [[INDEX, list, KEEP_DAYS * DAY], ...writes])) return
  }
  throw err(409, 'Yenidən cəhd edin.')
}

export const deletionRoutes = {
  '/api/deletion/status': async () => ({ enabled: deletionReady() }),
  '/api/deletion/request': async ({ kind, email }, { ip } = {}) => {
    if (!deletionReady()) throw err(503, 'Silmə tələbi forması hələ qoşulmayıb')
    if (!KINDS.includes(kind)) throw err(400, 'Tələbin növünü seçin')
    const to = emailOk(email)
    await ipLimit('delreq', ip)
    if (await kvIncr(`delreq:day:${new Date().toISOString().slice(0, 10)}`, DAY) > PER_DAY) throw err(429, 'Bu gün üçün limit dolub. Sabah yenidən yoxlayın.')
    const ref = newRef(), at = new Date().toISOString()
    await changeIndex((list) => ({ list: [...list, { ref, at }], writes: [[R(ref), { box: seal(R(ref), { kind, email: to }) }, KEEP_DAYS * DAY]] }))
    // Məktubda ünvan və növ yoxdur. Məktub getməsə də tələb saxlanılıb və siyahıda görünür.
    await send('delreq', ref, notifyTo(), 'MedAssist: yeni silmə tələbi / new deletion request',
      `Yeni silmə tələbi: ${ref}\nBaxmaq üçün: node scripts/deletion-requests.mjs list\n\nNew deletion request: ${ref}`)
      .catch((e) => console.error('deletion/request: bildiriş getmədi', e.code ?? 'xəta'))
    return { ref }
  },
}

/** Yalnız məsul şəxsin skripti üçün; HTTP ilə açıq deyil */
export async function listRequests() {
  const out = []
  for (const { ref, at } of (await kvGet(INDEX)) ?? []) {
    const rec = await kvGet(R(ref))
    if (!rec) continue // vaxtı bitib
    try { out.push({ ref, at, ...open(R(ref), rec.box) }) } catch { out.push({ ref, at, kind: '?', email: 'açılmadı: RECOVERY_KEY fərqlidir' }) }
  }
  return out
}
/** Tələb yerinə yetirilib: ünvan serverdən silinir */
export async function closeRequest(ref) {
  if (!((await kvGet(INDEX)) ?? []).some((x) => x.ref === ref)) return false
  await changeIndex((list) => ({ list: list.filter((x) => x.ref !== ref), writes: [[R(ref), null]] }))
  return true
}
