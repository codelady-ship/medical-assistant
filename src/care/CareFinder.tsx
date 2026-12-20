import { useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../i18n/I18n'
import { DEMO_PHARMACIES } from '../pharmacy/pharmacy'
import type { Pro } from '../types'
import { AREAS, demoStock, places, search, type PlaceKind, type Point, type SortBy } from './places'
import type { StockList } from './stock'
import { careText, LANGUAGES } from './text'
import { TileMap } from './TileMap'

type From = { by: 'gps'; at: Point; accuracy: number } | { by: 'area'; at: Point; name: string } | { by: 'point'; at: Point }

/** Public page (no login): doctors, psychologists and pharmacies near a chosen place, by spoken language, and where a medicine is in stock. */
export function CareFinder({ pros, stock, onBack }: { pros: Pro[]; stock: StockList[]; onBack: () => void }) {
  const { lang } = useI18n(), s = careText(lang)
  const [mode, setMode] = useState<'gps' | 'mine' | null>(null)
  const [from, setFrom] = useState<From | null>(null)
  const [geo, setGeo] = useState<'' | 'busy' | 'denied'>('')
  const [kind, setKind] = useState<PlaceKind>('doctor')
  const [speaks, setSpeaks] = useState<string>(lang === 'en' ? 'en' : '')
  const [drug, setDrug] = useState('')
  const [sort, setSort] = useState<SortBy>('distance')
  const [map, setMap] = useState(false)
  const [sel, setSel] = useState<string | null>(null)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t) }, []) // a list that gets old while the page is open stops being "in stock"

  const ask = useRef(0) // a late GPS answer must not replace a place chosen meanwhile
  const locate = () => {
    const n = ++ask.current
    setMode('gps'); setGeo('busy')
    if (!navigator.geolocation) return setGeo('denied')
    navigator.geolocation.getCurrentPosition(
      (p) => { if (n !== ask.current) return; setGeo(''); setFrom({ by: 'gps', at: [p.coords.latitude, p.coords.longitude], accuracy: Math.round(p.coords.accuracy) }) },
      () => { if (n === ask.current) setGeo('denied') }, { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 })
  }
  const lists = useMemo(() => [...stock, ...demoStock(now).filter((d) => !stock.some((x) => x.pharmacyId === d.pharmacyId))], [stock, now])
  const all = useMemo(() => places(pros), [pros])
  const hits = search({ all, kind, language: speaks, drug, from: from?.at ?? null, sort, lists, now })
  const asked = hits.some((h) => h.stock) || (kind === 'pharmacy' && drug.trim().length >= 2)
  const money = (n: number) => `${n.toFixed(2)} AZN`
  const named = (l: string) => LANGUAGES[l]?.[lang] ?? l
  const pick = (id: string) => { setSel(id); document.getElementById('care-' + id)?.scrollIntoView({ block: 'nearest' }) }

  return (
    <section className="care" lang={lang}>
      <button className="big" onClick={onBack}>← {s.back}</button>
      <h2>{s.title}</h2>
      <p className="error" role="note">{s.urgent} <a href="tel:103">103</a></p>
      <p className="badge warn care-demo">{s.demo}</p>

      <div className="card">
        <fieldset className="care-set"><legend>{s.where}</legend>
          <div className="row">
            <button className={mode === 'gps' ? 'primary big' : 'big'} aria-pressed={mode === 'gps'} onClick={locate}>📍 {s.gps}</button>
            <button className={mode === 'mine' ? 'primary big' : 'big'} aria-pressed={mode === 'mine'} onClick={() => { ask.current++; setMode('mine'); setGeo('') }}>🏠 {s.mine}</button>
          </div>
          <p className="hint">{s.gps}: {s.gpsHint}. {s.mine}: {s.mineHint}.</p>
        </fieldset>
        {mode === 'mine' && <>
          <label htmlFor="care-area">{s.area}</label>
          <select id="care-area" value={from?.by === 'area' ? from.name : ''} onChange={(e) => { const a = AREAS.find((x) => x.name === e.target.value); if (a) setFrom({ by: 'area', at: a.at, name: a.name }) }}>
            <option value="" disabled>{s.choose}</option>
            {AREAS.map((a) => <option key={a.id}>{a.name}</option>)}
          </select>
        </>}
        <div role="status">
          {geo === 'busy' && <p>{s.locating}</p>}
          {geo === 'denied' && <p className="error">{s.denied}</p>}
          {from && geo !== 'busy' && <p>{s.from} <b>{from.by === 'gps' ? s.here : from.by === 'area' ? from.name : s.point}</b>{from.by === 'gps' && ` (${s.accuracy} ${from.accuracy} m)`}</p>}
        </div>
        {from?.by === 'gps' && <button onClick={locate}>{s.update}</button>}
      </div>

      <div className="card">
        <fieldset className="care-set"><legend>{s.what}</legend>
          <div className="row">{(['doctor', 'psychologist', 'pharmacy'] as const).map((k) => <button key={k} className={kind === k ? 'primary big' : 'big'} aria-pressed={kind === k} onClick={() => { setKind(k); setSel(null) }}>{s[k]}</button>)}</div>
        </fieldset>
        <label htmlFor="care-lang">{s.language}</label>
        <select id="care-lang" value={speaks} onChange={(e) => setSpeaks(e.target.value)}><option value="">{s.any}</option>{Object.keys(LANGUAGES).map((l) => <option key={l} value={l}>{named(l)}</option>)}</select>
        {kind === 'pharmacy' && <>
          <label htmlFor="care-drug">{s.drug}</label>
          <input id="care-drug" value={drug} maxLength={120} autoComplete="off" placeholder={s.drugHint} onChange={(e) => setDrug(e.target.value)} />
          <label htmlFor="care-sort">{s.sort}</label>
          <select id="care-sort" value={sort} onChange={(e) => setSort(e.target.value as SortBy)}><option value="distance">{s.distance}</option><option value="price">{s.price}</option></select>
        </>}
      </div>

      {map ? <><TileMap center={from?.at ?? AREAS[0].at} me={from?.at ?? null} selected={sel} onSelect={pick} text={s}
        onPick={mode === 'mine' ? (at) => setFrom({ by: 'point', at }) : undefined}
        markers={hits.map((h, i) => ({ id: h.id, at: h.at, text: h.price !== null ? money(h.price) : String(i + 1), tone: h.stock?.status === 'in' ? 'ok' : h.stock?.status === 'out' ? 'bad' : 'plain', label: `${i + 1}. ${h.name}${h.stock ? ', ' + s[h.stock.status] + (h.stock.status === 'in' ? ': ' + h.stock.items.filter((x) => x.qty).map((x) => x.name).join(', ') : '') : ''}${h.price !== null ? ', ' + money(h.price) : ''}` }))} /><p className="hint">{s.mapNote}</p></>
        : <div className="card"><button className="big" onClick={() => setMap(true)}>🗺 {s.showMap}</button><p className="hint">{s.mapNote}</p></div>}

      <h3>{s.results} ({hits.length})</h3>
      {asked && <p className="hint">{s.askFirst}</p>}
      {!hits.length && <p role="status">{s.none}</p>}
      <ol className="care-list" aria-label={s.results}>
        {hits.map((h) => {
          const phone = DEMO_PHARMACIES.find((p) => p.id === h.id)?.phone
          return (
            <li key={h.id} id={'care-' + h.id} className={h.id === sel ? 'card on' : 'card'}>
              <p><b>{h.name}</b>{h.km !== null && <span className="badge" title={s.straight}>{h.km < 10 ? h.km.toFixed(1) : Math.round(h.km)} {s.away}</span>}</p>
              <p className="msub">{h.detail} · {h.where}</p>
              <p className="msub">{s.speaks}: {h.languages.map(named).join(', ')}</p>
              {h.stock && <div className="care-stock">
                <span className={'badge ' + (h.stock.status === 'in' ? 'ok' : h.stock.status === 'out' ? 'danger' : 'warn')}>{s[h.stock.status]}</span>
                {h.stock.status !== 'unknown' && <ul>{h.stock.items.map((i) => <li key={i.name}>{i.name}: {i.qty === 0 ? s.out : <><b>{i.price === null ? s.noPrice : money(i.price)}</b>{`, ${i.qty === null ? s.noQty : `${i.qty} ${s.left}`}`}</>}</li>)}</ul>}
                {h.stock.confirmedAt && h.stock.items.length > 0 && <p className="msub">{s.noted}: {new Date(h.stock.confirmedAt).toLocaleString(lang === 'en' ? 'en-GB' : 'az')}</p>}
              </div>}
              {phone && <p className="msub">☎ {phone} (demo)</p>}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
