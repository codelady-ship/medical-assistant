import { describe, expect, it } from 'vitest'
import { smsStatus } from './channels'

const c = { name: 'Demo', relation: 'qızı', fin: 'SYNC001', phone: '+994 00 000 00 00' }

describe('#70 in-app first, SMS only by choice (sandbox)', () => {
  it('default is in-app only, even with contacts', () => {
    expect(smsStatus(undefined)).toBe('qoşulmayıb')
    expect(smsStatus({ contacts: [c] })).toBe('qoşulmayıb')
    expect(smsStatus({ smsSandbox: false, contacts: [c] })).toBe('qoşulmayıb')
  })
  it('opt-in queues to the sandbox only when someone has a phone', () => {
    expect(smsStatus({ smsSandbox: true, contacts: [c] })).toBe('sandbox')
    expect(smsStatus({ smsSandbox: true, contacts: [] })).toBe('qoşulmayıb')
  })
  it('never reports a real send', () => {
    for (const m of [undefined, { smsSandbox: true, contacts: [c] }, { contacts: [c] }]) expect(smsStatus(m)).not.toBe('göndərildi')
  })
})
