import { describe, expect, it } from 'vitest'
import type { Pro } from '../types'
import { afterOwnEdit, bookable, clinics, credStatus, setCredential } from './directory'

const pro = (id: string, extra: Partial<Pro> = {}): Pro => ({
  id, fin: 'F' + id, kind: 'həkim', name: 'Dr ' + id, specialty: 'LOR', license: 'DEMO-' + id, verified: false, hospital: 'Klinika A',
  sector: 'özəl', address: 'Bakı', hours: [], modes: ['oflayn'], price: 30, slotMin: 30, bio: '', education: '', works: [], languages: ['az'], ...extra,
} as Pro)

describe('#17 credential status', () => {
  it('only verified and not suspended is bookable', () => {
    expect(credStatus(pro('a'))).toBe('yoxlamada')
    expect(bookable(pro('a', { verified: true }))).toBe(true)
    expect(bookable(pro('a', { verified: true, suspended: true }))).toBe(false)
  })
  it('admin decision needs a reason, is logged and cannot verify own profile', () => {
    const pros = [pro('a')]
    expect(setCredential(pros, [], 'a', 'təsdiqli', '', 'ADM', 't', 'e1')).toEqual({ problem: 'reason' })
    expect(setCredential(pros, [], 'a', 'təsdiqli', 'reyestr', 'Fa', 't', 'e1')).toEqual({ problem: 'self' })
    const r = setCredential(pros, [], 'a', 'təsdiqli', 'reyestr', 'ADM', 't', 'e1')
    if ('problem' in r) throw new Error('unexpected')
    expect(bookable(r.pros[0])).toBe(true)
    expect(r.log).toEqual([{ id: 'e1', proId: 'a', from: 'yoxlamada', to: 'təsdiqli', reason: 'reyestr', by: 'ADM', at: 't' }])
    const s = setCredential(r.pros, r.log, 'a', 'dayandırılıb', 'şikayət', 'ADM', 't2', 'e2')
    if ('problem' in s) throw new Error('unexpected')
    expect(credStatus(s.pros[0])).toBe('dayandırılıb')
    expect(s.log).toHaveLength(2)
    expect(setCredential(s.pros, s.log, 'a', 'dayandırılıb', 'yenə', 'ADM', 't3', 'e3')).toEqual({ problem: 'same' })
  })
  it('editing a verified profile returns it to review; suspended cannot be edited', () => {
    const v = pro('a', { verified: true })
    expect(afterOwnEdit(v, { ...v, bio: 'yeni' }).verified).toBe(true)
    expect(afterOwnEdit(v, { ...v, license: 'DEMO-X' }).verified).toBe(false)
    const s = pro('a', { suspended: true })
    expect(afterOwnEdit(s, { ...s, name: 'Başqa' })).toBe(s)
    expect(afterOwnEdit(undefined, pro('n', { verified: true })).verified).toBe(false)
  })
  it('clinics page counts verified per clinic', () => {
    expect(clinics([pro('a', { verified: true }), pro('b'), pro('c', { hospital: 'Klinika B' })]))
      .toEqual([{ name: 'Klinika A', sector: 'özəl', address: 'Bakı', verified: 1, total: 2 }, { name: 'Klinika B', sector: 'özəl', address: 'Bakı', verified: 0, total: 1 }])
  })
})
