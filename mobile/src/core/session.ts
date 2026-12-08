import { maskFin } from './fin'

/**
 * What the device keeps after login. Only the access token and the MASKED FIN — never the plain FIN,
 * never a PIN or health data. On a phone this lives in the OS keystore (expo-secure-store).
 */
export interface Session {
  token: string
  finMasked: string
  role: 'patient' | 'caregiver'
  expiresAt: string // ISO
}

/** Storage port, so the logic is testable without a device. */
export interface KeyValueStore {
  get(key: string): Promise<string | null>
  set(key: string, value: string): Promise<void>
  remove(key: string): Promise<void>
}

export const SESSION_KEY = 'medassist.session'

export function newSession(token: string, fin: string, role: Session['role'], expiresAt: string): Session {
  if (!token) throw new Error('missing token')
  return { token, finMasked: maskFin(fin), role, expiresAt }
}

export async function saveSession(store: KeyValueStore, s: Session): Promise<void> {
  await store.set(SESSION_KEY, JSON.stringify(s))
}

/** Returns the stored session, or null if missing, corrupt or expired (an expired one is deleted). */
export async function loadSession(store: KeyValueStore, now: Date = new Date()): Promise<Session | null> {
  const raw = await store.get(SESSION_KEY)
  if (!raw) return null
  try {
    const s = JSON.parse(raw) as Session
    if (!s.token || !s.finMasked || Number.isNaN(Date.parse(s.expiresAt)) || Date.parse(s.expiresAt) <= now.getTime()) {
      await store.remove(SESSION_KEY)
      return null
    }
    return s
  } catch {
    await store.remove(SESSION_KEY)
    return null
  }
}

export async function clearSession(store: KeyValueStore): Promise<void> {
  await store.remove(SESSION_KEY)
}
