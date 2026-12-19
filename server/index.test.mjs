// Prototype server: routing, AI-unavailable behaviour, input limits. Runs without GEMINI_API_KEY.
import http from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { handle } from './index.mjs'
import { verifyQuote } from './evidence.mjs'

let base
let server
beforeAll(async () => {
  delete process.env.GEMINI_API_KEY
  server = http.createServer(handle)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}`
})
afterAll(() => new Promise((r) => server.close(r)))

const post = (path, body) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) })

describe('routing', () => {
  it('unknown path and GET are 404', async () => {
    expect((await post('/api/nope', {})).status).toBe(404)
    expect((await fetch(base + '/api/ask')).status).toBe(404)
  })
  it('AI routes say the AI is not connected instead of inventing answers', async () => {
    for (const p of ['/api/ask', '/api/rx/check', '/api/evidence/analyze', '/api/psych/turn', '/api/tts']) {
      const r = await post(p, { messages: [{ role: 'user', text: 'x' }] })
      expect(r.status, p).toBe(503)
    }
  })
  it('responses are JSON with an error message', async () => {
    const r = await post('/api/ask', {})
    expect(r.headers.get('content-type')).toContain('application/json')
    expect((await r.json()).error).toBeTruthy()
  })
})

describe('cross-site requests (B240)', () => {
  it('a POST that a foreign page can send without a preflight is refused on every kind of route', async () => {
    for (const p of ['/api/ask', '/api/tts', '/api/backup/exists', '/api/nope']) {
      for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', 'text/plain; a=application/json', 'application/jsonx']) {
        const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': type }, body: '{}' })
        expect(r.status, p + ' ' + type).toBe(415)
      }
    }
    expect((await fetch(base + '/api/ask', { method: 'POST' })).status).toBe(415)
  })
  it('a charset parameter is fine, and the preflight is never approved', async () => {
    const r = await fetch(base + '/api/backup/exists', { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: '{"id":"x"}' })
    expect(r.status).toBe(400)
    const pre = await fetch(base + '/api/ask', { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' } })
    expect(pre.ok).toBe(false)
    expect(pre.headers.get('access-control-allow-origin')).toBeNull()
  })
})

describe('cloud input validation', () => {
  it('rejects malformed ids and incomplete bodies', async () => {
    expect((await post('/api/backup/exists', { id: 'not-a-hash' })).status).toBe(400)
    expect((await post('/api/backup/put', { id: 'a'.repeat(64) })).status).toBe(400)
    expect((await post('/api/backup/delete', { id: 'not-a-hash', auth: 'a'.repeat(64) })).status).toBe(400)
    expect((await post('/api/backup/delete', { id: 'c'.repeat(64) })).status).toBe(400)
    expect((await post('/api/link/new', { pub: 'x'.repeat(500) })).status).toBe(400)
  })
  it('unknown link code is 404/410', async () => {
    expect((await post('/api/link/info', { code: '00000000' })).status).toBe(404)
    expect((await post('/api/link/poll', { code: '00000000' })).status).toBe(410)
  })
  it('invalid JSON does not crash the server', async () => {
    const r = await post('/api/backup/exists', '{oops')
    expect(r.status).toBeGreaterThanOrEqual(400)
    expect((await post('/api/backup/exists', { id: 'b'.repeat(64) })).status).toBe(200)
  })
})

describe('verifyQuote (evidence quotes must be verbatim)', () => {
  const abstract = 'Background: In haemodialysis patients, higher interdialytic weight gain was associated with increased mortality.'
  it('finds a verbatim quote case-insensitively and returns the original text', () => {
    expect(verifyQuote(abstract, 'higher interdialytic weight gain was associated')).toBe('higher interdialytic weight gain was associated')
    expect(verifyQuote(abstract, '"Higher interdialytic weight gain was associated with increased mortality."'))
      .toBe('higher interdialytic weight gain was associated with increased mortality.')
  })
  it('rejects paraphrases and too-short quotes', () => {
    expect(verifyQuote(abstract, 'large weight gain between sessions raised mortality')).toBeNull()
    expect(verifyQuote(abstract, 'weight gain')).toBeNull()
  })
})

describe('test isolation', () => {
  it('no AI or KV credentials are visible to tests', async () => {
    const { hasKey } = await import('./gemini.mjs')
    expect(hasKey()).toBe(false)
    expect(process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').toBe('')
  })
})
