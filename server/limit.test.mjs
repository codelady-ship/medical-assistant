import http from 'node:http'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const geminiMock = vi.fn()
vi.mock('./gemini.mjs', () => ({ gemini: (...a) => geminiMock(...a), hasKey: () => true, modelName: () => 'mock' }))
const { handle } = await import('./index.mjs')
const { clientKey, resetLimits, waitFor } = await import('./limit.mjs')

let base, server
beforeAll(async () => {
  server = http.createServer(handle)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}`
})
afterAll(() => new Promise((r) => server.close(r)))
beforeEach(() => { resetLimits(); geminiMock.mockReset(); geminiMock.mockResolvedValue('cavab') })

const post = (path, ip, body = { messages: [{ role: 'user', text: 'x' }] }) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-vercel-forwarded-for': ip }, body: JSON.stringify(body) })

describe('AI budget per address', () => {
  it('300 light or 60 heavy requests in ten minutes, then a wait; a new window starts afresh', () => {
    for (let i = 0; i < 300; i++) expect(waitFor('1.1.1.1', '/api/ask', 0)).toBe(0)
    expect(waitFor('1.1.1.1', '/api/ask', 60_000)).toBe(540)
    expect(waitFor('1.1.1.1', '/api/ask', 600_000)).toBe(0)
    for (let i = 0; i < 60; i++) expect(waitFor('2.2.2.2', '/api/evidence/analyze', 0)).toBe(0)
    expect(waitFor('2.2.2.2', '/api/evidence/analyze', 0)).toBe(600)
  })
  it('one IPv6 network is one visitor; other networks and IPv4 addresses are not mixed', () => {
    expect(clientKey('2001:db8:0:1:aaaa::1')).toBe(clientKey('2001:0DB8:0000:0001:bbbb:0:0:2'))
    expect(clientKey('2001:db8:0:1::1')).not.toBe(clientKey('2001:db8:0:2::1'))
    expect(clientKey('2001:db8::1')).toBe('2001:db8:0:0')
    expect(clientKey('::ffff:1.2.3.4')).not.toBe(clientKey('::ffff:1.2.3.5'))
    expect(clientKey('')).toBe('unknown')
  })
  it('thousands of other addresses (below the memory cap) do not free an address that is already over the limit', () => {
    for (let i = 0; i < 300; i++) waitFor('3.3.3.3', '/api/ask', 0)
    for (let i = 0; i < 4_000; i++) waitFor('10.0.' + (i >> 8) + '.' + (i & 255), '/api/ask', 0)
    expect(waitFor('3.3.3.3', '/api/ask', 0)).toBeGreaterThan(0)
  })
})

describe('request body', () => {
  const call = async (url, parts) => {
    const out = {}
    const req = { method: 'POST', url, headers: { 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { yield* parts } }
    await handle(req, { setHeader() {}, writeHead(code) { out.code = code }, end(b) { out.body = String(b) } })
    return out
  }
  it('a letter split between two network chunks arrives whole', async () => {
    const text = 'Başım ağrıyır, özümü pis hiss edirəm'
    const all = Buffer.from(JSON.stringify({ messages: [{ role: 'user', text }] }))
    expect((await call('/api/ask', [...all].map((b) => Buffer.from([b])))).code).toBe(200)
    expect(geminiMock.mock.calls[0][0].messages[0].text).toBe(text)
  })
  it('the limit counts bytes, not characters', async () => {
    expect((await call('/api/tts', [Buffer.from(JSON.stringify({ text: 'ə'.repeat(10_001) }))])).code).toBe(413)
  })
})

describe('the server applies it', () => {
  it('refuses before the AI is called, names 103, and leaves other visitors alone', async () => {
    for (let i = 0; i < 300; i++) waitFor('4.4.4.4', '/api/ask')
    for (const p of ['/api/ask', '/api/tts', '/api/psych/turn', '/api/rx/check', '/api/evidence/read-file', '/api/pharmacy/read-stock']) {
      const r = await post(p, '4.4.4.4')
      expect(r.status, p).toBe(429)
      expect(Number(r.headers.get('retry-after'))).toBeGreaterThan(0)
      expect((await r.json()).error).toContain('103')
    }
    expect(geminiMock).not.toHaveBeenCalled()
    expect((await post('/api/ask', '5.5.5.5')).status).toBe(200)
  })
  it('backup, recovery and deletion routes do not use the AI budget', async () => {
    for (let i = 0; i < 300; i++) waitFor('6.6.6.6', '/api/ask')
    expect((await post('/api/backup/exists', '6.6.6.6', { id: 'b'.repeat(64) })).status).toBe(200)
    expect((await post('/api/nope', '6.6.6.6')).status).toBe(404)
  })
})
