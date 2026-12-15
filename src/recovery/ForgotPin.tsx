import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../i18n/I18n'
import type { Key } from '../i18n/strings'
import { backupExists, type CloudKeys } from '../cloud'
import { setNewPin, startReset, verifyReset, type Recovered } from './recovery'
import { errorKey } from './errorKey'

/** #80 Forgotten PIN: e-mailed code → new PIN → the saved data comes back. */
export function ForgotPin({ fin, local, onBack, onDone }: { fin: string; /** this device already holds data for the FIN */ local: boolean; onBack: () => void; onDone: (pin: string, keys: CloudKeys, data?: unknown) => Promise<void> }) {
  const { t, lang } = useI18n()
  const [step, setStep] = useState<'start' | 'code' | 'which' | 'pin'>('start')
  const [code, setCode] = useState('')
  const [found, setFound] = useState<Recovered | null>(null)
  const [pin, setPin] = useState('')
  const [again, setAgain] = useState('')
  const [keepLocal, setKeepLocal] = useState(false)
  const [savedAt, setSavedAt] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<Key | ''>('')
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => { title.current?.focus() }, [step])

  const run = async (job: () => Promise<void>) => {
    setBusy(true); setErr('')
    try { await job() } catch (e) { setErr(errorKey(e)) } finally { setBusy(false) }
  }
  const send = () => run(async () => { await startReset(fin); setCode(''); setStep('code') })
  const check = () => run(async () => { 
    const r = await verifyReset(fin, code)
    setFound(r)
    if (!local || r.off) { setStep('pin'); return }
    // two copies exist: the person decides, otherwise an old device could overwrite newer data
    setSavedAt((await backupExists(fin).catch(() => null))?.savedAt ?? '')
    setStep('which')
  })
  const save = () => {
    if (pin !== again) { setErr('rec.mismatch'); setAgain(''); return }
    return run(async () => { const r = await setNewPin(found!, pin); await onDone(pin, r.keys, keepLocal ? undefined : r.data) })
  }
  const digits = (v: string, n: number) => v.replace(/\D/g, '').slice(0, n)

  return (
    <>
      <button className="linkbtn note" onClick={onBack}>← {fin}</button>
      <h2 ref={title} tabIndex={-1}>{t(step === 'pin' ? 'rec.newTitle' : step === 'which' ? 'rec.which' : 'rec.forgot')}</h2>
      {err && <p className="error" role="alert">{t(err)}</p>}
      {step === 'start' && <>
        <p>{t('rec.startHint')}</p>
        <button className="primary big" disabled={busy} onClick={send}>{t(busy ? 'backup.busy' : 'rec.send')}</button>
      </>}
      {step === 'code' && (
        <form onSubmit={(e) => { e.preventDefault(); check() }}>
          <p role="status">{t('rec.sent')}</p>
          <label htmlFor="rec-code">{t('rec.code')}</label>
          <input id="rec-code" className="finbox" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(digits(e.target.value, 6))} />
          <button className="primary big" disabled={busy || code.length !== 6}>{t(busy ? 'backup.busy' : 'rec.check')}</button>
          <button type="button" className="linkbtn note" disabled={busy} onClick={send}>{t('rec.resend')}</button>
        </form>
      )}
      {step === 'which' && <>
        <p>{t('rec.whichHint')}</p>
        <button className="primary big" onClick={() => { setKeepLocal(false); setStep('pin') }}>{t('rec.useServer')}{savedAt && ` (${new Date(savedAt).toLocaleString(lang === 'en' ? 'en-GB' : 'az-AZ')})`}</button>
        <button className="big" onClick={() => { setKeepLocal(true); setStep('pin') }}>{t('rec.useLocal')}</button>
      </>}
      {step === 'pin' && (
        <form onSubmit={(e) => { e.preventDefault(); save() }}>
          <p>{t(found?.off ? 'rec.newHintOff' : 'rec.newHint')}</p>
          <label htmlFor="rec-pin">{t('rec.pin')}</label>
          <input id="rec-pin" className="finbox" type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={(e) => setPin(digits(e.target.value, 4))} />
          <label htmlFor="rec-pin2">{t('rec.pin2')}</label>
          <input id="rec-pin2" className="finbox" type="password" inputMode="numeric" autoComplete="new-password" value={again} onChange={(e) => setAgain(digits(e.target.value, 4))} />
          <button className="primary big" disabled={busy || pin.length !== 4 || again.length !== 4}>{t(busy ? 'backup.busy' : 'rec.save')}</button>
        </form>
      )}
    </>
  )
}
