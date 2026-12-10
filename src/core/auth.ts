// #2 / Day 8: login to the core API (Spring Boot) with a phone one-time code → short-lived JWT.
// Active only when VITE_CORE_API_URL is set at build time; the prototype login is unchanged otherwise.
// The token lives in sessionStorage (gone when the tab closes) and is never put in a URL.

export interface Me { id: string; roles: string[]; displayName: string; phoneMasked: string | null }
export interface Challenge { challengeId: string; expiresIn: number; demoCode?: boolean }
export interface Session { token: string; expiresAt: number }

const KEY = 'core.session'
export const SANDBOX = /^\+994000000\d{3}$/

export function coreBase(env: Record<string, string | undefined> = import.meta.env): string | null {
  const u = (env.VITE_CORE_API_URL ?? '').trim().replace(/\/+$/, '')
  return /^https:\/\/|^http:\/\/localhost(:\d+)?$/.test(u) ? u : null
}

export const normalizePhone = (p: string) => p.replace(/[\s()-]/g, '')

export class CoreAuthError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

export class CoreAuth {
  private base: string
  private f: typeof fetch
  private store: Storage | null

  constructor(base: string, f: typeof fetch = (...a) => fetch(...a), store: Storage | null = globalThis.sessionStorage ?? null) {
    this.base = base
    this.f = f
    this.store = store
  }

  private async post<T>(path: string, body: unknown): Promise<T> {
    const res = await this.f(this.base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (!res.ok) throw new CoreAuthError(res.status, (await res.json().catch(() => ({}))).detail ?? `HTTP ${res.status}`)
    return res.json() as Promise<T>
  }

  start(phone: string): Promise<Challenge> {
    const p = normalizePhone(phone)
    if (!SANDBOX.test(p)) return Promise.reject(new CoreAuthError(400, 'sandbox-only'))
    return this.post('/api/v1/auth/otp/start', { phone: p })
  }

  async verify(challengeId: string, code: string, now = Date.now()): Promise<Session> {
    if (!/^\d{6}$/.test(code)) throw new CoreAuthError(400, 'code-format')
    const t = await this.post<{ accessToken: string; expiresIn: number }>('/api/v1/auth/otp/verify', { challengeId, code })
    const s = { token: t.accessToken, expiresAt: now + t.expiresIn * 1000 }
    this.store?.setItem(KEY, JSON.stringify(s))
    return s
  }

  session(now = Date.now()): Session | null {
    try {
      const s = JSON.parse(this.store?.getItem(KEY) ?? 'null') as Session | null
      if (s && s.expiresAt > now + 5000) return s
    } catch { /* corrupt entry */ }
    this.store?.removeItem(KEY)
    return null
  }

  logout() { this.store?.removeItem(KEY) }

  async get<T>(path: string): Promise<T> {
    const s = this.session()
    if (!s) throw new CoreAuthError(401, 'not-signed-in')
    const res = await this.f(this.base + path, { headers: { Authorization: `Bearer ${s.token}` } })
    if (res.status === 401) this.logout()
    if (!res.ok) throw new CoreAuthError(res.status, `HTTP ${res.status}`)
    return res.json() as Promise<T>
  }
}
