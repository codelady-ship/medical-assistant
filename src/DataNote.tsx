import { useEffect, useRef, useState } from 'react'
import { useI18n } from './i18n/I18n'
import { DATA_NOTE } from './dataNoteContent'
import type { Key } from './i18n/strings'
import type { CloudKeys } from './cloud'
import { RecoverySettings } from './recovery/RecoverySettings'
import { recoveryEnabled } from './recovery/recovery'
import { DamagedDelete } from './DamagedDelete'
import { hasDamaged } from './store'
import { DeletionRequest } from './deletion/DeletionRequest'

export interface BackupControl { off: boolean; onDelete: () => Promise<void>; onResume: () => Promise<void> }

/** #80 Delete the encrypted server copy (two steps, no browser dialog) and turn saving back on. */
function BackupDelete({ off, onDelete, onResume }: BackupControl) {
  const { t } = useI18n()
  const [asking, setAsking] = useState(false)
  const [cancelled, setCancelled] = useState(false) // focus returns to the delete button
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<Key | ''>('')
  const [err, setErr] = useState<Key | ''>('')
  const [recovery, setRecovery] = useState(false)
  useEffect(() => { recoveryEnabled().then(setRecovery) }, [])
  const status = useRef<HTMLParagraphElement>(null)
  const run = async (job: () => Promise<void>, done: Key) => {
    setBusy(true); setErr(''); setMsg('')
    try { await job(); setMsg(done) } catch (e) {
      const s = (e as { status?: number }).status
      setErr(s === 403 ? 'backup.pin' : s === 429 ? 'backup.locked' : 'backup.error')
    } finally { setBusy(false); setAsking(false) }
  }
  // the pressed button disappears: keep keyboard and screen-reader users on the result
  useEffect(() => { if (msg || err) status.current?.focus() }, [msg, err])
  return (
    <div className="backupdel">
      {err ? <p ref={status} tabIndex={-1} className="error" role="alert">{t(err)}</p>
        : (msg || off) && <p ref={status} tabIndex={-1} className="alertbox ok" role="status">{t(msg || 'backup.off')}</p>}
      {off ? <button className="big" disabled={busy} onClick={() => run(onResume, 'backup.on')}>{t(busy ? 'backup.busy' : 'backup.resume')}</button>
        : !asking ? <button className="big" autoFocus={cancelled} onClick={() => { setCancelled(false); setMsg(''); setErr(''); setAsking(true) }}>{t('backup.delete')}</button>
          : (
            <div role="group" aria-labelledby="bd-warn">
              <p id="bd-warn">{t('backup.warn')}{recovery && ` ${t('rec.deleteWarn')}`}{hasDamaged() && ` ${t('damaged.also')}`}</p>
              <div className="row">
                <button className="big" autoFocus disabled={busy} onClick={() => { setCancelled(true); setAsking(false) }}>{t('backup.cancel')}</button>
                <button className="primary big" disabled={busy} onClick={() => run(onDelete, 'backup.off')}>{t(busy ? 'backup.busy' : 'backup.confirm')}</button>
              </div>
            </div>
          )}
    </div>
  )
}

/** #64 In-app data note page (AZ/EN, follows the language switch). */
export default function DataNote({ onBack, backup, keys }: { onBack: () => void; backup?: BackupControl; keys?: CloudKeys | null }) {
  const { lang } = useI18n()
  const n = DATA_NOTE[lang]
  const h = useRef<HTMLHeadingElement>(null)
  // Move focus to the page title so keyboard and screen-reader users land on the new content.
  useEffect(() => { h.current?.focus(); window.scrollTo({ top: 0 }) }, [])
  return (
    <section className="datanote" aria-labelledby="dn-h">
      <button className="big" onClick={onBack}>{n.back}</button>
      <h2 id="dn-h" ref={h} tabIndex={-1}>{n.title}</h2>
      <p>{n.intro}</p>
      {n.sections.map((s) => (
        <div key={s.id} className="card">
          <h3>{s.title}</h3>
          <ul>{s.items.map((it, i) => <li key={i}>{it}</li>)}</ul>
          {s.id === 'pin' && keys && <RecoverySettings keys={keys} />}
          {s.id === 'delete' && backup && <BackupDelete {...backup} />}
          {s.id === 'delete' && <DamagedDelete />}
          {s.id === 'delete' && <DeletionRequest />}
        </div>
      ))}
      <p className="hint">{n.notLegal}</p>
    </section>
  )
}
