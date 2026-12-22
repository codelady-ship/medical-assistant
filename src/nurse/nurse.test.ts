import { describe, expect, it } from 'vitest'
import type { Appointment, DialysisReading, Member, Notice } from '../types'
import { load } from '../store'
import { cleanName, findRepeat, allow, cancelDose, cancelReading, liveReadings, markNotices, dayLog, demoNurse, DEMO_NURSE, emptyNurse, findPatient, giveDose, localNow, myPatients, patientLog, withdraw, type NurseData } from './nurse'
import { nurseStats, proStats, yearsWorked } from './stats'
import { nurseText } from './text'

const A: Member = { id: 'demo1', fin: 'PAT0001', name: 'A', condition: 'dializ', ownerFin: 'OWN0001', contacts: [{ name: 'q', relation: 'qızı', fin: 'REL0001', phone: '' }] }
const B: Member = { ...A, id: 'b', fin: 'PAT0002', name: 'B' }
const NOW = '2026-12-20T10:00'
const base = () => allow(emptyNurse(), A, 'OWN0001', 'NRS0001', '2026-12-01')
const dose = (o = {}) => ({ memberId: 'demo1', drug: 'Varfarin', dose: '5 mq', note: '', at: '2026-12-20T09:00', ...o })
const ok = (r: NurseData | string | null) => { if (!r || typeof r === 'string') throw new Error(String(r)); return r }

describe('access', () => {
  it('a FIN opens only a patient who gave consent; unknown and not allowed look the same', () => {
    expect(findPatient(base(), [A, B], 'NRS0001', 'PAT0001')?.id).toBe('demo1')
    expect(findPatient(base(), [A, B], 'NRS0001', 'PAT0002')).toBeUndefined()
    expect(findPatient(base(), [A, B], 'NRS0001', 'XXXXXXX')).toBeUndefined()
    expect(myPatients(base(), [A, B], 'NRS0002')).toEqual([])
  })
  it('only the patient or the account owner gives and withdraws it', () => {
    expect(allow(emptyNurse(), A, 'REL0001', 'NRS0001', NOW).consents).toEqual([])
    expect(allow(emptyNurse(), A, 'NRS0001', 'NRS0001', NOW).consents).toEqual([])
    expect(allow(emptyNurse(), A, 'PAT0001', 'NRS0001', NOW).consents).toHaveLength(1)
    expect(allow(base(), A, 'OWN0001', 'NRS0001', NOW).consents).toHaveLength(1)
    expect(withdraw(base(), A, 'REL0001', 'NRS0001').consents).toHaveLength(1)
    expect(withdraw(base(), A, 'OWN0001', 'NRS0001').consents).toEqual([])
  })
})

