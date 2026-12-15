import type { Key } from '../i18n/strings'

export function errorKey(e: unknown): Key {
  const s = (e as { status?: number } | null)?.status
  return s === 400 ? 'rec.errInput' : s === 403 ? 'rec.errCode' : s === 404 ? 'rec.errNone' : s === 409 ? 'rec.errBusy' : s === 429 ? 'rec.errLimit' : 'backup.error'
}
