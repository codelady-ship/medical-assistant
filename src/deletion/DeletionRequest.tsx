import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../i18n/I18n'
import type { Key } from '../i18n/strings'
import { deletionEnabled, KINDS, requestDeletion, type DeletionKind } from './deletion'

/** #80 Ask for deletion without signing in. No free text and no FIN, so no health data can arrive here. */
export function DeletionRequest() {
  const { t } = useI18n()
  const [on, setOn] = useState<boolean | null>(null)
  const [kind, setKind] = useState<DeletionKind>('copy')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [ref, setRef] = useState('')
  const [err, setErr] = useState<Key | ''>('')
  const status = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    let stale = false
    deletionEnabled().then((v) => { if (!stale) setOn(v) })
    return () => { stale = true }
  }, [])
  useEffect(() => { if (ref || err) status.current?.focus() }, [ref, err])

  const submit = async () => {
    setBusy(true); setErr('')
    try { setRef(await requestDeletion(kind, email)); setEmail('') } catch (e) {
      const s = (e as { status?: number }).status
      setErr(s === 400 ? 'del.errEmail' : s === 429 ? 'del.errLimit' : 'backup.error')
    } finally { setBusy(false) }
  }
  if (on === null) return null
  if (!on) return <p className="hint">{t('del.notYet')}</p>
  return (
    <div className="backupdel">
      <h4>{t('del.title')}</h4>
      {err && <p ref={status} tabIndex={-1} className="error" role="alert">{t(err)}</p>}
      {ref ? <p ref={status} tabIndex={-1} className="alertbox ok" role="status">{t('del.sent', { ref })}</p> : (
        <form onSubmit={(e) => { e.preventDefault(); submit() }}>
          <p>{t('del.hint')}</p>
          <label htmlFor="del-kind">{t('del.kind')}</label>
          <select id="del-kind" value={kind} onChange={(e) => setKind(e.target.value as DeletionKind)}>
            {KINDS.map((k) => <option key={k} value={k}>{t(`del.${k}`)}</option>)}
          </select>
          <label htmlFor="del-email">{t('del.email')}</label>
          <input id="del-email" type="email" autoComplete="email" required maxLength={120} value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="big" disabled={busy || !email}>{t(busy ? 'backup.busy' : 'del.submit')}</button>
        </form>
      )}
    </div>
  )
}
