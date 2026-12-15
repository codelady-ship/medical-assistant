import { useEffect, useState } from 'react'
import { useI18n } from '../i18n/I18n'
import type { Key } from '../i18n/strings'
import type { CloudKeys } from '../cloud'
import { confirmContact, recoveryContact, recoveryEnabled, removeContact, startContact, startRemove } from './recovery'
import { errorKey } from './errorKey'

/** #80 Turn PIN recovery on or off (signed in). Says before turning on that the server will hold the key. */
export function RecoverySettings({ keys }: { keys: CloudKeys }) {
  const { t, lang } = useI18n()
  const [on, setOn] = useState<boolean | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [removeAt, setRemoveAt] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<Key | ''>('')
  const [err, setErr] = useState<Key | ''>('')

  useEffect(() => {
    let stale = false
    recoveryEnabled().then(async (enabled) => {
      try {
        const c = await recoveryContact(keys)
        if (!stale) { setSaved(c.email); setRemoveAt(c.removeAt ?? null) }
      } catch (e) {
        // no server copy yet (404) simply means recovery is not set up; anything else is not "off"
        if (!stale && enabled && (e as { status?: number }).status !== 404) setErr(errorKey(e))
      }
      if (!stale) setOn(enabled)
    })
    return () => { stale = true }
  }, [keys])

  const run = async (job: () => Promise<void>) => {
    setBusy(true); setErr(''); setMsg('')
    try { await job() } catch (e) { setErr(errorKey(e)) } finally { setBusy(false) }
  }
  const codeForm = (job: () => Promise<void>) => (
    <form onSubmit={(e) => { e.preventDefault(); run(job) }}>
      <label htmlFor="rec-ccode">{t('rec.code')}</label>
      <input id="rec-ccode" className="finbox" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
      <div className="row">
        <button type="button" className="big" disabled={busy} onClick={() => { setSent(false); setMsg(''); setErr('') }}>{t('backup.cancel')}</button>
        <button className="primary big" disabled={busy || code.length !== 6}>{t(busy ? 'backup.busy' : 'rec.check')}</button>
      </div>
    </form>
  )
  if (on === null) return null
  if (!on && !saved) return <p className="hint">{t('rec.notYet')}</p>
  return (
    <div className="backupdel">
      {err && <p className="error" role="alert">{t(err)}</p>}
      {msg && <p className="alertbox ok" role="status">{t(msg)}</p>}
      {saved ? <>
        <p>{t('rec.active', { email: saved })}</p>
        {removeAt && <p>{t('rec.removeAt', { date: new Date(removeAt).toLocaleDateString(lang === 'en' ? 'en-GB' : 'az-AZ') })}</p>}
        {!sent ? <button className="big" disabled={busy} onClick={() => run(async () => {
          if (!on) { await removeContact(keys, { code: '' }); setSaved(null); setMsg('rec.removed'); return }
          await startRemove(keys); setCode(''); setSent(true); setMsg('rec.contactSent')
        })}>{t(busy ? 'backup.busy' : 'rec.remove')}</button> : codeForm(async () => { await removeContact(keys, { code }); setSaved(null); setRemoveAt(null); setSent(false); setMsg('rec.removed') })}
        {sent && !removeAt && <button className="linkbtn note" disabled={busy} onClick={() => run(async () => { const r = await removeContact(keys, { later: true }); setRemoveAt(r.removeAt ?? null); setSent(false) })}>{t('rec.noMail')}</button>}
      </> : !sent ? (
        <form onSubmit={(e) => { e.preventDefault(); run(async () => { await startContact(keys, email); setCode(''); setSent(true); setMsg('rec.contactSent') }) }}>
          <p>{t('rec.consent')}</p>
          <label htmlFor="rec-email">{t('rec.email')}</label>
          <input id="rec-email" type="email" autoComplete="email" required maxLength={120} value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="big" disabled={busy || !email}>{t(busy ? 'backup.busy' : 'rec.turnOn')}</button>
        </form>
      ) : (
        codeForm(async () => { setSaved(await confirmContact(keys, code)); setSent(false); setEmail(''); setMsg('rec.added') })
      )}
    </div>
  )
}
