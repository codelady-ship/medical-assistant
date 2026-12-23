import { describe, expect, it } from 'vitest'
import type { DialysisReading } from '../types'
import { crisisCheck, emptyPsych, grant, latest, revoke, visibleNotes, type PsychData } from './psych'

const at = '2026-12-09'
const base = (): PsychData => {
  let d = emptyPsych()
  d = grant(d, 'm1', 'PSY0001', 'psychologist', 'psychology', at)
  d = grant(d, 'm1', 'PSY0002', 'psychologist', 'psychology', at)
  d.notes = [
    { id: 'a', memberId: 'm1', authorFin: 'PSY0001', tier: 'private', body: 'şəxsi', at },
    { id: 'b', memberId: 'm1', authorFin: 'PSY0001', tier: 'shared-summary', body: 'xülasə', at },
    { id: 'c', memberId: 'm1', authorFin: 'PSY0001', tier: 'safety', body: 'təhlükəsizlik', at },
    { id: 'd', memberId: 'm1', authorFin: 'PSY0002', tier: 'private', body: 'digər şəxsi', at },
  ]
  return d
}
const ids = (n: { id: string }[] | null) => n?.map((x) => x.id).sort() ?? null

describe('#12 psychology note tiers', () => {
  it('author sees own private + shared + safety; another psychologist never sees it', () => {
    expect(ids(visibleNotes(base(), 'm1', { fin: 'PSY0001', role: 'psychologist', isPatient: false }))).toEqual(['a', 'b', 'c'])
    expect(ids(visibleNotes(base(), 'm1', { fin: 'PSY0002', role: 'psychologist', isPatient: false }))).toEqual(['b', 'c', 'd'])
  })
  it('patient sees shared summary and safety, never private', () => {
    expect(ids(visibleNotes(base(), 'm1', { fin: '5ABC123', role: 'family', isPatient: true }))).toEqual(['b', 'c'])
  })
  it('doctor needs an explicit safety grant and then sees safety only', () => {
    const d = base()
    expect(visibleNotes(d, 'm1', { fin: 'DOC0001', role: 'doctor', isPatient: false })).toBeNull()
    const g = grant(d, 'm1', 'DOC0001', 'doctor', 'safety', at)
    expect(ids(visibleNotes(g, 'm1', { fin: 'DOC0001', role: 'doctor', isPatient: false }))).toEqual(['c'])
  })
  it('admin, researcher, family and ungranted psychologist get nothing; revoke ends access', () => {
    for (const role of ['admin', 'researcher', 'family'] as const) expect(visibleNotes(base(), 'm1', { fin: 'X', role, isPatient: false })).toBeNull()
    expect(visibleNotes(base(), 'm1', { fin: 'PSY0009', role: 'psychologist', isPatient: false })).toBeNull()
    expect(visibleNotes(revoke(base(), 'm1', 'PSY0001', 'psychology'), 'm1', { fin: 'PSY0001', role: 'psychologist', isPatient: false })).toBeNull()
  })
  it('psychology grant only to a psychologist, safety only to a doctor; duplicates ignored', () => {
    expect(() => grant(emptyPsych(), 'm1', 'DOC0001', 'doctor', 'psychology', at)).toThrow(/psixoloq/)
    expect(() => grant(emptyPsych(), 'm1', 'PSY0001', 'psychologist', 'safety', at)).toThrow(/həkim/)
    expect(grant(base(), 'm1', 'PSY0001', 'psychologist', 'psychology', at).grants).toHaveLength(2)
  })
})

describe('#12 crisis protocol', () => {
  it('detects self-harm and violence in AZ (with and without diacritics), EN and RU', () => {
    expect(crisisCheck('Artıq yaşamaq istəmirəm')).toBe('self-harm')
    expect(crisisCheck('yasamaq istemirem')).toBe('self-harm')
    expect(crisisCheck('I want to die')).toBe('self-harm')
    expect(crisisCheck('хочу покончить с собой')).toBe('self-harm')
    expect(crisisCheck('Ərim məni döyür')).toBe('violence')
  })
  it('finds the words written with capital İ and I (phones start a sentence with a capital)', () => {
    for (const t of ['İntihar haqqında danışır', 'Intihar', 'INTIHAR', 'ÖLMƏK İSTƏYİRƏM', 'YAŞAMAQ İSTƏMİRƏM', 'yasamaq istəmirəm yox, YASAMAQ ISTEMIREM']) expect(crisisCheck(t), t).toBe('self-harm')
    for (const t of ['Zorakılıq var', 'ZORAKILIQ', 'TƏHDİD EDİR']) expect(crisisCheck(t), t).toBe('violence')
  })
  it('returns null for ordinary text', () => {
    expect(crisisCheck('Bu gün yuxum yaxşı idi')).toBeNull()
  })
})

describe('#12 chronic templates', () => {
  const r = (date: string, sys: number): DialysisReading => ({ id: date, memberId: 'm1', date, weightBefore: 70, weightAfter: 68, sysBefore: sys,
    diaBefore: 80, sysAfter: 120, diaAfter: 75, pulse: 72, feelsBad: false, note: '' })
  it('takes the latest reading per metric and never invents glucose', () => {
    const rs = [r('2026-12-01', 130), r('2026-12-05', 142)]
    expect(latest(rs, 'm1', 'sys')).toEqual({ value: 142, date: '2026-12-05' })
    expect(latest([...rs, r('2026-12-05', 150)], 'm1', 'sys')?.value).toBe(150) // typed again on the same date: the last one counts
    expect(latest(rs, 'm1', 'glucose')).toBeNull()
    expect(latest(rs, 'm2', 'sys')).toBeNull()
  })
})
