import { describe, expect, it } from 'vitest'
import type { DialysisReading } from '../types'
import { emptyFields, sanitizeDraft } from './draft'
import { latest, nextField, ORDER, prefillInto } from './quick'

const r = (date: string, sys: number, uf?: number): DialysisReading => ({ id: date, memberId: 'm', date, weightBefore: 62, weightAfter: 60, sysBefore: sys, diaBefore: 90,
  sysAfter: 140, diaAfter: 85, pulse: 78, ufLiters: uf, feelsBad: false, note: '' } as DialysisReading)

describe('#67 quick session entry', () => {
  it('latest picks the most recent date regardless of order', () => {
    expect(latest([r('2026-12-03', 150), r('2026-12-10', 160), r('2026-12-07', 170)])?.date).toBe('2026-12-10')
    expect(latest([])).toBeUndefined()
  })
  it('fills only empty fields and reports exactly which were copied', () => {
    const form = { ...emptyFields(), weightBefore: '63,5', pulse: '81' }
    const { fields, copied } = prefillInto(form, r('2026-12-10', 160))
    expect(fields.weightBefore).toBe('63,5') // typed value kept
    expect(fields.pulse).toBe('81')
    expect(fields.sysBefore).toBe('160')
    expect(copied).toEqual(['weightAfter', 'sysBefore', 'diaBefore', 'sysAfter', 'diaAfter'])
  })
  it('missing or NaN values are never copied (no "NaN" text, no invented UF)', () => {
    const bad = { ...r('2026-12-10', Number.NaN) } as DialysisReading
    const { fields, copied } = prefillInto(emptyFields(), bad)
    expect(fields.sysBefore).toBe('')
    expect(fields.ufLiters).toBe('')
    expect(copied).not.toContain('sysBefore')
    expect(copied).not.toContain('ufLiters')
    expect(prefillInto(emptyFields(), r('2026-12-10', 160, 2.5)).copied).toContain('ufLiters')
  })
  it('copied markers survive the draft round-trip, only for known non-empty fields', () => {
    const d = sanitizeDraft({ fields: { ...emptyFields(), sysBefore: '160' }, date: '2026-12-10', feelsBad: false, note: '', chat: '', savedAt: 1,
      copied: ['sysBefore', 'pulse', 'evil'] })
    expect(d?.copied).toEqual(['sysBefore'])
  })
  it('Enter order walks every field once and ends after UF', () => {
    const seen: string[] = ['weightBefore']
    let k = nextField('weightBefore')
    while (k) { seen.push(k); k = nextField(k) }
    expect(seen).toEqual([...ORDER])
  })
})
