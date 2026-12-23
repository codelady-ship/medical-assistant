import { useI18n } from '../i18n/I18n'
import { useState } from 'react'
import type { Member, ResearchConfig } from '../types'
import { aggregate, type Dimension } from './analytics'

const DIM: Record<Dimension, string> = { sex: 'Cins', age: 'Yaş qrupu', condition: 'Vəziyyət' }

/** #21 B285/B287 — researcher panel: aggregate counts only, never a name, FIN or record. */
export function ResearchPanel({ members, config, year }: { members: Member[]; config: ResearchConfig; year: number }) {
  const [d, setD] = useState<Dimension>('sex')
  const a = aggregate(members, config.optedIn, d, config.k, year)
  return (
    <section className="card" aria-labelledby="rs-h">
      <h2 id="rs-h">Tədqiqat paneli (aqreqat)</h2>
      <p className="msub">Yalnız razılıq vermiş iştirakçılar sayılır. Fərdi qeyd göstərilmir. Real tədqiqat etika komitəsinin təsdiqi olmadan açılmır.</p>
      <div className="chips" role="group" aria-label="Ölçü">
        {(Object.keys(DIM) as Dimension[]).map((x) => <button key={x} className={'chipbtn' + (d === x ? ' on' : '')} onClick={() => setD(x)}>{DIM[x]}</button>)}
      </div>
      {!a.released ? (
        <p role="status" className="badge warn">Kiçik qrup həddi (k) admin tərəfindən təyin edilməyib — məlumat açılmır.</p>
      ) : a.withheld ? (
        <p role="status" className="badge warn">Bu ölçü gizlədilib: başqa ölçüdəki kiçik qrupun sayı buradan hesablana bilər.</p>
      ) : (
        <>
          <table aria-label="Aqreqat">
            <thead><tr><th>{DIM[d]}</th><th>Say</th></tr></thead>
            <tbody>{a.cells.map((c) => <tr key={c.group}><td>{c.group}</td><td>{c.suppressed ? `<${a.k} (gizlədilib)` : c.count}</td></tr>)}</tbody>
          </table>
          <p>Cəmi: {a.total === null ? 'gizlədilib' : a.total} · k = {a.k}</p>
        </>
      )}
    </section>
  )
}

/** The patient's own opt-in/withdrawal for the demo research cohort. */
export function ResearchConsent({ members, optedIn, onChange, onDataNote }: { members: Member[]; optedIn: string[]; onChange: (ids: string[]) => void; onDataNote?: () => void }) {
  const { t, tx } = useI18n()
  if (!members.length) return null
  return (
    <section className="card" aria-labelledby="rc-h">
      <h3 id="rc-h">{tx('Tədqiqatda iştirak (könüllü)')}</h3>
      <p className="msub">{tx('Yalnız anonim say kimi istifadə olunur; istənilən vaxt geri götürə bilərsiniz.')}</p>
      {members.map((m) => (
        <label key={m.id} className="check">
          <input type="checkbox" checked={optedIn.includes(m.id)}
            onChange={(e) => onChange(e.target.checked ? [...optedIn, m.id] : optedIn.filter((x) => x !== m.id))} /> {m.name}
        </label>
      ))}
      {onDataNote && <p><button id="dn-link-research" className="linkbtn note" onClick={onDataNote}>{t('dataNote.link')}</button></p>}
    </section>
  )
}