describe('medicine log', () => {
  it('needs consent, medicine, dose and a time that is not in the future', () => {
    expect(giveDose(base(), 'NRS0002', dose(), '1', NOW)).toBe('no-access')
    expect(giveDose(base(), 'NRS0001', dose({ drug: ' ' }), '1', NOW)).toBe('drug')
    expect(giveDose(base(), 'NRS0001', dose({ dose: '' }), '1', NOW)).toBe('dose')
    expect(giveDose(base(), 'NRS0001', dose({ at: '' }), '1', NOW)).toBe('time')
    expect(giveDose(base(), 'NRS0001', dose({ at: '2026-12-20T10:01' }), '1', NOW)).toBe('future')
    expect(giveDose(base(), 'NRS0001', dose({ at: '0202-12-20T09:00' }), '1', NOW)).toBe('time')
  })
  it('asks before the same medicine is recorded twice on one day, also when another nurse gave it', () => {
    const d = ok(giveDose(allow(base(), A, 'OWN0001', 'NRS0002', NOW), 'NRS0001', dose(), '1', NOW))
    expect(giveDose(d, 'NRS0002', dose({ drug: ' varfarin ' }), '2', NOW)).toBe('repeat')
    expect(ok(giveDose(d, 'NRS0002', dose(), '2', NOW, true)).given).toHaveLength(2)
    expect(ok(giveDose(d, 'NRS0001', dose({ at: '2026-12-19T09:00' }), '2', NOW)).given).toHaveLength(2)
    const c = ok(cancelDose(d, 'NRS0001', '1', 'səhv xəstə', NOW, 'DEMO-PIN'))
    expect(ok(giveDose(c, 'NRS0001', dose(), '2', NOW)).given).toHaveLength(2)
  })
  it('finds a repeat in any spelling with I, and shortly before or after midnight, but not a daily medicine', () => {
    for (const [a, b] of [['Insulin', 'insulin'], ['VARFARIN', 'Varfarin'], ['İbuprofen', 'ibuprofen'], ['Panadol  500', 'panadol 500']]) {
      expect(giveDose(ok(giveDose(base(), 'NRS0001', dose({ drug: a }), '1', NOW)), 'NRS0001', dose({ drug: b }), '2', NOW), a).toBe('repeat')
    }
    const late = ok(giveDose(base(), 'NRS0001', dose({ at: '2026-12-18T23:50' }), '1', NOW))
    expect(giveDose(late, 'NRS0001', dose({ at: '2026-12-19T00:10' }), '2', NOW)).toBe('repeat')
    expect(findRepeat(late, dose({ at: '2026-12-19T00:10' }))?.id).toBe('1')
    expect(findRepeat(late, dose({ at: '2026-12-19T23:50' }))).toBeUndefined()
    expect(findRepeat(late, dose({ drug: 'Dəmir', at: '2026-12-18T23:55' }))).toBeUndefined()
  })
  it('keeps the author’s name as it was', () => {
    const d = ok(giveDose({ ...base(), names: { NRS0001: 'Nigar' } }, 'NRS0001', dose(), '1', NOW))
    expect({ ...d, names: { NRS0001: 'Başqa' } }.given[0].nurseName).toBe('Nigar')
  })
  it('is deleted only by its author with a reason and a signature, and stays visible', () => {
    const d = ok(giveDose(base(), 'NRS0001', dose(), '1', NOW))
    expect(cancelDose(d, 'NRS0001', '1', 'səhv doza', NOW, null)).toBeNull()
    expect(cancelDose(d, 'NRS0002', '1', 'səhv doza', NOW, 'DEMO-PIN')).toBeNull()
    expect(cancelDose(d, 'NRS0001', '1', '  ', NOW, 'DEMO-PIN')).toBeNull()
    const c = ok(cancelDose(d, 'NRS0001', '1', 'səhv doza', NOW, 'DEMO-PIN'))
    expect(patientLog(c, 'demo1')[0].cancelled).toEqual({ at: NOW, reason: 'səhv doza', signature: 'DEMO-PIN' })
    expect(cancelDose(c, 'NRS0001', '1', 'yenə', NOW, 'DEMO-PIN')).toBeNull()
  })
  it('the day list is the nurse’s own and closes with the consent; the patient keeps the record', () => {
    const d = ok(giveDose(base(), 'NRS0001', dose(), '1', NOW))
    expect(dayLog(d, 'NRS0001', '2026-12-20')).toHaveLength(1)
    expect(dayLog(d, 'NRS0001', '2026-12-19')).toEqual([])
    expect(dayLog(d, 'NRS0001', '')).toEqual([])
    expect(dayLog(d, 'NRS0002', '2026-12-20')).toEqual([])
    const w = withdraw(d, A, 'OWN0001', 'NRS0001')
    expect(dayLog(w, 'NRS0001', '2026-12-20')).toEqual([])
    expect(patientLog(w, 'demo1')).toHaveLength(1)
  })
  it('uses the clock of the device, not UTC', () => expect(localNow(new Date(2026, 0, 5, 1, 7))).toBe('2026-01-05T01:07'))
})

