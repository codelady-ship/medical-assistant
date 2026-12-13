import { describe, expect, it } from 'vitest'
import { clearAllDrafts, clearDraft, draftKey, emptyFields, isEmptyDraft, loadDraft, MAX_AGE_MS, restoredDate, sanitizeDraft, saveDraft, type DraftStorage, type EntryDraft } from './draft'

const NOW = Date.UTC(2026, 11, 13, 9)

class FakeStorage implements DraftStorage {
  m = new Map<string, string>()
  get length() { return this.m.size }
  key(i: number) { return [...this.m.keys()][i] ?? null }
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null }
  setItem(k: string, v: string) { this.m.set(k, v) }
  removeItem(k: string) { this.m.delete(k) }
}

const draft = (over: Partial<EntryDraft> = {}): EntryDraft => ({
  fields: { ...emptyFields(), weightBefore: '64,2', sysBefore: '145' }, date: '2026-12-01', feelsBad: false, note: '', chat: '', savedAt: NOW, ...over,
})

describe('dialysis entry draft (#65)', () => {
  it('namespaces the key per member id', () => {
    expect(draftKey('m1')).toBe('medasist.draft.m1')
    expect(draftKey('m1')).not.toBe(draftKey('m2'))
  })

  it('round-trips the form fields', () => {
    const s = new FakeStorage()
    const d = draft({ feelsBad: true, note: 'yorğun', chat: 'nəbz 76' })
    saveDraft(s, 'm1', d, NOW)
    expect(loadDraft(s, 'm1', NOW + 1000)).toEqual(d)
    expect(loadDraft(s, 'm2', NOW)).toBeNull()
  })

  it('removes the key when the form becomes empty (e.g. after a save); the date alone does not count', () => {
    const s = new FakeStorage()
    saveDraft(s, 'm1', draft())
    expect(s.m.size).toBe(1)
    saveDraft(s, 'm1', draft({ fields: emptyFields() }))
    expect(s.m.size).toBe(0)
    expect(isEmptyDraft(draft({ fields: emptyFields() }))).toBe(true)
    expect(isEmptyDraft(draft({ fields: emptyFields(), note: '  ' }))).toBe(true)
  })

  it('clearDraft removes only that member', () => {
    const s = new FakeStorage()
    saveDraft(s, 'm1', draft()); saveDraft(s, 'm2', draft())
    clearDraft(s, 'm1')
    expect(loadDraft(s, 'm1')).toBeNull()
    expect(loadDraft(s, 'm2')).not.toBeNull()
  })

  it('clearAllDrafts (logout) removes every draft key and nothing else', () => {
    const s = new FakeStorage()
    saveDraft(s, 'm1', draft()); saveDraft(s, 'm2', draft()); s.setItem('medasist.size', '24')
    clearAllDrafts(s)
    expect([...s.m.keys()]).toEqual(['medasist.size'])
    expect(() => clearAllDrafts(null)).not.toThrow()
  })

  it('drops drafts older than 24 hours, or without a timestamp', () => {
    const s = new FakeStorage()
    saveDraft(s, 'm1', draft(), NOW)
    expect(loadDraft(s, 'm1', NOW + MAX_AGE_MS - 1)).not.toBeNull()
    expect(loadDraft(s, 'm1', NOW + MAX_AGE_MS + 1)).toBeNull()
    expect(s.m.size).toBe(0)
    s.setItem('medasist.draft.m1', JSON.stringify({ fields: { pulse: '76' } }))
    expect(loadDraft(s, 'm1', NOW)).toBeNull()
  })

  it('a restored date is kept only when it is today', () => {
    expect(restoredDate(draft({ date: '2026-12-13' }), '2026-12-13')).toBe('2026-12-13')
    expect(restoredDate(draft({ date: '2026-12-12' }), '2026-12-13')).toBe('2026-12-13')
    expect(restoredDate(null, '2026-12-13')).toBe('2026-12-13')
  })

  it('stores nothing but the known form fields', () => {
    const s = new FakeStorage()
    saveDraft(s, 'm1', { ...draft(), fin: 'X', token: 't', fields: { ...draft().fields, extra: '1' } } as unknown as EntryDraft)
    const stored = JSON.parse(s.getItem('medasist.draft.m1')!)
    expect(Object.keys(stored).sort()).toEqual(['chat', 'date', 'feelsBad', 'fields', 'note', 'savedAt'])
    expect(Object.keys(stored.fields).sort()).toEqual(['diaAfter', 'diaBefore', 'pulse', 'sysAfter', 'sysBefore', 'ufLiters', 'weightAfter', 'weightBefore'])
  })

  it('ignores corrupt or wrongly typed stored data', () => {
    const s = new FakeStorage()
    s.setItem('medasist.draft.m1', '{not json')
    expect(loadDraft(s, 'm1')).toBeNull()
    expect(sanitizeDraft(null)).toBeNull()
    expect(sanitizeDraft('x')).toBeNull()
    const d = sanitizeDraft({ fields: { pulse: 76, sysBefore: '150' }, date: 'yesterday', feelsBad: 'yes', note: 5 })
    expect(d).toEqual({ fields: { ...emptyFields(), sysBefore: '150' }, date: '', feelsBad: false, note: '', chat: '', savedAt: 0 })
  })

  it('caps very long text', () => {
    const d = sanitizeDraft({ fields: {}, note: 'a'.repeat(5000) })
    expect(d!.note.length).toBe(2000)
  })

  it('tolerates missing or failing storage', () => {
    const broken: DraftStorage = { getItem: () => { throw new Error('x') }, setItem: () => { throw new Error('quota') }, removeItem: () => { throw new Error('x') } }
    expect(loadDraft(null, 'm1')).toBeNull()
    expect(loadDraft(broken, 'm1')).toBeNull()
    expect(() => saveDraft(broken, 'm1', draft())).not.toThrow()
    expect(() => clearDraft(broken, 'm1')).not.toThrow()
    expect(() => saveDraft(null, 'm1', draft())).not.toThrow()
  })
})
