// Trends card (B139) with metric switcher and a "what changed" comparison (A094).
// Changes are shown as numbers only — no colour judgement and no clinical interpretation here;
// warnings come from clinician-configured rules (#8).
import { useState } from 'react'
import { useI18n } from '../i18n/I18n'
import type { DialysisReading } from '../types'
import { TrendChart } from './TrendChart'
import { isSessionDate } from './quick'
import { compare, METRICS, type Metric } from './trends'

const L = {
  az: { title: 'Trendlər', changes: 'Son seans nə qədər dəyişib', metric: 'Göstərici', last: 'Son', prev: 'Əvvəlki', delta: 'Fərq', avg: 'Əvvəlki ortalama', vsAvg: 'Ortalamadan fərq', note: 'Rəqəmlər yalnız dəyişikliyi göstərir; normal olub-olmadığını həkim qiymətləndirir.', empty: 'Hələ dializ seansı yoxdur.' },
  en: { title: 'Trends', changes: 'How the last session changed', metric: 'Measure', last: 'Last', prev: 'Previous', delta: 'Change', avg: 'Earlier average', vsAvg: 'vs average', note: 'Numbers only show the change; the doctor judges whether it is normal.', empty: 'No dialysis sessions yet.' },
}

const sign = (n?: number) => (n === undefined ? '—' : n > 0 ? `+${n}` : String(n))

export function DialysisTrends({ readings: all }: { readings: DialysisReading[] }) {
  const readings = all.filter((r) => isSessionDate(r.date)) // a session without a date has no place on a time line; the history table shows it
  const { lang, tx } = useI18n()
  const t = L[lang]
  const [metric, setMetric] = useState<Metric>('weight')
  if (!readings.length) return <div className="card"><h3>{t.title}</h3><p className="hint">{t.empty}</p></div>
  const changes = compare(readings).filter((c) => c.last !== undefined || c.prev !== undefined)

  return (
    <div className="card trends">
      <h3>{t.title}</h3>
      <div className="segmented" role="group" aria-label={t.metric}>
        {(Object.keys(METRICS) as Metric[]).map((k) => (
          <button key={k} type="button" aria-pressed={metric === k} className={metric === k ? 'on' : ''} onClick={() => setMetric(k)}>
            {METRICS[k].label[lang]}
          </button>
        ))}
      </div>
      <TrendChart readings={readings} metric={metric} />

      <h4>{t.changes}</h4>
      <div className="tablewrap" tabIndex={0} role="region" aria-label={t.changes}>
        <table className="changes">
          <thead><tr><th>{t.metric}</th><th>{t.last}</th><th>{t.prev}</th><th>{t.delta}</th><th>{t.avg}</th><th>{t.vsAvg}</th></tr></thead>
          <tbody>
            {changes.map((c) => (
              <tr key={c.key}>
                <th scope="row">{c.label[lang]} <span className="hint">({tx(c.unit)})</span></th>
                <td>{c.last ?? '—'}</td><td>{c.prev ?? '—'}</td>
                <td className={c.delta ? 'changed' : ''}>{sign(c.delta)}</td>
                <td>{c.avg ?? '—'}</td><td className={c.vsAvg ? 'changed' : ''}>{sign(c.vsAvg)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">{t.note}</p>
    </div>
  )
}
