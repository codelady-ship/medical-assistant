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
      let b = ''; for await (const c of req) b += c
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

  it('counts in parallel, always with an expiry, and can count back', async () => {
    const k = key()
    const n = await Promise.all(Array.from({ length: 10 }, () => kv.kvIncr(k, 60)))
    expect([...n].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(await kv.kvIncr(k, 60, -1)).toBe(9)
    expect(await command(['TTL', k])).toBeGreaterThan(50)
    await command(['PERSIST', k])
    await kv.kvIncr(k, 60)
    expect(await command(['TTL', k])).toBeGreaterThan(50)
  })

  it('writes only when the record is still the one that was read', async () => {
    const k = key(), p = (v) => `{"verifier":"${v}"`
    expect(await kv.kvSetIf(k, { verifier: 'a' }, p('a'))).toBe(false)
    expect(await kv.kvSetIf(k, { verifier: 'a', blob: 'ə'.repeat(1000) }, null)).toBe(true)
    expect(await kv.kvSetIf(k, { verifier: 'b' }, null)).toBe(false)
    expect(await kv.kvSetIf(k, { verifier: 'b' }, p('x'))).toBe(false)
    expect(await kv.kvSetIf(k, { verifier: 'b' }, p('a'), 60)).toBe(true)
    expect(await kv.kvGet(k)).toEqual({ verifier: 'b' })
    expect(await command(['TTL', k])).toBeGreaterThan(50)
    expect(await kv.kvSetIf(k, { verifier: 'b' }, p('b'))).toBe(true)
    expect(await command(['TTL', k])).toBe(-1)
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
