import { describe, expect, it } from 'vitest'
import { approve, canPrescribe, revokeRx, validateDraft, visibleRx, type Prescription, type RxDraft } from './prescriptions'

const today = '2026-12-09'
const draft: RxDraft = { drug: 'Demo-Amlodipin', ingredient: 'amlodipine', dose: '5 mg', regimen: 'gündə 1 dəfə', durationDays: 30,
  quantity: 30, refills: 0, validUntil: '2027-01-08', controlled: false }
const rx = (over: Partial<Prescription> = {}): Prescription => ({ id: 'r1', memberId: 'm1', prescriberFin: '1DOC001', status: 'draft', ...draft, ...over })

describe('#13 prescription drafts', () => {
  it('validates the same fields as the server', () => {
    expect(validateDraft(draft, today)).toBeNull()
    expect(validateDraft({ ...draft, quantity: 0 }, today)).toMatch(/Miqdar/)
    expect(validateDraft({ ...draft, validUntil: '2026-12-01' }, today)).toMatch(/Etibarlılıq/)
    expect(validateDraft({ ...draft, validUntil: '2028-01-01' }, today)).toMatch(/1 il/)
    expect(validateDraft({ ...draft, ingredient: ' ' }, today)).toMatch(/Təsiredici/)
  })
  it('only a treating doctor prescribes — never a psychologist, patient or admin', () => {
    expect(canPrescribe('doctor', true)).toBe(true)
    expect(canPrescribe('doctor', false)).toBe(false)
    for (const r of ['psychologist', 'family', 'admin', 'researcher']) expect(canPrescribe(r, true)).toBe(false)
  })
  it('only the prescriber approves; the signature is visibly a mock; approval happens once', () => {
    expect(() => approve(rx(), '1DOC003', `${today}T10:00`)).toThrow(/yazan həkim/)
    const a = approve(rx(), '1DOC001', `${today}T10:00`)
    expect(a.status).toBe('approved')
    expect(a.signature).toMatch(/^MOCK-[0-9a-f]{8}$/)
    expect(() => approve(a, '1DOC001', `${today}T10:01`)).toThrow(/artıq/)
  })
  it('controlled drugs cannot be approved until a maximum validity is configured', () => {
    expect(() => approve(rx({ controlled: true }), '1DOC001', `${today}T10:00`)).toThrow(/təyin edilməyib/)
    expect(() => approve(rx({ controlled: true }), '1DOC001', `${today}T10:00`, 14)).toThrow(/14 gün/)
    expect(approve(rx({ controlled: true, validUntil: '2026-12-20' }), '1DOC001', `${today}T10:00`, 14).status).toBe('approved')
  })
  it('revocation needs the prescriber, an approved prescription and a reason', () => {
    const a = approve(rx(), '1DOC001', `${today}T10:00`)
    expect(() => revokeRx(rx(), '1DOC001', 'səbəb')).toThrow(/təsdiqlənmiş/)
    expect(() => revokeRx(a, '1DOC003', 'səbəb')).toThrow(/yazan həkim/)
    expect(() => revokeRx(a, '1DOC001', ' ')).toThrow(/Səbəb/)
    expect(revokeRx(a, '1DOC001', 'doza dəyişir')).toMatchObject({ status: 'revoked', revokeReason: 'doza dəyişir' })
  })
  it('drafts are visible only to their author', () => {
    const all = [rx(), rx({ id: 'r2', status: 'approved' }), rx({ id: 'r3', memberId: 'm2', status: 'approved' })]
    expect(visibleRx(all, 'm1', '5ABC123').map((r) => r.id)).toEqual(['r2'])
    expect(visibleRx(all, 'm1', '1DOC001').map((r) => r.id)).toEqual(['r1', 'r2'])
  })
})