describe('yearly numbers', () => {
  it('a nurse: distinct patients, without deleted entries and other nurses', () => {
    let d = ok(giveDose(base(), 'NRS0001', dose(), '1', NOW))
    d = ok(giveDose(d, 'NRS0001', dose({ drug: 'Dəmir' }), '2', NOW))
    d = ok(giveDose(d, 'NRS0001', dose({ at: '2025-05-01T09:00' }), '3', NOW))
    d = ok(cancelDose(d, 'NRS0001', '2', 'səhv doza', NOW, 'DEMO-PIN'))
    const r = [{ memberId: 'b', date: '2026-02-01', by: 'NRS0001' }, { memberId: 'b', date: '2026-02-01', by: 'NRS0002' }, { memberId: 'b', date: '2026-02-02' }] as DialysisReading[]
    expect(nurseStats(d, r, 'NRS0001')).toEqual([{ year: '2026', patients: 2, visits: 2 }, { year: '2025', patients: 1, visits: 1 }])
  })
  it('a doctor: finished appointments only', () => {
    const a = (date: string, patientFin: string, o = {}) => ({ proId: 'p1', date, patientFin, status: 'ödənilib', ...o }) as Appointment
    expect(proStats('p1', [a('2026-12-01', 'X'), a('2026-12-02', 'X'), a('2026-12-03', 'Y'), a('2026-12-04', 'Z', { status: 'ləğv edilib' }), a('2026-12-20', 'Z'), a('2026-12-01', 'Z', { proId: 'p2' })], '2026-12-20'))
      .toEqual([{ year: '2026', patients: 2, visits: 3 }])
  })
  it('years of work', () => expect([yearsWorked(2016, 2026), yearsWorked(2026, 2026), yearsWorked(2027, 2026), yearsWorked(16, 2026), yearsWorked(undefined, 2026)]).toEqual([10, 0, null, null, null]))
})

it('a profile saved before this feature still opens, with the demo consent only for the demo patient', () => {
  const g = globalThis as { localStorage?: unknown }; g.localStorage ??= { setItem() {}, getItem: () => null }
  expect(load(JSON.stringify({ members: [A] })).nurse.consents).toEqual([{ memberId: 'demo1', nurseFin: DEMO_NURSE, at: '2026-12-01' }])
  expect(load(JSON.stringify({ members: [B] })).nurse).toEqual(emptyNurse())
  expect(demoNurse([B]).consents).toEqual([])
})
it('says that the signature is a demo and not SİMA in both languages', () => {
  for (const l of ['az', 'en'] as const) expect(nurseText(l).signHint + nurseText(l).signed).toMatch(/demo.*SİMA.*demo.*SİMA/is)
})

describe('#103 cancelling a mistyped dialysis session', () => {
  const r = (o: Partial<DialysisReading> = {}): DialysisReading => ({ id: 'r1', memberId: 'demo1', date: '2026-12-20', weightBefore: 62, weightAfter: 60, sysBefore: 140, diaBefore: 85, sysAfter: 125, diaAfter: 75, pulse: 76, feelsBad: false, note: '', by: 'NRS0001', source: 'CENTRE', ...o })
  const list = [r(), r({ id: 'p', by: undefined, source: 'PATIENT' }), r({ id: 'other', by: 'NRS0002' })]
  it('only its own nurse, once, with a reason and a signature; it stays in the list', () => {
    const c = cancelReading(list, 'NRS0001', 'r1', '  çəki səhv  ', NOW, 'DEMO-PIN')!
    expect(c).toHaveLength(3)
    expect(c[0].cancelled).toEqual({ at: NOW, reason: 'çəki səhv', signature: 'DEMO-PIN' })
    expect(cancelReading(c, 'NRS0001', 'r1', 'yenə', NOW, 'DEMO-PIN')).toBeNull() // once
    expect(cancelReading(list, 'NRS0001', 'p', 'səhv', NOW, 'DEMO-PIN')).toBeNull() // the patient's own entry
    expect(cancelReading(list, 'NRS0001', 'other', 'səhv', NOW, 'DEMO-PIN')).toBeNull() // another nurse's
    expect(cancelReading(list, 'NRS0001', 'r1', 'x', NOW, 'DEMO-PIN')).toBeNull() // no real reason
    expect(cancelReading(list, 'NRS0001', 'r1', 'səhv', NOW, null)).toBeNull() // not signed
    expect(cancelReading(list, 'NRS0001', 'nope', 'səhv', NOW, 'DEMO-PIN')).toBeNull()
  })
  it('a cancelled session leaves trends, alerts and the nurse counts', () => {
    const c = cancelReading(list, 'NRS0001', 'r1', 'səhv', NOW, 'DEMO-PIN')!
    expect(liveReadings(c).map((x) => x.id)).toEqual(['p', 'other'])
    expect(nurseStats(emptyNurse(), c, 'NRS0001')).toEqual([])
    expect(nurseStats(emptyNurse(), list, 'NRS0001')).toEqual([{ year: '2026', patients: 1, visits: 1 }])
  })
  it('the texts exist in both languages', () => {
    for (const l of ['az', 'en'] as const) expect(nurseText(l).cancelSession && nurseText(l).sessionCancelled).toBeTruthy()
  })
})

