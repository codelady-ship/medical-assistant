// Draft autosave for the dialysis entry form (#65): what the user typed survives a reload or
// navigating away. Only the form fields are stored — no names, FIN, tokens or other data —
// in this browser's localStorage under a key namespaced per member id. Cleared after a save,
// on logout, and ignored once older than 24 hours.

export const FIELD_KEYS = ['weightBefore', 'weightAfter', 'sysBefore', 'diaBefore', 'sysAfter', 'diaAfter', 'pulse', 'ufLiters'] as const
export type FieldKey = typeof FIELD_KEYS[number]

export type EntryDraft = {
  fields: Record<FieldKey, string>
  date: string
  feelsBad: boolean
  note: string
  chat: string
  /** #67 fields filled from the last session and not edited since (they need confirmation on save) */
  copied?: FieldKey[]
  /** When the draft was last written (ms since epoch); drafts older than MAX_AGE_MS are dropped. */
  savedAt: number
}

/** Minimal storage surface (localStorage in the browser, a fake in tests). */
export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const MAX_TEXT = 2000
export const MAX_AGE_MS = 24 * 60 * 60 * 1000
export const DRAFT_PREFIX = 'medasist.draft.'

export const draftKey = (memberId: string) => `${DRAFT_PREFIX}${memberId}`

export const emptyFields = (): Record<FieldKey, string> =>
  Object.fromEntries(FIELD_KEYS.map((k) => [k, ''])) as Record<FieldKey, string>

/** True when nothing worth keeping was typed (the date alone does not count — it defaults to today). */
export function isEmptyDraft(d: EntryDraft): boolean {
  return FIELD_KEYS.every((k) => !d.fields[k].trim()) && !d.feelsBad && !d.note.trim() && !d.chat.trim()
}

const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, MAX_TEXT) : '')

/** Keeps only the known form fields with the right types; anything else in storage is dropped. */
export function sanitizeDraft(raw: unknown): EntryDraft | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const f = (r.fields && typeof r.fields === 'object' ? r.fields : {}) as Record<string, unknown>
  const fields = emptyFields()
  for (const k of FIELD_KEYS) fields[k] = str(f[k])
  const date = typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : ''
  const savedAt = typeof r.savedAt === 'number' && Number.isFinite(r.savedAt) ? r.savedAt : 0
  const copied = Array.isArray(r.copied) ? FIELD_KEYS.filter((k) => (r.copied as unknown[]).includes(k) && fields[k] !== '') : []
  const d: EntryDraft = { fields, date, feelsBad: r.feelsBad === true, note: str(r.note), chat: str(r.chat), ...(copied.length ? { copied } : {}), savedAt }
  return isEmptyDraft(d) ? null : d
}

/** Restores a draft; one older than 24 h (or without a timestamp) is removed and not restored. */
export function loadDraft(store: DraftStorage | null, memberId: string, now = Date.now()): EntryDraft | null {
  if (!store) return null
  try {
    const s = store.getItem(draftKey(memberId))
    const d = s ? sanitizeDraft(JSON.parse(s)) : null
    if (d && (d.savedAt <= 0 || now - d.savedAt > MAX_AGE_MS || d.savedAt > now + MAX_AGE_MS)) {
      store.removeItem(draftKey(memberId))
      return null
    }
    return d
  } catch {
    return null
  }
}

/** Saves the draft, or removes the key when the form is empty. Storage errors (quota, private mode) are ignored. */
export function saveDraft(store: DraftStorage | null, memberId: string, d: Omit<EntryDraft, 'savedAt'>, now = Date.now()): void {
  if (!store) return
  try {
    const clean = sanitizeDraft({ ...d, savedAt: now })
    if (clean) store.setItem(draftKey(memberId), JSON.stringify(clean))
    else store.removeItem(draftKey(memberId))
  } catch { /* storage unavailable: the form still works, it just is not kept */ }
}

export function clearDraft(store: DraftStorage | null, memberId: string): void {
  if (!store) return
  try { store.removeItem(draftKey(memberId)) } catch { /* ignore */ }
}

/** Removes every member's draft (on logout), so the next person on this device never sees them. */
export function clearAllDrafts(store: Pick<Storage, 'length' | 'key' | 'removeItem'> | null): void {
  if (!store) return
  try {
    const keys: string[] = []
    for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k?.startsWith(DRAFT_PREFIX)) keys.push(k) }
    for (const k of keys) store.removeItem(k)
  } catch { /* ignore */ }
}

/** A restored draft keeps its date only if it is today's; otherwise the entry date starts at today. */
export const restoredDate = (d: EntryDraft | null, today: string) => (d && d.date === today ? d.date : today)
