import { useRef, useState } from 'react'
import { useI18n } from '../i18n/I18n'
import { cleanName, localNow } from '../nurse/nurse'
import { NurseName } from '../nurse/NurseName'
import { uid } from '../store'
import { addPain, key, markWrong, needsHelpNow, painOf, placesOf, type Author, type Feel, type Level, type PainReport, type Part, type Place, type Sign, type Strength } from './pain'
import { AUTHORS, FEELS, LEVELS, SIGNS, painText, placeName } from './text'

/** x, y, width, height; paired parts are drawn for the left edge of the picture and mirrored. */
const BOX: Record<Part, [number, number, number, number]> = {
  head: [76, 4, 48, 54], neck: [88, 60, 24, 16], chest: [66, 78, 68, 56], upper: [68, 136, 64, 38], lower: [66, 176, 68, 40],
  shoulder: [36, 78, 28, 32], arm: [28, 112, 26, 88], hand: [22, 202, 28, 32], thigh: [66, 218, 32, 66], knee: [66, 286, 32, 28], leg: [67, 316, 30, 66], foot: [58, 384, 39, 26],
}
/** Facing us, the patient's right is on the left of the picture; from behind it is on the right. */
const left = (p: Place) => { const [x, , w] = BOX[p.part]; return !p.side || (p.side === 'R') === (p.view === 'front') ? x : 200 - x - w }
const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

function Body({ view, chosen, onPick, name }: { view: Place['view']; chosen: string[]; onPick?: (k: string) => void; name: (k: string) => string }) {
  return (
    <svg className="body" viewBox="0 0 200 414" aria-hidden="true">
      {placesOf(view).map((p) => {
        const k = key(p); const [, y, w, h] = BOX[p.part]
        return <rect key={k} data-place={k} className={chosen.includes(k) ? 'on' : undefined} x={left(p)} y={y} width={w} height={h} rx={p.part === 'head' ? 24 : 10} onClick={() => onPick?.(k)}><title>{name(k)}</title></rect>
      })}
    </svg>
  )
}
/** Own drawing: the mouth bends down as the pain grows. */
const Face = ({ level }: { level: Level }) => (
  <svg viewBox="0 0 40 40" width="44" height="44" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
    <circle cx="20" cy="20" r="17" /><path d={level === 4 ? 'M11 13l6 4M29 13l-6 4' : 'M14 15v2M26 15v2'} /><path d={`M12 28Q20 ${[0, 28, 24, 20, 15][level]} 28 28`} />
  </svg>
)

