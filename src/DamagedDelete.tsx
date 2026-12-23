import { useState } from 'react'
import { useI18n } from './i18n/I18n'
import { deleteDamaged, hasDamaged } from './store'

/** Unreadable data kept aside in this browser still holds readable health data: the person can delete it (two steps, no browser dialog). */
export function DamagedDelete({ onDone }: { onDone?: () => void }) {
  const { t } = useI18n()
  const [step, setStep] = useState<'' | 'ask' | 'cancelled' | 'done'>('')
  if (step === 'done') return <p className="alertbox ok" role="status">{t('damaged.done')}</p>
  if (!hasDamaged()) return null
  if (step !== 'ask') return <button className="big" autoFocus={step === 'cancelled'} onClick={() => setStep('ask')}>{t('damaged.delete')}</button>
  return (
    <div role="group" aria-label={t('damaged.delete')}>
      <p>{t('damaged.ask')}</p>
      <div className="row">
        <button className="big" autoFocus onClick={() => setStep('cancelled')}>{t('backup.cancel')}</button>
        <button className="primary big" onClick={() => { deleteDamaged(); setStep('done'); onDone?.() }}>{t('damaged.yes')}</button>
      </div>
    </div>
  )
}