describe('#111 a notice raised by a cancelled session', () => {
  const rd = (o: Partial<DialysisReading> = {}): DialysisReading => ({ id: 'r1', memberId: 'demo1', date: '2026-12-20', weightBefore: 62, weightAfter: 60, sysBefore: 190, diaBefore: 85, sysAfter: 125, diaAfter: 75, pulse: 76, feelsBad: false, note: '', by: 'NRS0001', source: 'CENTRE', ...o })
  const n = (o: Partial<Notice> = {}): Notice => ({ id: 'n1', memberId: 'demo1', readingId: 'r1', date: '2026-12-20', level: 'danger', text: 'Təzyiq yüksəkdir', toFins: ['OWN0001'], phones: [], sms: 'qoşulmayıb', readBy: [], ...o })
  it('is kept and marked with the reason; other notices are untouched', () => {
    const readings = cancelReading([rd()], 'NRS0001', 'r1', 'yazı səhvi', NOW, 'DEMO-PIN')!
    const out = markNotices([n(), n({ id: 'n2', readingId: 'other' }), n({ id: 'old', readingId: undefined })], readings, 'r1')
    expect(out).toHaveLength(3)
    expect(out[0].sessionCancelled).toEqual({ at: NOW, reason: 'yazı səhvi' })
    expect(out[1].sessionCancelled).toBeUndefined()
    expect(out[2].sessionCancelled).toBeUndefined()
  })
  it('nothing changes while the session is not cancelled', () => {
    expect(markNotices([n()], [rd()], 'r1')[0].sessionCancelled).toBeUndefined()
  })
})

describe('#103 a nurse types her own name', () => {
  it('ordinary names stay as typed', () => {
    for (const n of ['Nigar', 'Şəhla Əliyeva-Quliyeva', "O'Neil J.", 'İlahə Çıraqova', 'Yoxla', 'Təsdiq Məmmədov', 'Anna Checkley', 'Ольга Иванова']) expect(cleanName(n)).toBe(n)
  })
  it('a name cannot claim that it was checked', () => {
    for (const n of ['Nigar (ad yoxlanıb)', 'Nigar ✓ yoxlanılıb', 'Nigar YOXLANIB', 'Nigar [təsdiqlənib]', 'Nigar verified ✔', 'Nigar\u202E \u200BChecked', 'Nigar ｖｅｒｉｆｉｅｄ', 'Nigar yoxlamış', 'Nigar ad-yoxlanıb', 'Nigar .verified', 'Nigar che\u034Fcked'])
      expect(cleanName(n)).toMatch(/^Nigar( ad)?$/)
    expect(cleanName('✓ (verified)')).toBe('') // then the FIN is shown
    for (const n of [undefined, '-', '.', '\u3164', ' ']) expect(cleanName(n)).toBe('')
  })
  it('the hint quotes the mark in both languages', () => {
    for (const l of ['az', 'en'] as const) expect(nurseText(l).nameHint).toContain(nurseText(l).unchecked)
  })
})