/** On the patient's page. `by` missing = read only (doctor). */
export function PainCard({ memberId, fin, by: login, byName, list, onChange }: { memberId: string; fin: string; by?: Author; byName?: string; list: PainReport[]; onChange?: (f: (l: PainReport[]) => PainReport[]) => void }) {
  const { lang } = useI18n(); const s = painText(lang); const name = (k: string) => placeName(lang, k)
  const [view, setView] = useState<Place['view']>('front'); const [places, setPlaces] = useState<string[]>([])
  const [level, setLevel] = useState<Strength>(null)
  // a relative often holds the patient's own phone: ask, so that their words are not shown as the patient's
  const [helper, setHelper] = useState<boolean | null>(null); const by: Author | undefined = login === 'self' && helper ? 'relative' : login
  const [sure, setSure] = useState(''); const help = useRef<HTMLDivElement>(null); const whoQ = useRef<HTMLParagraphElement>(null)
  // the account owner, or a relative on the patient's phone, has no contact entry: let them say who they are
  const [ownName, setOwnName] = useState(''); const askName = by === 'relative' && !(login === 'relative' && byName)
  const [feels, setFeels] = useState<Feel[]>([]); const [signs, setSigns] = useState<Sign[]>([]); const [note, setNote] = useState('')
  const [err, setErr] = useState(''); const [saved, setSaved] = useState(false); const [alarm, setAlarm] = useState(false)
  const x = { memberId, byFin: fin, by: by ?? 'relative', byName: askName ? ownName.trim().slice(0, 40) || undefined : login === 'self' ? undefined : byName, places, level, feels, signs: by === 'self' ? [] : signs, note }
  const touched = () => { setErr(''); setSaved(false) }
  const urgent = alarm || needsHelpNow(x)
  const pick = (k: string) => { setPlaces((l) => toggle(l, k)); touched() }
  // the 103 button must be on the screen, not only in the page
  const showHelp = (block: ScrollLogicalPosition) => setTimeout(() => help.current?.scrollIntoView({ block }))
  const save = () => {
    const at = localNow(); const id = uid()
    const problem = login === 'self' && helper === null ? s.fillerFirst : addPain([], x, id, at) ? '' : s.empty
    if (problem) { setSaved(false); setErr(problem); if (problem === s.fillerFirst) setTimeout(() => { whoQ.current?.scrollIntoView({ block: 'center' }); whoQ.current?.focus() }); return }
    onChange?.((l) => addPain(l, x, id, at) ?? l)
    setAlarm((a) => a || needsHelpNow(x)) // once shown, 103 stays until the page is left
    setPlaces([]); setLevel(null); setFeels([]); setSigns([]); setNote(''); setErr(''); setHelper(null); setOwnName(''); setSaved(true)
    if (urgent) showHelp('center')
  }
  const items = painOf(list, memberId)
  return (
    <section className="card paincard">
      {by && <>
        <h3>{s.title}</h3>
        <p>{s.lead}</p>
        {login === 'self' && <div className="row" role="group" aria-labelledby="pain-who">
          <p id="pain-who" ref={whoQ} tabIndex={-1}><b>{s.filler}</b></p>
          {([false, true] as const).map((h) => <button key={String(h)} aria-pressed={helper === h} className={helper === h ? 'primary' : ''} onClick={() => { setHelper(h); touched() }}>{h ? s.relative : s.patient}</button>)}
        </div>}
        {askName && <label>{s.yourName} <input maxLength={40} autoComplete="name" value={ownName} onChange={(e) => { setOwnName(e.target.value); touched() }} /></label>}
        <div className="row" role="group" aria-label={s.view}>
          {(['front', 'back'] as const).map((v) => <button key={v} aria-pressed={view === v} className={view === v ? 'primary' : ''} onClick={() => setView(v)}>{s[v]}</button>)}
        </div>
        <div className="bodywrap">
          <p className="sides" aria-hidden="true"><span>{view === 'front' ? s.right : s.left}</span><span>{view === 'front' ? s.left : s.right}</span></p>
          <Body view={view} chosen={places} onPick={pick} name={name} />
        </div>
        <details>
          <summary>{s.list}</summary>
          <div className="row">{placesOf(view).map((p) => { const k = key(p); return <button key={k} aria-pressed={places.includes(k)} className={places.includes(k) ? 'primary' : ''} onClick={() => pick(k)}>{name(k)}</button> })}</div>
        </details>
        <p role="status">{s.chosen}: <b>{places.map(name).join(', ') || s.nothing}</b></p>
        <div role="group" aria-labelledby="pain-how">
          <p id="pain-how"><b>{s.how}</b></p>
          <div className="faces">
            {([1, 2, 3, 4] as const).map((n) => <button key={n} aria-pressed={level === n} className={level === n ? 'primary' : ''} onClick={() => { setLevel(level === n ? null : n); touched() }}><Face level={n} /><span>{LEVELS[lang][n]}</span></button>)}
            <button aria-pressed={level === 'cannot'} className={level === 'cannot' ? 'primary' : ''} onClick={() => { setLevel(level === 'cannot' ? null : 'cannot'); touched() }}><span>{s.cannot}</span></button>
          </div>
        </div>
        {urgent && <div className="alertbox danger" role="alert"><p>{s.urgent}</p><a className="callbtn" href="tel:103">📞 103</a></div>}
        <fieldset><legend>{s.feel}</legend>{(Object.keys(FEELS[lang]) as Feel[]).map((f) => <label key={f} className="check"><input type="checkbox" checked={feels.includes(f)} onChange={() => { setFeels(toggle(feels, f)); touched() }} /> {FEELS[lang][f]}</label>)}</fieldset>
        {by !== 'self' && <fieldset><legend>{s.signs}</legend>{(Object.keys(SIGNS[lang]) as Sign[]).map((f) => <label key={f} className="check"><input type="checkbox" checked={signs.includes(f)} onChange={() => { setSigns(toggle(signs, f)); touched() }} /> {SIGNS[lang][f]}</label>)}</fieldset>}
        <label>{s.note} <textarea rows={2} maxLength={300} value={note} onChange={(e) => { setNote(e.target.value); touched(); if (!urgent && needsHelpNow({ ...x, note: e.target.value })) showHelp('nearest') }} /></label>
        {err && <p className="error" role="alert">{err}</p>}
        <p role="status">{saved ? s.saved : ''}</p>
        {/* the same warning beside Save: on a phone the first one is already off the screen here */}
        {urgent && <div className="alertbox danger" ref={help}><p>{s.urgent}</p><a className="callbtn" href="tel:103">📞 103</a></div>}
        <button className="primary big" onClick={save}>{s.save}</button>
      </>}
      <h3 id="pain-history" tabIndex={-1}>{s.history}</h3>
      {!items.length ? <p>{s.none}</p> : <ul className="doselog painlog">{items.map((r) => (
        <li key={r.id} className={r.wrong ? 'off' : undefined}>
          <p><b>{r.places.map(name).join(', ') || s.notSaid}</b> · {r.level === 'cannot' ? s.cannot : r.level ? LEVELS[lang][r.level] : s.strengthOpen}</p>
          <p className="msub">{r.at.replace('T', ' ')} · {AUTHORS[lang][r.by]}{(r.by === 'nurse' ? cleanName(r.byName) : r.byName) ? <>: {r.by === 'nurse' ? <NurseName name={r.byName} fin={r.byFin} own={r.byFin === fin} /> : r.byName}</> : ''}</p>
          {(r.feels.length > 0 || r.signs.length > 0) && <p>{[...r.feels.map((f) => FEELS[lang][f]), ...r.signs.map((f) => SIGNS[lang][f])].join(', ')}</p>}
          {r.note && <p>“{r.note}”</p>}
          {r.wrong ? <p className="badge warn">{s.marked}</p> : by && r.byFin === fin && (sure === r.id ? (
            <div className="row">
              {/* keep comes first and has the focus: a double tap must not strike out a true note */}
              <button autoFocus onClick={() => { setSure(''); setTimeout(() => document.getElementById('wrong-' + r.id)?.focus()) }}>{s.keep}</button>
              <button onClick={() => { onChange?.((l) => markWrong(l, r.id, fin, localNow())); setSure(''); setTimeout(() => document.getElementById('pain-history')?.focus()) }}>{s.sureWrong}</button>
            </div>
          ) : <button id={'wrong-' + r.id} aria-label={`${s.wrong}: ${r.places.map(name).join(', ') || s.notSaid}, ${r.at.replace('T', ' ')}`} onClick={() => setSure(r.id)}>{s.wrong}</button>)}
        </li>
      ))}</ul>}
      <p className="hint">{s.who}</p>
    </section>
  )
}
