import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '../i18n/I18n'
import { CoreApi } from '../dialysis/api'
import { CoreAuth, CoreAuthError, coreBase, type Me } from './auth'
import type { DialysisReading } from '../types'

/** Published code of the SYNTHETIC demo backend (render.yaml MEDASSIST_AUTH_DEMO_CODE). */
export const DEMO_CODE = '246810'

/** #68: who entered each server session; centre staff entries read "mərkəz" / "centre". */
const SOURCE_KEY = { PATIENT: 'core.src.PATIENT', CLINIC: 'core.src.CLINIC', DEVICE: 'core.src.DEVICE', CENTRE: 'core.src.CENTRE' } as const

/** Day 8: sign in to the core API (OTP → JWT). Rendered only when VITE_CORE_API_URL is configured. */
export function CoreLogin() {
  const { t } = useI18n()
  const base = coreBase()
  const auth = useMemo(() => (base ? new CoreAuth(base) : null), [base])
  const [phone, setPhone] = useState('+994000000001')
  const [challenge, setChallenge] = useState<{ id: string; demo: boolean } | null>(null)
  const [code, setCode] = useState('')
  const [me, setMe] = useState<Me | null>(null)
  const [sessions, setSessions] = useState<DialysisReading[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const loadMe = async (stale = () => false) => {
    if (!auth || !base) return
    const m = await auth.get<Me>('/api/v1/me')
    if (stale()) return
    setMe(m)
    if (m.roles.includes('patient')) {
      const p = await auth.get<{ id: string }>('/api/v1/patients/me')
      const list = await new CoreApi(base, () => auth.session()?.token ?? null).sessions(p.id).catch(() => [])
      if (!stale()) setSessions(list)
    }
  }
  const logout = () => { auth?.logout(); setMe(null); setSessions(null); setChallenge(null) }

  // After a reload the token is still in this tab: open the signed-in view again. A token the server refuses is removed.
  useEffect(() => {
    if (!auth?.session()) return
    let stale = false
    setBusy(true)
    loadMe(() => stale).catch((e) => {
      if (stale) return
      if (e instanceof CoreAuthError && (e.status === 401 || e.status === 403)) logout()
      else setErr(t('core.errNet'))
    }).finally(() => { if (!stale) setBusy(false) })
    return () => { stale = true }
  }, [auth])

  if (!auth || !base) return null

  const fail = (e: unknown) => {
    const s = e instanceof CoreAuthError ? e.status : 0
    setErr(s === 400 ? t('core.errSandbox') : s === 401 ? t('core.errCode') : s === 429 ? t('core.errLocked') : t('core.errNet'))
  }

  const send = async () => {
    setErr(''); setBusy(true)
    try { const c = await auth.start(phone); setChallenge({ id: c.challengeId, demo: !!c.demoCode }); setCode('') } catch (e) { fail(e) } finally { setBusy(false) }
  }
  const verify = async () => {
    if (!challenge) return
    setErr(''); setBusy(true)
    try { await auth.verify(challenge.id, code); await loadMe() } catch (e) { fail(e) } finally { setBusy(false) }
  }

  return (
    <section className="card core-login" aria-labelledby="core-title">
      <h2 id="core-title">{t('core.title')}</h2>
      {!me && <p className="hint">{t('core.intro')}</p>}
      {busy && <p className="hint" role="status">{t('core.waking')}</p>}
      {err && <p className="error" role="alert">{err}</p>}
      {!me && !challenge && (
        <form onSubmit={(e) => { e.preventDefault(); send() }}>
          <label htmlFor="core-phone">{t('core.phone')}</label>
          <input id="core-phone" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <button type="submit" disabled={busy}>{t('core.send')}</button>
        </form>
      )}
      {!me && challenge && (
        <form onSubmit={(e) => { e.preventDefault(); verify() }}>
          <label htmlFor="core-code">{t('core.code')}</label>
          <input id="core-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          {challenge.demo && <p className="hint">{t('core.demoHint', { code: DEMO_CODE })}</p>}
          <button type="submit" disabled={busy || code.length !== 6}>{t('core.verify')}</button>
        </form>
      )}
      {me && (
        <>
          <p>{t('core.signedIn', { name: me.displayName, role: me.roles.join(', ') })}</p>
          {sessions && (
            <>
              <h3>{t('core.sessions')}</h3>
              {sessions.length === 0 ? <p className="hint">{t('core.noSessions')}</p> : (
                <ul>{sessions.slice(0, 10).map((s) => (
                  <li key={s.id}>{s.date}: {s.weightBefore} → {s.weightAfter} kg · {t(SOURCE_KEY[s.source ?? 'PATIENT'] ?? SOURCE_KEY.PATIENT)}</li>
                ))}</ul>
              )}
            </>
          )}
          <button onClick={logout}>{t('core.logout')}</button>
        </>
      )}
    </section>
  )
}
