// #80 PIN recovery by e-mailed code (server/recovery.mjs). Off unless the server has an e-mail provider configured.
import { backupId, decryptBackup, deriveKeys, encryptBackup, keysFromRaw, post, type CloudKeys } from '../cloud'

const ids = async (k: CloudKeys) => ({ id: await backupId(k.fin), auth: k.auth })

let status: Promise<boolean> | null = null
export const recoveryEnabled = () => (status ??= post<{ enabled: boolean }>('/api/recovery/status', {}).then((r) => r.enabled).catch(() => { status = null; return false }))

export interface Contact { email: string | null; removeAt?: string | null }
export const recoveryContact = async (k: CloudKeys) => post<Contact>('/api/recovery/contact', await ids(k))
export const startContact = async (k: CloudKeys, email: string) => post('/api/recovery/contact/start', { ...(await ids(k)), email })
/** Turning recovery on hands the server the key of this backup (stored encrypted): the UI says so first. */
export const confirmContact = async (k: CloudKeys, code: string) =>
  (await post<{ email: string }>('/api/recovery/contact/confirm', { id: await backupId(k.fin), raw: k.raw, code })).email
export const startRemove = async (k: CloudKeys) => post('/api/recovery/contact/remove/start', await ids(k))
/** With the code sent to the saved address: at once. `later`: in 7 days, for someone who lost that mailbox. */
export const removeContact = async (k: CloudKeys, how: { code: string } | { later: true }) => post<Contact>('/api/recovery/contact/remove', { ...(await ids(k)), ...how })

export const startReset = async (fin: string) => post('/api/recovery/start', { id: await backupId(fin) })
export interface Recovered { keys: CloudKeys; off: boolean; token: string; savedAt: string | null }
export async function verifyReset(fin: string, code: string): Promise<Recovered> {
  const r = await post<{ raw: string; off: boolean; token: string; savedAt: string | null }>('/api/recovery/verify', { id: await backupId(fin), code })
  return { keys: await keysFromRaw(fin, r.raw), off: r.off, token: r.token, savedAt: r.savedAt }
}
/** Re-encrypts the saved copy with the new PIN. The old PIN and devices linked with it stop working. */
export async function setNewPin({ keys, off, token }: Pick<Recovered, 'keys' | 'off' | 'token'>, pin: string): Promise<{ keys: CloudKeys; data?: unknown; savedAt: string | null }> {
  const next = await deriveKeys(keys.fin, pin)
  const data = off ? undefined : await decryptBackup(keys, await post<{ iv: string; blob: string }>('/api/recovery/copy', { id: await backupId(keys.fin), token }))
  const { savedAt } = await post<{ savedAt: string | null }>('/api/recovery/rekey', { ...(await ids(keys)), raw: next.raw, token, ...(off ? {} : await encryptBackup(next, data)) })
  return { keys: next, data, savedAt }
}
