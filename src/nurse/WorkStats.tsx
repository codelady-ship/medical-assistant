import { useI18n } from '../i18n/I18n'
import { yearsWorked, type YearStat } from './stats'
import { nurseText } from './text'

/** Years of work (declared by the person) and yearly numbers (counted by the system). */
export function WorkStats({ since, stats, nurse }: { since?: number; stats: YearStat[]; nurse?: boolean }) {
  const s = nurseText(useI18n().lang)
  const years = yearsWorked(since, new Date().getFullYear())
  return (
    <div className="workstats">
      <h3>{s.stats}</h3>
      <p>{s.experience}: <b>{years === null ? s.notGiven : `${years} ${s.years}`}</b>{years === null ? '' : ` (${s.declared})`}</p>
      {stats.length ? (
        <table>
          <thead><tr><th scope="col">{s.year}</th><th scope="col">{s.patientsSeen}</th><th scope="col">{nurse ? s.entries : s.visits}</th></tr></thead>
          <tbody>{stats.map((y) => <tr key={y.year}><th scope="row">{y.year}</th><td>{y.patients}</td><td>{y.visits}</td></tr>)}</tbody>
        </table>
      ) : <p className="msub">{s.noStats}</p>}
      <p className="hint">{s.statsHint}</p>
    </div>
  )
}
