// The Lua scripts in kv.mjs against a REAL Redis, through a tiny stand-in for the Upstash REST endpoint.
// Runs in CI (REDIS_PORT from the service container); skipped where there is no Redis.
import http from 'node:http'
import net from 'node:net'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const port = Number(process.env.REDIS_PORT || 0)

/** One command over RESP; returns the parsed reply. */
function command(args) {
  return new Promise((resolve, reject) => {
    const s = net.connect(port, '127.0.0.1')
    let buf = Buffer.alloc(0)
    s.on('error', reject)
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d])
      const eol = buf.indexOf('\r\n')
      if (eol < 0) return
      const head = buf.subarray(1, eol).toString(), type = String.fromCharCode(buf[0])
      let out
      if (type === ':') out = Number(head)
      else if (type === '+') out = head
      else if (type === '-') { s.destroy(); return reject(new Error(head)) }
      else if (head === '-1') out = null
      else { const n = Number(head); if (buf.length < eol + 4 + n) return; out = buf.subarray(eol + 2, eol + 2 + n).toString() }
      s.destroy(); resolve(out)
    })
    s.write(`*${args.length}\r\n` + args.map((a) => `$${Buffer.byteLength(a)}\r\n${a}\r\n`).join(''))
  })
}

describe.skipIf(!port)('kv.mjs on real Redis', () => {
  let rest, kv
  beforeAll(async () => {
    rest = http.createServer(async (req, res) => {
      let b = ''; req.setEncoding('utf8'); for await (const c of req) b += c
      const out = await command(JSON.parse(b)).then((result) => ({ result }), (e) => ({ error: e.message }))
      res.end(JSON.stringify(out))
    })
    await new Promise((r) => rest.listen(0, '127.0.0.1', r))
    vi.stubEnv('KV_REST_API_URL', `http://127.0.0.1:${rest.address().port}`)
    vi.stubEnv('KV_REST_API_TOKEN', 'test')
    vi.resetModules()
    kv = await import('./kv.mjs')
  })
  afterAll(async () => { vi.unstubAllEnvs(); await new Promise((r) => rest.close(r)) })
  const key = () => 'test:' + Math.random().toString(36).slice(2)

  it('counts in parallel, always with an expiry', async () => {
    const k = key()
    const n = await Promise.all(Array.from({ length: 10 }, () => kv.kvIncr(k, 60)))
    expect([...n].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(await command(['TTL', k])).toBeGreaterThan(50)
    await command(['PERSIST', k])
    await kv.kvIncr(k, 60)
    expect(await command(['TTL', k])).toBeGreaterThan(50)
  })

  it('attempts stop at the limit without counting on, and a refund never goes below zero', async () => {
    const k = key()
    const n = await Promise.all(Array.from({ length: 50 }, () => kv.kvTry(k, 60, 5)))
    expect(n.filter(Boolean).sort()).toEqual([1, 2, 3, 4, 5])
    expect(await command(['GET', k])).toBe('5')
    expect(await command(['TTL', k])).toBeGreaterThan(50)
    await command(['DEL', k]) // the window ends while refunds are still on their way
    await Promise.all(Array.from({ length: 10 }, () => kv.kvRefund(k)))
    expect(await command(['GET', k])).toBeNull()
    expect(await kv.kvTry(k, 60, 5)).toBe(1)
    await kv.kvRefund(k); await kv.kvRefund(k)
    expect(await command(['GET', k])).toBe('0')
  })

  it('a swap writes everything or nothing', async () => {
    const a = key(), b = key(), p = (v) => `{"verifier":"${v}"`
    expect(await kv.kvSwap([[a, p('x')]], [[a, { verifier: 'y' }]])).toBe(false)
    expect(await kv.kvSwap([[a, null], [b, null]], [[a, { verifier: 'x', blob: 'ə'.repeat(1000) }], [b, { log: [] }, 60]])).toBe(true)
    expect(await command(['TTL', a])).toBe(-1)
    expect(await command(['TTL', b])).toBeGreaterThan(50)
    // the second check fails: the first key is untouched
    expect(await kv.kvSwap([[a, p('x')], [b, p('x')]], [[a, null], [b, { log: [1] }]])).toBe(false)
    expect((await kv.kvGet(a)).verifier).toBe('x')
    expect(await kv.kvSwap([[a, p('x')], [b, '{"log"']], [[a, null], [b, { log: [1] }]])).toBe(true)
    expect(await kv.kvGet(a)).toBeNull()
    expect(await kv.kvGet(b)).toEqual({ log: [1] })
    expect(await command(['TTL', b])).toBe(-1)
  })

  it('stores the largest allowed copy (4 MB)', async () => {
    const k = key(), blob = 'x'.repeat(4_000_000)
    expect(await kv.kvSwap([[k, null]], [[k, { verifier: 'a', blob }]])).toBe(true)
    expect((await kv.kvGet(k)).blob.length).toBe(4_000_000)
    await command(['DEL', k])
  })

  it('saves, locks after 5 wrong PINs and deletes through the real routes', async () => {
    const { cloudRoutes: r } = await import('./cloud.mjs')
    const hex = () => Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join('')
    const id = hex(), auth = hex(), bad = hex(), body = { id, auth, iv: 'iv', blob: 'x' }
    for (let i = 0; i < 8; i++) await r['/api/backup/put'](body)
    expect((await r['/api/backup/get']({ id, auth })).blob).toBe('x')
    const w = await Promise.allSettled(Array.from({ length: 12 }, () => r['/api/backup/get']({ id, auth: bad })))
    expect(w.filter((x) => x.reason.code === 403)).toHaveLength(5)
    await expect(r['/api/backup/get']({ id, auth })).rejects.toMatchObject({ code: 429 })
    const id2 = hex()
    await r['/api/backup/put']({ ...body, id: id2 })
    await r['/api/backup/delete']({ id: id2, auth })
    await expect(r['/api/backup/put']({ ...body, id: id2 })).rejects.toMatchObject({ code: 410 })
  })
})
