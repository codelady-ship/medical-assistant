import { describe, expect, it } from 'vitest'
import type { DialysisReading, Member, Notice } from '../types'
import { addNote, addToMyPatients, dashboard, editNote, type ClinicalNote } from './doctor'

const m = (id: string, name: string): Member => ({ id, fin: id.toUpperCase().padEnd(7, '0'), name, condition: 'dializ', ownerFin: '7XYZ789' })
const r = (memberId: string, date: string) => ({ id: memberId + date, memberId, date } as DialysisReading)
const n = (memberId: string, readBy: string[]): Notice => ({ id: memberId, memberId, date: '2026-12-01', level: 'danger', text: '', toFins: [], phones: [], sms: 'qoşulmayıb', readBy })

describe('#9 doctor dashboard', () => {
  it('adds a patient once', () => {
    const a = addToMyPatients({}, 'DOC1', 'x')
    expect(addToMyPatients(a, 'DOC1', 'x')).toBe(a)
    expect(addToMyPatients(a, 'DOC2', 'x')).toEqual({ DOC1: ['x'], DOC2: ['x'] })
  })
  it('sorts by unacknowledged alerts, then missing data, and flags gaps over 4 days', () => {
    const members = [m('a', 'Anar'), m('b', 'Bəhruz'), m('c', 'Cəmilə')]
    const rows = dashboard(members, ['a', 'b', 'c', 'gone'], [r('a', '2026-12-07'), r('b', '2026-12-01'), r('b', '2026-12-03')],
      [n('c', []), n('a', ['DOC1'])], 'DOC1', '2026-12-08')
    expect(rows.map((x) => [x.member.id, x.last ?? null, x.missing, x.openAlerts])).toEqual([
      ['c', null, true, 1], ['b', '2026-12-03', true, 0], ['a', '2026-12-07', false, 0],
    ])
  })
  it('#111 a notice whose session was cancelled is not an open alert', () => {
    const c = { ...n('c', []), sessionCancelled: { at: '2026-12-08T10:00', reason: 'yazı səhvi' } }
    expect(dashboard([m('c', 'Cəmilə')], ['c'], [], [c], 'DOC1', '2026-12-08')[0].openAlerts).toBe(0)
  })
})

describe('#9 clinical notes', () => {
  const base = { id: 'n1', memberId: 'a', by: 'DOC1', type: 'izləmə' as const, text: ' Vəziyyət sabit (demo) ', at: '2026-12-08T10:00:00Z' }
  it('adds trimmed notes and refuses empty ones', () => {
    const r1 = addNote([], base) as ClinicalNote[]
    expect(r1[0]).toMatchObject({ text: 'Vəziyyət sabit (demo)', version: 0 })
    expect(addNote([], { ...base, text: '  ' })).toBe('empty')
    expect(addNote([], { ...base, text: 'x'.repeat(4001) })).toBe('too-long')
  })
  it('only the author edits, with the current version', () => {
    const notes = addNote([], base) as ClinicalNote[]
    expect(editNote(notes, 'n1', 'DOC2', 0, 'x')).toBe('not-author')
    const e = editNote(notes, 'n1', 'DOC1', 0, 'Düzəliş') as ClinicalNote[]
    expect(e[0]).toMatchObject({ text: 'Düzəliş', version: 1 })
    expect(editNote(e, 'n1', 'DOC1', 0, 'köhnə')).toBe('stale')
    expect(editNote(e, 'zz', 'DOC1', 1, 'x')).toBe('not-found')
  })
})
