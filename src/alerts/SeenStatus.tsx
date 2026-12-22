import { useI18n } from '../i18n/I18n'
import type { CareGap, SeenStatus } from './doctorSeen'

/** #66 Next to a family alert: did a doctor see it? */
export function SeenBadge({ status }: { status: SeenStatus }) {
  const { t, lang } = useI18n()
  if (status.kind === 'seen') {
    const when = new Date(status.at).toLocaleString(lang === 'en' ? 'en-GB' : 'az-AZ', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    return <span lang={lang} className="seen yes">✓ {t('seen.yes', { when })}</span>
  }
  return <span lang={lang} className="seen no">{t(status.kind === 'notSeen' ? 'seen.no' : 'seen.noDoctor')}</span>
}

/** #66 Explained empty state on the member page when no doctor or no doctor's limits are set. */
export function CareGapCard({ gap }: { gap: CareGap }) {
  const { t, lang } = useI18n()
  if (!gap) return null
  return (
    <div lang={lang} className="card caregap" role="note" aria-labelledby="cg-h">
      <h3 id="cg-h">{t(gap === 'noDoctor' ? 'gap.noDoctor.t' : 'gap.noLimits.t')}</h3>
      <p>{t(gap === 'noDoctor' ? 'gap.noDoctor.p' : 'gap.noLimits.p')}</p>
      <p className="hint">{t('gap.urgent')} <a href="tel:103"><b>103</b></a></p>
    </div>
  )
}
