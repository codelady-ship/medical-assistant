import { describe, expect, it } from 'vitest'
import type { LimitSet, Notice } from '../types'
import { ackByDoctor, careGap, doctorConnected, seenStatus } from './doctorSeen'

const n: Notice = { id: 'n1', memberId: 'm1', date: '2026-12-10', level: 'danger', text: 'x', toFins: ['FAM0001'], phones: [], sms: 'qoşulmayıb', readBy: ['FAM0001'] }
const active = { memberId: 'm1', status: 'active' } as LimitSet

describe('#66 doctor-seen status', () => {
  it('connected when any doctor lists the member', () => {
    expect(doctorConnected({ DOC0001: ['m2', 'm1'] }, 'm1')).toBe(true)
    expect(doctorConnected({ DOC0001: ['m2'] }, 'm1')).toBe(false)
    expect(doctorConnected({}, 'm1')).toBe(false)
  })
  it('status: no doctor → not seen → seen with time', () => {
    expect(seenStatus(n, false)).toEqual({ kind: 'noDoctor' })
    expect(seenStatus(n, true)).toEqual({ kind: 'notSeen' })
    const acked = ackByDoctor(n, 'DOC0001', '2026-12-10T09:30:00.000Z')
    expect(seenStatus(acked, true)).toEqual({ kind: 'seen', at: '2026-12-10T09:30:00.000Z' })
    // seen stays seen even if the doctor later disconnects: it happened
    expect(seenStatus(acked, false).kind).toBe('seen')
  })
  it('first acknowledgement keeps its time; repeat ack does not duplicate the reader', () => {
    const a = ackByDoctor(n, 'DOC0001', '2026-12-10T09:30:00.000Z')
    const b = ackByDoctor(a, 'DOC0002', '2026-12-11T10:00:00.000Z')
    expect(b.doctorSeen).toEqual({ fin: 'DOC0001', at: '2026-12-10T09:30:00.000Z' })
    expect(b.readBy).toEqual(['FAM0001', 'DOC0001', 'DOC0002'])
    expect(ackByDoctor(a, 'DOC0001', 'later').readBy).toEqual(['FAM0001', 'DOC0001'])
    expect(n.doctorSeen).toBeUndefined() // input not mutated
  })
  it('care gap: no doctor, then no limits, then none', () => {
    expect(careGap({}, [active], 'm1')).toBe('noDoctor')
    expect(careGap({ D: ['m1'] }, [], 'm1')).toBe('noLimits')
    expect(careGap({ D: ['m1'] }, [{ ...active, status: 'draft' } as LimitSet], 'm1')).toBe('noLimits')
    expect(careGap({ D: ['m1'] }, [active], 'm1')).toBeNull()
  })
})
