import { describe, expect, it } from 'vitest'
import type { Prescription } from '../rx/prescriptions'
import { dispense, emptyPharmacy, issueQr, move, newToken, nextMoves, resolve, type PharmacyData } from './pharmacy'

const now = new Date('2026-12-09T10:00:00')
const rx: Prescription = { id: 'r1', memberId: 'm1', prescriberFin: '1DOC001', drug: 'Demo-Metformin', ingredient: 'metformin', dose: '500 mg',
  regimen: 'gündə 2 dəfə', durationDays: 30, quantity: 10, refills: 1, validUntil: '2026-12-30', controlled: false, status: 'approved' }

describe('#18 QR token', () => {
  it('is opaque: prefix + random characters only, never the FIN, drug or ids', () => {
    const t = newToken()
    expect(t).toMatch(/^MA1:[0-9a-z]{32}$/)
    expect(t).not.toContain('5ABC123')
    expect(t).not.toContain('Metformin')
    expect(newToken()).not.toBe(t)
  })
  it('only for approved, unexpired prescriptions; re-issue revokes the previous one', () => {
    expect(() => issueQr(emptyPharmacy(), { ...rx, status: 'draft' }, now)).toThrow(/təsdiqlənmiş/)
    expect(() => issueQr(emptyPharmacy(), { ...rx, validUntil: '2026-12-01' }, now)).toThrow(/bitib/)
    const a = issueQr(emptyPharmacy(), rx, now, 'MA1:a')
    const b = issueQr(a, rx, now, 'MA1:b')
    expect(b.tokens.filter((t) => !t.revoked).map((t) => t.token)).toEqual(['MA1:b'])
    expect(resolve(b, [rx], '1APT001', 'MA1:a', now)).toEqual({ ok: false, reason: 'gone' })
  })
  it('expires after 72 h even if the prescription is valid longer', () => {
    const d = issueQr(emptyPharmacy(), rx, now, 'MA1:t')
    expect(resolve(d, [rx], '1APT001', 'MA1:t', new Date('2026-12-12T09:59:00')).ok).toBe(true)
    expect(resolve(d, [rx], '1APT001', 'MA1:t', new Date('2026-12-12T10:01:00'))).toEqual({ ok: false, reason: 'gone' })
  })
})

describe('#18 scanning and dispensing', () => {
  const d0: PharmacyData = issueQr(emptyPharmacy(), rx, now, 'MA1:t')
  it('only a pharmacist of a verified pharmacy can scan', () => {
    expect(resolve(d0, [rx], '1APT002', 'MA1:t', now)).toEqual({ ok: false, reason: 'not-pharmacy' })
    expect(resolve(d0, [rx], '1DOC001', 'MA1:t', now)).toEqual({ ok: false, reason: 'not-pharmacy' })
    expect(resolve(d0, [rx], '1APT001', '5ABC123', now)).toEqual({ ok: false, reason: 'unknown' })
    expect(resolve(d0, [rx], '1APT001', 'MA1:t', now)).toMatchObject({ ok: true, remaining: 20 })
  })
  it('never exceeds quantity × (1 + refills); a revoked prescription is gone', () => {
    const d1 = dispense(d0, [rx], '1APT001', 'MA1:t', 15, now)
    expect(() => dispense(d1, [rx], '1APT001', 'MA1:t', 6, now)).toThrow(/yalnız 5/)
    expect(resolve(dispense(d1, [rx], '1APT001', 'MA1:t', 5, now), [rx], '1APT001', 'MA1:t', now)).toMatchObject({ remaining: 0 })
    expect(() => dispense(d0, [{ ...rx, status: 'revoked' }], '1APT001', 'MA1:t', 1, now)).toThrow(/etibarlı deyil/)
  })
})

describe('#18 supply request state machine', () => {
  const d: PharmacyData = { ...emptyPharmacy(), supply: [{ id: 's1', memberId: 'm1', pharmacyId: 'ph1', drug: 'Demo-Insulin', qty: 2, status: 'REQUESTED', at: '' }] }
  it('staff move forward, the patient may only cancel, invalid moves throw', () => {
    expect(nextMoves('REQUESTED', 'staff')).toEqual(['ACCEPTED', 'REJECTED'])
    expect(nextMoves('AVAILABLE', 'patient')).toEqual([])
    expect(() => move(d, 's1', 'IN_TRANSIT', 'staff')).toThrow()
    expect(() => move(d, 's1', 'ACCEPTED', 'patient')).toThrow()
    const a = move(move(move(d, 's1', 'ACCEPTED', 'staff'), 's1', 'IN_TRANSIT', 'staff'), 's1', 'AVAILABLE', 'staff')
    expect(a.supply[0].status).toBe('AVAILABLE')
    expect(() => move(a, 's1', 'CANCELLED', 'patient')).toThrow()
    expect(move(d, 's1', 'CANCELLED', 'patient').supply[0].status).toBe('CANCELLED')
  })
})
