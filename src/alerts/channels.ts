import type { Member, Notice } from '../types'

/**
 * #70 Alerts go in-app by default (free, no per-message cost). SMS only when the family opts in,
 * and in this demo only to the sandbox: nothing is sent to a real phone.
 */
export function smsStatus(m: Pick<Member, 'smsSandbox' | 'contacts'> | undefined): Notice['sms'] {
  return m?.smsSandbox && (m.contacts ?? []).some((c) => c.phone) ? 'sandbox' : 'qoşulmayıb'
}
