import { useI18n } from '../i18n/I18n'
import { cleanName } from './nurse'
import { nurseText } from './text'

/** #103 A nurse types this name herself and nobody checks it: everyone but her sees that beside it. Without a name: the FIN. */
export function NurseName({ name, fin, own }: { name?: string; fin: string; own?: boolean }) {
  const s = nurseText(useI18n().lang)
  const clean = cleanName(name)
  if (!clean) return <>{fin}</>
  return <>{clean}{own ? null : <> <span className="badge">{s.unchecked}</span></>}</>
}
