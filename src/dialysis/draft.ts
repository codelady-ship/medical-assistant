// Draft autosave for the dialysis entry form (#65): what the user typed survives a reload or
// navigating away. Only the form fields are stored — no names, FIN, tokens or other data —
// in this browser's localStorage under a key namespaced per member id. Cleared after a save.

export const FIELD_KEYS = ['weightBefore', 'weightAfter', 'sysBefore', 'diaBefore', 'sysAfter', 'diaAfter', 'pulse', 'ufLiters'] as const
export type FieldKey = typeof FIELD_KEYS[number]

export type EntryDraft = {
  fields: Record<FieldKey, string>
  date: string
  feelsBad: boolean
  note: string
  chat: string
}

/** Minimal storage surface (localStorage in the browser, a fake in tests). */
export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const MAX_TEXT = 2000

export const draftKey = (memberId: string) => `medasist.draft.${memberId}`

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
  const d: EntryDraft = { fields, date, feelsBad: r.feelsBad === true, note: str(r.note), chat: str(r.chat) }
  return isEmptyDraft(d) ? null : d
}

export function loadDraft(store: DraftStorage | null, memberId: string): EntryDraft | null {
  if (!store) return null
  try {
    const s = store.getItem(draftKey(memberId))
    return s ? sanitizeDraft(JSON.parse(s)) : null
  } catch {
    return null
  }
}

/** Saves the draft, or removes the key when the form is empty. Storage errors (quota, private mode) are ignored. */
export function saveDraft(store: DraftStorage | null, memberId: string, d: EntryDraft): void {
  if (!store) return
  try {
    const clean = sanitizeDraft(d)
    if (clean) store.setItem(draftKey(memberId), JSON.stringify(clean))
    else store.removeItem(draftKey(memberId))
  } catch { /* storage unavailable: the form still works, it just is not kept */ }
}

export function clearDraft(store: DraftStorage | null, memberId: string): void {
  if (!store) return
  try { store.removeItem(draftKey(memberId)) } catch { /* ignore */ }
}
