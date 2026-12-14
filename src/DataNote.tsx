import { useEffect, useRef } from 'react'
import { useI18n } from './i18n/I18n'
import { DATA_NOTE } from './dataNoteContent'

/** #64 In-app data note page (AZ/EN, follows the language switch). */
export default function DataNote({ onBack }: { onBack: () => void }) {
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
        </div>
      ))}
      <p className="hint">{n.notLegal}</p>
    </section>
  )
}
