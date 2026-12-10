import { describe, expect, it, vi } from 'vitest'
import { CoreAuth, coreBase, normalizePhone } from './auth'

class Mem implements Storage {
  m = new Map<string, string>()
  get length() { return this.m.size }
  clear() { this.m.clear() }
  getItem(k: string) { return this.m.get(k) ?? null }
  key(i: number) { return [...this.m.keys()][i] ?? null }
  removeItem(k: string) { this.m.delete(k) }
  setItem(k: string, v: string) { this.m.set(k, v) }
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('core login client', () => {
  it('is off unless an https (or localhost) base URL is configured', () => {
    expect(coreBase({})).toBeNull()
    expect(coreBase({ VITE_CORE_API_URL: 'http://evil.example' })).toBeNull()
    expect(coreBase({ VITE_CORE_API_URL: 'https://core.example/' })).toBe('https://core.example')
    expect(coreBase({ VITE_CORE_API_URL: 'http://localhost:8080' })).toBe('http://localhost:8080')
  })

  it('accepts sandbox numbers only and never calls the server for others', async () => {
    const f = vi.fn()
    const a = new CoreAuth('https://core.example', f, new Mem())
    await expect(a.start('+994 50 123 45 67')).rejects.toMatchObject({ status: 400 })
    await expect(a.start('5ABC123')).rejects.toMatchObject({ status: 400 })
    expect(f).not.toHaveBeenCalled()
    expect(normalizePhone('+994 000 000 001')).toBe('+994000000001')
  })

  it('start → verify stores a session; the token goes only in the Authorization header', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(json({ challengeId: 'c1', expiresIn: 300, demoCode: true }, 202))
      .mockResolvedValueOnce(json({ accessToken: 'jwt.token.x', tokenType: 'Bearer', expiresIn: 900 }))
      .mockResolvedValueOnce(json({ id: 'u1', roles: ['patient'], displayName: 'Demo', phoneMasked: '+994 ••• •• 001' }))
    const store = new Mem()
    const a = new CoreAuth('https://core.example', f, store)
    const ch = await a.start('+994 000 000 001')
    expect(f.mock.calls[0][0]).toBe('https://core.example/api/v1/auth/otp/start')
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ phone: '+994000000001' })
    await a.verify(ch.challengeId, '246810')
    expect(a.session()?.token).toBe('jwt.token.x')
    const me = await a.get<{ roles: string[] }>('/api/v1/me')
    expect(me.roles).toEqual(['patient'])
    expect(f.mock.calls[2][0]).toBe('https://core.example/api/v1/me')
    expect(f.mock.calls[2][0]).not.toContain('jwt')
    expect(f.mock.calls[2][1].headers.Authorization).toBe('Bearer jwt.token.x')
  })

  it('rejects malformed codes locally and surfaces 401/429 from the server', async () => {
    const f = vi.fn().mockResolvedValueOnce(json({ detail: 'Invalid or expired code' }, 401)).mockResolvedValueOnce(json({ detail: 'Too many attempts' }, 429))
    const a = new CoreAuth('https://core.example', f, new Mem())
    await expect(a.verify('c', '12ab')).rejects.toMatchObject({ status: 400 })
    await expect(a.verify('c', '000000')).rejects.toMatchObject({ status: 401 })
    await expect(a.verify('c', '000000')).rejects.toMatchObject({ status: 429 })
    expect(a.session()).toBeNull()
  })

  it('expired session is dropped; a 401 from the API logs out', async () => {
    const store = new Mem()
    const f = vi.fn().mockResolvedValueOnce(json({ accessToken: 't', expiresIn: 900 })).mockResolvedValueOnce(json({}, 401))
    const a = new CoreAuth('https://core.example', f, store)
    await a.verify('c', '123456', 0)
    expect(a.session(900_000)).toBeNull()   // expired → removed
    store.setItem('core.session', JSON.stringify({ token: 't', expiresAt: Date.now() + 600_000 }))
    await expect(a.get('/api/v1/me')).rejects.toMatchObject({ status: 401 })
    expect(a.session()).toBeNull()
  })
})
