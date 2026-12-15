// Saxlama: Vercel-də Upstash Redis (REST), kompüterdə — fayllar (server/data). Yalnız şifrəli bloklar saxlanılır.
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN
export const kvReady = () => !!(URL_ && TOKEN) || !process.env.VERCEL

async function redis(cmd) {
  const r = await fetch(URL_, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd), signal: AbortSignal.timeout(10_000) })
  const d = await r.json()
  if (d.error) throw new Error('KV: ' + d.error)
  return d.result
}

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'kv')
const fileOf = (k) => path.join(DIR, encodeURIComponent(k) + '.json')

export async function kvGet(key) {
  if (URL_ && TOKEN) { const v = await redis(['GET', key]); return v == null ? null : JSON.parse(v) }
  if (process.env.VERCEL) throw Object.assign(new Error('Server yaddaşı hələ qoşulmayıb (Upstash Redis)'), { code: 503 })
  const raw = await readFile(fileOf(key), 'utf8').catch(() => null)
  if (!raw) return null
  const { v, exp } = JSON.parse(raw)
  if (exp && exp < Date.now()) { await rm(fileOf(key), { force: true }); return null }
  return v
}

export async function kvSet(key, value, ttlSec) {
  if (URL_ && TOKEN) return redis(ttlSec ? ['SET', key, JSON.stringify(value), 'EX', String(ttlSec)] : ['SET', key, JSON.stringify(value)])
  if (process.env.VERCEL) throw Object.assign(new Error('Server yaddaşı hələ qoşulmayıb (Upstash Redis)'), { code: 503 })
  await mkdir(DIR, { recursive: true })
  await writeFile(fileOf(key), JSON.stringify({ v: value, exp: ttlSec ? Date.now() + ttlSec * 1000 : 0 }))
}

// Yerli fayl rejimində atomik əməliyyatlar növbə ilə işləyir
let queue = Promise.resolve()
const inTurn = (fn) => { const job = queue.then(fn); queue = job.catch(() => {}); return job }
const noStore = () => { if (process.env.VERCEL) throw Object.assign(new Error('Server yaddaşı hələ qoşulmayıb (Upstash Redis)'), { code: 503 }) }

/** Atomik sayğac; vaxt ilk artımda başlayır və heç vaxt vaxtsız qalmır. */
export async function kvIncr(key, ttlSec) {
  if (URL_ && TOKEN) return redis(['EVAL', "local n = redis.call('INCR', KEYS[1]) if redis.call('TTL', KEYS[1]) < 0 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end return n", '1', key, String(ttlSec)])
  noStore()
  return inTurn(() => bump(key, ttlSec))
}
async function bump(key, ttlSec) {
  const cur = await kvGet(key)
  const next = { n: (cur?.n ?? 0) + 1, until: cur?.until ?? Date.now() + ttlSec * 1000 }
  await kvSet(key, next, Math.max(1, Math.ceil((next.until - Date.now()) / 1000)))
  return next.n
}

/** Cəhd hüququ: limit dolubsa 0 (sayğaca toxunmadan), yoxsa cəhdin nömrəsi. */
export async function kvTry(key, ttlSec, max) {
  if (URL_ && TOKEN) return redis(['EVAL', "if tonumber(redis.call('GET', KEYS[1]) or '0') >= tonumber(ARGV[2]) then return 0 end local n = redis.call('INCR', KEYS[1]) if redis.call('TTL', KEYS[1]) < 0 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end return n", '1', key, String(ttlSec), String(max)])
  noStore()
  return inTurn(async () => ((await kvGet(key))?.n ?? 0) >= max ? 0 : bump(key, ttlSec))
}
/** Uğurlu cəhdi geri qaytarır; sayğac yoxdursa və ya sıfırdırsa, heç nə etmir (heç vaxt mənfi olmur). */
export async function kvRefund(key) {
  if (URL_ && TOKEN) return redis(['EVAL', "if tonumber(redis.call('GET', KEYS[1]) or '0') > 0 then return redis.call('DECR', KEYS[1]) end return 0", '1', key])
  noStore()
  return inTurn(async () => {
    const cur = await kvGet(key)
    if (!(cur?.n > 0)) return 0
    await kvSet(key, { ...cur, n: cur.n - 1 }, Math.max(1, Math.ceil((cur.until - Date.now()) / 1000)))
    return cur.n - 1
  })
}

/** Bir atomik əməliyyat: bütün `checks` doğrudursa, bütün `writes` yazılır; yoxsa heç nə dəyişmir.
 *  checks: [açar, qeydin JSON-unun gözlənilən başlanğıcı | null = qeyd yoxdur]; writes: [açar, dəyər | null = sil, ttlSan?] */
export async function kvSwap(checks, writes) {
  if (URL_ && TOKEN) {
    const script = "local c = tonumber(ARGV[1]) for i = 1, c do local v, p = redis.call('GET', KEYS[i]), ARGV[1 + i] if p == '' then if v then return 0 end elseif not v or string.sub(v, 1, #p) ~= p then return 0 end end "
      + "for i = c + 1, #KEYS do local j = 1 + c + (i - c - 1) * 2 local v, t = ARGV[j + 1], ARGV[j + 2] if v == '' then redis.call('DEL', KEYS[i]) elseif t == '0' then redis.call('SET', KEYS[i], v) else redis.call('SET', KEYS[i], v, 'EX', t) end end return 1"
    return (await redis(['EVAL', script, String(checks.length + writes.length), ...checks.map((x) => x[0]), ...writes.map((x) => x[0]),
      String(checks.length), ...checks.map((x) => x[1] ?? ''), ...writes.flatMap(([, v, ttl]) => [v === null ? '' : JSON.stringify(v), String(ttl ?? 0)])])) === 1
  }
  noStore()
  return inTurn(async () => {
    for (const [key, prefix] of checks) {
      const cur = await kvGet(key)
      if (prefix == null ? cur != null : cur == null || !JSON.stringify(cur).startsWith(prefix)) return false
    }
    for (const [key, v, ttl] of writes) await (v === null ? kvDel(key) : kvSet(key, v, ttl))
    return true
  })
}

export async function kvDel(key) {
  if (URL_ && TOKEN) return redis(['DEL', key])
  await rm(fileOf(key), { force: true })
}
