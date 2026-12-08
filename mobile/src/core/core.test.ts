import { describe, expect, it, vi } from 'vitest'
import { Api, ApiError, type Fetch } from './api'
import { isValidFin, maskFin } from './fin'
import { SESSION_KEY, clearSession, loadSession, newSession, saveSession, type KeyValueStore } from './session'

// #24 mobile shell core — synthetic FINs only.
const memStore = (): KeyValueStore & { data: Map<string, string> } => {
  const data = new Map<string, string>()
  return { data, get: async (k) => data.get(k) ?? null, set: async (k, v) => { data.set(k, v) }, remove: async (k) => { data.delete(k) } }
}
const FUTURE = '2099-01-01T00:00:00Z'

describe('FIN', () => {
  it('validates and masks; never returns the plain value', () => {
    expect(isValidFin(' 5abc123 ')).toBe(true)
    expect(isValidFin('5ABC12')).toBe(false)
    expect(maskFin('5abc123')).toBe('5•••••3')
    expect(() => maskFin('bad')).toThrow()
  })
})

describe('session in the secure store', () => {
  it('stores only token + masked FIN; plain FIN never reaches the store', async () => {
    const s = memStore()
    await saveSession(s, newSession('t0k', '5ABC123', 'patient', FUTURE))
    const raw = s.data.get(SESSION_KEY)!
    expect(raw).not.toContain('5ABC123')
    expect(JSON.parse(raw)).toEqual({ token: 't0k', finMasked: '5•••••3', role: 'patient', expiresAt: FUTURE })
    expect((await loadSession(s))?.token).toBe('t0k')
    await clearSession(s)
    expect(await loadSession(s)).toBeNull()
  })
  it('drops expired or corrupt sessions', async () => {
    const s = memStore()
    await saveSession(s, newSession('t', '5ABC123', 'patient', '2020-01-01T00:00:00Z'))
    expect(await loadSession(s)).toBeNull()
    expect(s.data.has(SESSION_KEY)).toBe(false)
    s.data.set(SESSION_KEY, '{oops')
    expect(await loadSession(s)).toBeNull()
  })
})

describe('API client', () => {
  const ok = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body })
  it('refuses plain http except a local emulator', () => {
    const s = memStore()
    expect(() => new Api('http://example.org', s, vi.fn())).toThrow()
    expect(() => new Api('http://10.0.2.2:8080', s, vi.fn())).not.toThrow()
    expect(() => new Api('https://api.example.org/', s, vi.fn())).not.toThrow()
  })
  it('meta info needs no token; authenticated calls send a bearer token', async () => {
    const s = memStore()
    const f = vi.fn<Fetch>(async () => ok({ service: 'core', apiVersion: 'v1', dataMode: 'synthetic', notice: '' }))
    const api = new Api('https://api.example.org', s, f)
    expect((await api.info()).dataMode).toBe('synthetic')
    expect(f.mock.calls[0][1]?.headers?.Authorization).toBeUndefined()
    await expect(api.get('/api/v1/patients/me')).rejects.toMatchObject({ status: 401 })
    await saveSession(s, newSession('abc', '5ABC123', 'patient', FUTURE))
    await api.get('/api/v1/patients/me')
    expect(f.mock.calls[1][0]).toBe('https://api.example.org/api/v1/patients/me')
    expect(f.mock.calls[1][1]?.headers?.Authorization).toBe('Bearer abc')
  })
  it('a 401 from the server clears the session', async () => {
    const s = memStore()
    await saveSession(s, newSession('abc', '5ABC123', 'patient', FUTURE))
    const api = new Api('https://api.example.org', s, async () => ok({}, 401))
    await expect(api.get('/api/v1/patients/me')).rejects.toBeInstanceOf(ApiError)
    expect(await loadSession(s)).toBeNull()
  })
  it('only calls /api/v1 paths', async () => {
    const api = new Api('https://api.example.org', memStore(), vi.fn())
    await expect(api.get('https://evil.example/x')).rejects.toThrow('unexpected path')
  })
})
