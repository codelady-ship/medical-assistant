// #80 PIN recovery by e-mailed code (server/recovery.mjs). Off unless the server has an e-mail provider configured.
import { backupId, deriveKeys, downloadBackup, encryptBackup, keysFromRaw, post, type CloudKeys } from '../cloud'

const ids = async (k: CloudKeys) => ({ id: await backupId(k.fin), auth: k.auth })

let status: Promise<boolean> | null = null
export const recoveryEnabled = () => (status ??= post<{ enabled: boolean }>('/api/recovery/status', {}).then((r) => r.enabled).catch(() => { status = null; return false }))

export const recoveryContact = async (k: CloudKeys) => (await post<{ email: string | null }>('/api/recovery/contact', await ids(k))).email
export const startContact = async (k: CloudKeys, email: string) => post('/api/recovery/contact/start', { ...(await ids(k)), email })
/** Turning recovery on hands the server the key of this backup (stored encrypted): the UI says so first. */
export const confirmContact = async (k: CloudKeys, code: string) =>
  (await post<{ email: string }>('/api/recovery/contact/confirm', { id: await backupId(k.fin), raw: k.raw, code })).email
export const removeContact = async (k: CloudKeys) => post('/api/recovery/contact/remove', await ids(k))

export const startReset = async (fin: string) => post('/api/recovery/start', { id: await backupId(fin) })
export interface Recovered { keys: CloudKeys; off: boolean }
export async function verifyReset(fin: string, code: string): Promise<Recovered> {
  const r = await post<{ raw: string; off: boolean }>('/api/recovery/verify', { id: await backupId(fin), code })
  return { keys: await keysFromRaw(fin, r.raw), off: r.off }
}
/** Re-encrypts the saved copy with the new PIN. The old PIN and devices linked with it stop working. */
export async function setNewPin({ keys, off }: Recovered, pin: string): Promise<{ keys: CloudKeys; data?: unknown }> {
  const next = await deriveKeys(keys.fin, pin)
  const data = off ? undefined : (await downloadBackup(keys)).data
  await post('/api/recovery/rekey', { ...(await ids(keys)), raw: next.raw, ...(off ? {} : await encryptBackup(next, data)) })
  return { keys: next, data }
}
