// Accessible SVG trend chart (A093, B139, B140). Filled point = reviewed by a clinician/source,
// hollow point = not reviewed yet. Dashed band = no session for longer than the usual schedule.
// A data table with the same values is always available for screen readers and keyboard users.
import { useI18n } from '../i18n/I18n'
import type { DialysisReading } from '../types'
import { gaps, METRICS, series, type Metric } from './trends'

const W = 640, H = 220, PAD = { l: 44, r: 12, t: 12, b: 28 }
const COLORS = ['var(--primary)', 'var(--text)']
const DASH = ['', '6 4']

const L = {
  az: { reviewed: 'həkim/mənbə təsdiqləyib', unreviewed: 'hələ yoxlanmayıb', gap: 'məlumat yoxdur', table: 'Cədvəl kimi göstər', date: 'Tarix', missing: 'Bu tarixlərdə dəyər daxil edilməyib', none: 'Qrafik üçün ən azı bir ölçmə lazımdır.', status: 'Status' },
  en: { reviewed: 'reviewed by clinician/source', unreviewed: 'not reviewed yet', gap: 'no data', table: 'Show as table', date: 'Date', missing: 'No value entered on these dates', none: 'At least one reading is needed for a chart.', status: 'Status' },
}

export function TrendChart({ readings, metric }: { readings: DialysisReading[]; metric: Metric }) {
  const { lang, tx } = useI18n()
  const t = L[lang]
  const m = METRICS[metric]
  const all = m.series.map((s) => ({ def: s, ...series(readings, s) }))
  const pts = all.flatMap((s) => s.points)
  if (!pts.length) return <p className="hint">{t.none}</p>

  const dates = [...new Set(readings.map((r) => r.date))].sort()
  const day = (d: string) => Date.parse(d + 'T00:00:00Z')
  const x0 = day(dates[0]), x1 = Math.max(day(dates[dates.length - 1]), x0 + 86_400_000)
  const vals = pts.map((p) => p.value)
  const pad = Math.max(1, (Math.max(...vals) - Math.min(...vals)) * 0.15)
  const y0 = Math.floor(Math.min(...vals) - pad), y1 = Math.ceil(Math.max(...vals) + pad)
  const x = (d: string) => PAD.l + ((day(d) - x0) / (x1 - x0)) * (W - PAD.l - PAD.r)
  const y = (v: number) => H - PAD.b - ((v - y0) / (y1 - y0)) * (H - PAD.t - PAD.b)
  const ticks = [y0, Math.round((y0 + y1) / 2), y1]
  const g = gaps(readings)
  const title = `${m.label[lang]} (${tx(m.unit)})`
  const missing = [...new Set(all.flatMap((s) => s.missing))]

  return (
    <figure className="trend">
      <figcaption><b>{title}</b></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: ${dates[0]} – ${dates[dates.length - 1]}`} className="trend-svg">
        {g.map((gp) => (
          <g key={gp.from} className="trend-gap">
            <rect x={x(gp.from)} y={PAD.t} width={x(gp.to) - x(gp.from)} height={H - PAD.t - PAD.b} />
            <text x={(x(gp.from) + x(gp.to)) / 2} y={PAD.t + 14} textAnchor="middle">{t.gap} ({gp.days - 1})</text>
          </g>
        ))}
        {ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="trend-grid" />
            <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end" className="trend-axis">{v}</text>
          </g>
        ))}
        <text x={PAD.l} y={H - 8} className="trend-axis">{dates[0]}</text>
        <text x={W - PAD.r} y={H - 8} textAnchor="end" className="trend-axis">{dates[dates.length - 1]}</text>
        {all.map((s, i) => (
          <g key={s.def.key}>
            <polyline fill="none" stroke={COLORS[i]} strokeWidth={2.5} strokeDasharray={DASH[i]}
              points={s.points.map((p) => `${x(p.date)},${y(p.value)}`).join(' ')} />
            {s.points.map((p) => (
              <circle key={p.date} cx={x(p.date)} cy={y(p.value)} r={5} stroke={COLORS[i]} strokeWidth={2.5}
                fill={p.reviewed ? COLORS[i] : 'var(--card)'} data-reviewed={p.reviewed}>
                <title>{`${p.date}: ${p.value} ${tx(m.unit)} — ${p.reviewed ? t.reviewed : t.unreviewed}`}</title>
              </circle>
            ))}
          </g>
        ))}
      </svg>
      <p className="trend-legend">
        {all.map((s, i) => (
          <span key={s.def.key}><svg width="28" height="10" aria-hidden="true"><line x1="0" x2="28" y1="5" y2="5" stroke={COLORS[i]} strokeWidth="3" strokeDasharray={DASH[i]} /></svg> {s.def.label[lang]}</span>
        ))}
        <span><span className="dot filled" aria-hidden="true" /> {t.reviewed}</span>
        <span><span className="dot" aria-hidden="true" /> {t.unreviewed}</span>
        {g.length > 0 && <span><span className="gapkey" aria-hidden="true" /> {t.gap}</span>}
      </p>
      {missing.length > 0 && <p className="hint">{t.missing}: {missing.join(', ')}</p>}
      <details>
        <summary>{t.table}</summary>
        <div className="tablewrap" tabIndex={0} role="region" aria-label={title}>
          <table>
            <thead><tr><th>{t.date}</th>{all.map((s) => <th key={s.def.key}>{s.def.label[lang]} ({tx(m.unit)})</th>)}<th>{t.status}</th></tr></thead>
            <tbody>
              {[...readings].sort((a, b) => b.date.localeCompare(a.date)).map((r) => (
                <tr key={r.id}>
                  <td>{r.date}</td>
                  {all.map((s) => <td key={s.def.key}>{s.def.get(r) ?? '—'}</td>)}
                  <td>{r.verification === 'CLINICIAN_CONFIRMED' || r.verification === 'SOURCE_VERIFIED' ? t.reviewed : t.unreviewed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}
