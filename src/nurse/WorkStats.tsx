import { useI18n } from '../i18n/I18n'
import { yearsWorked, type YearStat } from './stats'
import { nurseText } from './text'

/** Years of work (declared by the person) and yearly numbers (counted by the system). */
export function WorkStats({ since, stats, nurse, open }: { since?: number; stats: YearStat[]; nurse?: boolean; open?: boolean }) {
  const { lang } = useI18n()
  const s = nurseText(lang)
  const years = yearsWorked(since, new Date().getFullYear())
  /** On the page everyone sees, a very small number could point to one person. */
  const n = (v: number) => (open && v < 5 ? s.fewer : v)
  return (
    <div lang={lang} className="workstats">
      <h3>{s.stats}</h3>
      <p>{s.experience}: <b>{years === null ? s.notGiven : `${years} ${s.years}`}</b>{years === null ? '' : ` (${s.declared})`}</p>
      {stats.length ? (
        <div className="tablewrap" tabIndex={0} role="region" aria-label={s.stats}><table>
          <thead><tr><th scope="col">{s.year}</th><th scope="col">{s.patientsSeen}</th><th scope="col">{nurse ? s.entries : s.visits}</th></tr></thead>
          <tbody>{stats.map((y) => <tr key={y.year}><th scope="row">{y.year}</th><td>{n(y.patients)}</td><td>{n(y.visits)}</td></tr>)}</tbody>
        </table></div>
      ) : <p className="msub">{s.noStats}</p>}
      <p className="hint">{s.statsHint}</p>
    </div>
  )
}
