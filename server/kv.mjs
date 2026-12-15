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
export async function kvIncr(key, ttlSec, by = 1) {
  if (URL_ && TOKEN) return redis(['EVAL', "local n = redis.call('INCRBY', KEYS[1], ARGV[2]) if redis.call('TTL', KEYS[1]) < 0 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end return n", '1', key, String(ttlSec), String(by)])
  noStore()
  return inTurn(async () => {
    const cur = await kvGet(key)
    const next = { n: (cur?.n ?? 0) + by, until: cur?.until ?? Date.now() + ttlSec * 1000 }
    await kvSet(key, next, Math.max(1, Math.ceil((next.until - Date.now()) / 1000)))
    return next.n
  })
}

/** Yalnız qeyd oxunandan bəri dəyişməyibsə yazır. `prefix`: qeydin JSON-unun gözlənilən başlanğıcı, null = qeyd olmamalıdır. */
export async function kvSetIf(key, value, prefix, ttlSec) {
  const json = JSON.stringify(value)
  if (URL_ && TOKEN) return (await redis(['EVAL', "local c = redis.call('GET', KEYS[1]) if ARGV[1] == '' then if c then return 0 end elseif not c or string.sub(c, 1, #ARGV[1]) ~= ARGV[1] then return 0 end redis.call('SET', KEYS[1], ARGV[2]) if ARGV[3] ~= '0' then redis.call('EXPIRE', KEYS[1], ARGV[3]) end return 1", '1', key, prefix ?? '', json, String(ttlSec ?? 0)])) === 1
  noStore()
  return inTurn(async () => {
    const cur = await kvGet(key)
    if (prefix == null ? cur != null : cur == null || !JSON.stringify(cur).startsWith(prefix)) return false
    await kvSet(key, value, ttlSec)
    return true
  })
}

export async function kvDel(key) {
  if (URL_ && TOKEN) return redis(['DEL', key])
  await rm(fileOf(key), { force: true })
}
