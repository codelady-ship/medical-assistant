import type { KeyValueStore } from './session'
import { clearSession, loadSession } from './session'

/**
 * Same REST API and rules as the web app (`/api/v1`). Bearer token from the secure store;
 * a 401 clears the session so the user logs in again. No request body or identifier is logged.
 */
export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) =>
  Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>

export interface ApiInfo { service: string; apiVersion: string; dataMode: string; notice: string }

export class Api {
  private base: string
  private store: KeyValueStore
  private fetchFn: Fetch

  constructor(base: string, store: KeyValueStore, fetchFn: Fetch) {
    if (!/^https:\/\//.test(base) && !/^http:\/\/(localhost|10\.0\.2\.2|127\.0\.0\.1)(:\d+)?/.test(base)) {
      throw new Error('API must use https (http only for a local emulator)')
    }
    this.base = base.replace(/\/$/, '')
    this.store = store
    this.fetchFn = fetchFn
  }

  /** Public, no login: proves the app reaches the API and shows the data mode (must be "synthetic"). */
  info(): Promise<ApiInfo> {
    return this.request<ApiInfo>('GET', '/api/v1/meta/info', false)
  }

  get<T>(path: string): Promise<T> {
    return this.request<T>('GET', path, true)
  }

  private async request<T>(method: string, path: string, auth: boolean): Promise<T> {
    if (!path.startsWith('/api/v1/')) throw new Error('unexpected path')
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (auth) {
      const s = await loadSession(this.store)
      if (!s) throw new ApiError(401, 'not logged in')
      headers.Authorization = `Bearer ${s.token}`
    }
    const res = await this.fetchFn(this.base + path, { method, headers })
    if (res.status === 401 && auth) await clearSession(this.store)
    if (!res.ok) throw new ApiError(res.status, `HTTP ${res.status}`)
    return (await res.json()) as T
  }
}
