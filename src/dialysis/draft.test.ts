import { describe, expect, it } from 'vitest'
import { clearDraft, draftKey, emptyFields, isEmptyDraft, loadDraft, sanitizeDraft, saveDraft, type DraftStorage, type EntryDraft } from './draft'

class FakeStorage implements DraftStorage {
  m = new Map<string, string>()
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null }
  setItem(k: string, v: string) { this.m.set(k, v) }
  removeItem(k: string) { this.m.delete(k) }
}

const draft = (over: Partial<EntryDraft> = {}): EntryDraft => ({
  fields: { ...emptyFields(), weightBefore: '64,2', sysBefore: '145' }, date: '2026-12-01', feelsBad: false, note: '', chat: '', ...over,
})

describe('dialysis entry draft (#65)', () => {
  it('namespaces the key per member id', () => {
    expect(draftKey('m1')).toBe('medasist.draft.m1')
    expect(draftKey('m1')).not.toBe(draftKey('m2'))
  })

  it('round-trips the form fields', () => {
    const s = new FakeStorage()
    const d = draft({ feelsBad: true, note: 'yorğun', chat: 'nəbz 76' })
    saveDraft(s, 'm1', d)
    expect(loadDraft(s, 'm1')).toEqual(d)
    expect(loadDraft(s, 'm2')).toBeNull()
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

  it('stores nothing but the known form fields', () => {
    const s = new FakeStorage()
    saveDraft(s, 'm1', { ...draft(), fin: 'X', token: 't', fields: { ...draft().fields, extra: '1' } } as unknown as EntryDraft)
    const stored = JSON.parse(s.getItem('medasist.draft.m1')!)
    expect(Object.keys(stored).sort()).toEqual(['chat', 'date', 'feelsBad', 'fields', 'note'])
    expect(Object.keys(stored.fields).sort()).toEqual(['diaAfter', 'diaBefore', 'pulse', 'sysAfter', 'sysBefore', 'ufLiters', 'weightAfter', 'weightBefore'])
  })

  it('ignores corrupt or wrongly typed stored data', () => {
    const s = new FakeStorage()
    s.setItem('medasist.draft.m1', '{not json')
    expect(loadDraft(s, 'm1')).toBeNull()
    expect(sanitizeDraft(null)).toBeNull()
    expect(sanitizeDraft('x')).toBeNull()
    const d = sanitizeDraft({ fields: { pulse: 76, sysBefore: '150' }, date: 'yesterday', feelsBad: 'yes', note: 5 })
    expect(d).toEqual({ fields: { ...emptyFields(), sysBefore: '150' }, date: '', feelsBad: false, note: '', chat: '' })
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
