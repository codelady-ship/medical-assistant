import { useMemo, useState } from 'react'
import { WorkStats } from './nurse/WorkStats'
import { proStats, yearsWorked } from './nurse/stats'
import { nurseText } from './nurse/text'
import type { Appointment, Pro, Review, Work } from './types'
import { uid } from './store'
import { num } from './num'
import { useStartOnChange } from './focusHeading'
import { useI18n } from './i18n/I18n'
import { typed } from './i18n/inner'
import { fold } from './urgent'
import type { Lang } from './i18n/strings'

const DAYS = { az: ['', 'B.e', 'Ç.a', 'Ç', 'C.a', 'C', 'Ş', 'B'], en: ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] }
const pad = (n: number) => String(n).padStart(2, '0')
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const dow = (d: Date) => (d.getDay() === 0 ? 7 : d.getDay())
const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
const toTime = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`
const initials = (n: string) => n.replace(/^Dr\.\s*/, '').split(/\s+/).slice(0, 2).map((x) => x[0] ?? '').join('')

/** Boş vaxtlar: iş saatlarından, keçmiş və tutulmuş vaxtlar çıxılır */
export function freeSlots(p: Pro, date: Date, apps: Appointment[]): string[] {
  const wd = p.hours.find((h) => h.day === dow(date))
  if (!wd) return []
  // whole intervals, because the specialist may have changed the visit length since the booking
  const taken = apps.filter((a) => a.proId === p.id && a.date === ymd(date) && a.status === 'ödənilib').map((a) => [toMin(a.time), toMin(a.time) + (a.slotMin ?? p.slotMin)])
  const nowMin = ymd(date) === ymd(new Date()) ? new Date().getHours() * 60 + new Date().getMinutes() + 30 : -1
  const out: string[] = []
  for (let m = toMin(wd.from); m + p.slotMin <= toMin(wd.to); m += p.slotMin) if (m > nowMin && !taken.some(([from, to]) => m < to && from < m + p.slotMin)) out.push(toTime(m))
  return out
}

function nextFree(p: Pro, apps: Appointment[]): { date: string; time: string } | null {
  for (let i = 0; i < 21; i++) {
    const d = new Date(); d.setDate(d.getDate() + i)
    const s = freeSlots(p, d, apps)
    if (s.length) return { date: ymd(d), time: s[0] }
  }
  return null
}

/** Reytinq YALNIZ pasiyent rəylərindən: AI, pul və ya peşəkarın özü təsir edə bilməz */
export function rating(p: Pro, reviews: Review[]) {
  const rs = reviews.filter((r) => r.proId === p.id && r.patientFin !== p.fin).sort((a, b) => b.date.localeCompare(a.date))
  return { avg: rs.length ? rs.reduce((s, r) => s + r.stars, 0) / rs.length : 0, count: rs.length, list: rs }
}

/** Search in the original text, and in the English one by the start of a word: "ENT" must not find "Centre". */
export function matches(p: Pro, lang: Lang, q: string) {
  const s = fold(q.trim())
  return !s || fold(`${p.name} ${p.specialty} ${p.hospital}`).includes(s) || fold(` ${typed(lang, p.specialty)} ${typed(lang, p.hospital)}`).includes(' ' + s)
}

/** Torpilsiz sıra: pullu üstünlük yoxdur. Ən yaxın boş vaxt; bərabərdirsə — hər gün dəyişən təsadüfi sıra. */
function fairOrder(list: Pro[], apps: Appointment[]) {
  const seed = ymd(new Date())
  const hash = (s: string) => [...(s + seed)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
  return list.map((p) => ({ p, nf: nextFree(p, apps) }))
    .sort((a, b) => (a.nf ? `${a.nf.date} ${a.nf.time}` : '9').localeCompare(b.nf ? `${b.nf.date} ${b.nf.time}` : '9') || hash(a.p.id) - hash(b.p.id))
}

/* ---------- Şəkil: AI izi yoxlaması + kiçiltmə ---------- */

// AI generatorlarının fayla yazdığı izlər (C2PA / IPTC "trainedAlgorithmicMedia", generator adları).
// Hər AI şəklini tutmur (iz silinə bilər) — ona görə peşəkar həm də "real işimdir" təsdiqi verir.
const AI_MARKS = ['trainedAlgorithmicMedia', 'compositeWithTrainedAlgorithmicMedia', 'algorithmicMedia', 'Midjourney', 'DALL-E', 'DALL·E',
  'Stable Diffusion', 'stable-diffusion', 'NovelAI', 'Adobe Firefly', 'Made with Google AI', 'Imagen', 'ChatGPT', 'OpenAI', 'Gemini', 'Leonardo.Ai', 'Steps: ']
export async function aiTrace(f: File): Promise<string | null> {
  const buf = new Uint8Array(await f.arrayBuffer())
  let txt = ''
  for (let i = 0; i < buf.length; i++) { const c = buf[i]; txt += c >= 32 && c < 127 ? String.fromCharCode(c) : ' ' }
  return AI_MARKS.find((m) => txt.includes(m)) ?? null
}
export function shrink(f: File, max = 720): Promise<string> {
  return new Promise((res, rej) => {
    const img = new Image()
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height))
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(img.src); res(c.toDataURL('image/jpeg', 0.8))
    }
    img.onerror = rej
    img.src = URL.createObjectURL(f)
  })
}

function Avatar({ p, size = 56 }: { p: Pro; size?: number }) {
  return p.avatar
    ? <img className="avatar" src={p.avatar} alt="" width={size} height={size} />
    : <span className="avatar" style={{ width: size, height: size, fontSize: size / 2.6 }} aria-hidden>{initials(p.name) || '?'}</span>
}
function Stars({ v, count }: { v: number; count: number }) {
  const { tx } = useI18n()
  return count ? <span className="stars" aria-label={tx('Reytinq {v}, {n} rəy', { v: v.toFixed(1), n: count })}>★ {v.toFixed(1)} <span className="msub">({tx('{n} rəy', { n: count })})</span></span>
    : <span className="msub">{tx('Hələ rəy yoxdur')}</span>
}

/* ---------- Lent (Instagram kimi) ---------- */

export function ProDirectory({ pros, apps, reviews, fin, initialKind, onBook, onBack }: {
  pros: Pro[]; apps: Appointment[]; reviews: Review[]; fin: string; initialKind?: Pro['kind']
  onBook: (a: Appointment) => void; onBack: () => void
}) {
  const { lang, tx } = useI18n()
  const [kind, setKind] = useState<Pro['kind'] | 'hamısı'>(initialKind ?? 'hamısı')
  const [mode, setMode] = useState<'hamısı' | 'onlayn' | 'oflayn'>('hamısı')
  const [sector, setSector] = useState<'hamısı' | Pro['sector']>('hamısı')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  useStartOnChange(open)
  const list = useMemo(() => fairOrder(pros.filter((p) =>
    (kind === 'hamısı' || p.kind === kind) && (sector === 'hamısı' || p.sector === sector) && (mode === 'hamısı' || p.modes.includes(mode)) &&
    matches(p, lang, q)), apps), [pros, apps, kind, mode, sector, q, lang])
  const pro = pros.find((p) => p.id === open)
  if (pro) return <ProProfile p={pro} apps={apps} reviews={reviews} fin={fin} onBook={onBook} onBack={() => setOpen(null)} />

  return (
    <section className="feed">
      <button className="big" onClick={onBack}>{tx('← Geri')}</button>
      <h2>{tx('Həkim və psixoloqlar')}</h2>

      <div className="stories" role="group" aria-label={tx('Mütəxəssislər')}>
        {list.map(({ p }) => (
          <button key={p.id} className="story" onClick={() => setOpen(p.id)}>
            <span className="ring"><Avatar p={p} size={64} /></span>
            <span className="sname">{p.name.replace(/\s*\(demo\)/, '').replace(/^Dr\.\s*/, '').split(' ')[0]}</span>
          </button>
        ))}
      </div>

      <input aria-label={tx('Axtar')} placeholder={tx('🔍 Axtar: ixtisas, ad, xəstəxana (məs. LOR, cərrah, ailə psixoloqu)')} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="chips" role="group" aria-label={tx('Süzgəc')}>
        {(['hamısı', 'həkim', 'psixoloq'] as const).map((k) => <button key={k} aria-pressed={kind === k} className={'chipbtn' + (kind === k ? ' on' : '')} onClick={() => setKind(k)}>{tx(k)}</button>)}
        {(['dövlət', 'özəl'] as const).map((x) => <button key={x} aria-pressed={sector === x} className={'chipbtn' + (sector === x ? ' on' : '')} onClick={() => setSector(sector === x ? 'hamısı' : x)}>{tx(x)}</button>)}
        {(['onlayn', 'oflayn'] as const).map((m) => <button key={m} aria-pressed={mode === m} className={'chipbtn' + (mode === m ? ' on' : '')} onClick={() => setMode(mode === m ? 'hamısı' : m)}>{tx(m)}</button>)}
      </div>
      <p className="fair">{tx('⚖️ Pulla yuxarı çıxmaq yoxdur. Reytinq yalnız görüşə gəlmiş pasiyentlərin rəyindəndir. AI ilə yaradılmış iş qəbul edilmir.')}</p>

      {list.map(({ p, nf }) => {
        const r = rating(p, reviews)
        const w = p.works.find((x) => x.image)
        return (
          <article key={p.id} className="post">
            <button className="posthead" onClick={() => setOpen(p.id)}>
              <Avatar p={p} size={44} />
              <span><b>{p.name}</b> {p.verified && <span className="tick" title={tx('Lisenziya yoxlanılıb')}>✔</span>}<br /><span className="msub">{typed(lang, p.specialty)} · {typed(lang, p.hospital)} ({tx(p.sector)})</span></span>
            </button>
            {w && <img className="postimg" src={w.image} alt={typed(lang, w.title)} />}
            <div className="postbody">
              <Stars v={r.avg} count={r.count} /> · {p.price} ₼ · {p.modes.map((m) => tx(m)).join(' / ')}
              <p className="msub">{nf ? tx('Ən yaxın boş vaxt: {at}', { at: `${nf.date} ${nf.time}` }) : tx('Yaxın 3 həftədə boş vaxt yoxdur')}</p>
              <button className="primary" onClick={() => setOpen(p.id)}>{tx('Profilə bax və görüş təyin et')}</button>
            </div>
          </article>
        )
      })}
      {!list.length && <p>{tx('Uyğun mütəxəssis tapılmadı.')}</p>}
    </section>
  )
}

/* ---------- Profil (Instagram profili kimi) ---------- */

function ProProfile({ p, apps, reviews, fin, onBook, onBack }: { p: Pro; apps: Appointment[]; reviews: Review[]; fin: string; onBook: (a: Appointment) => void; onBack: () => void }) {
  const { lang, tx } = useI18n()
  const [tab, setTab] = useState<'işlər' | 'rəylər' | 'məlumat' | 'görüş'>('işlər')
  const [view, setView] = useState<Work | null>(null)
  const r = rating(p, reviews)
  // Same rule as WorkStats: under 5 is not shown, also when it could be found by subtracting the yearly numbers from the total
  const stats = proStats(p.id, apps, ymd(new Date()))
  const done = stats.reduce((sum, y) => sum + y.visits, 0)
  const visits = done < 5 ? nurseText(lang).fewer : stats.some((y) => y.visits < 5) ? '5+' : done

  return (
    <section className="profile-ig">
      <button className="big" onClick={onBack}>{tx('← Lent')}</button>
      {p.demo && <p><span className="badge warn">{tx('Demo profil — uydurma şəxs')}</span></p>}
      <div className="ighead">
        <span className="ring"><Avatar p={p} size={96} /></span>
        <div className="igstats">
          <div><b>{p.works.length}</b><span>{tx('iş')}</span></div>
          <div><b>{r.count ? r.avg.toFixed(1) : '—'}</b><span>{tx('reytinq')}</span></div>
          <div><b>{r.count}</b><span>{tx('rəy')}</span></div>
          <div><b>{visits}</b><span>{lang === 'en' ? 'visits' : 'görüş'}</span></div>
        </div>
      </div>
      <h2>{p.name} {p.verified && <span className="tick">✔</span>}</h2>
      <p><b>{typed(lang, p.specialty)}</b> · {tx(p.kind)}</p>
      <p>🏥 {typed(lang, p.hospital)} <span className="cat">{tx(p.sector)}</span> — {typed(lang, p.address)}</p>
      <p>{typed(lang, p.bio)}</p>
      <p>{p.verified ? <span className="badge ok">✓ {tx('Lisenziya yoxlanılıb')}: {p.license}</span> : <span className="badge warn">{tx('Lisenziya hələ yoxlanılmayıb')}: {p.license}</span>}</p>
      <button className="primary big" onClick={() => setTab('görüş')}>📅 {tx('Görüş təyin et')} · {p.price} ₼</button>

      <div className="tabs" role="tablist">
        {(['işlər', 'rəylər', 'məlumat', 'görüş'] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{tx(t)}</button>)}
      </div>

      {tab === 'işlər' && (
        p.works.length ? (
          <div className="iggrid">
            {p.works.map((w, i) => (
              <button key={i} className="igcell" onClick={() => setView(w)} aria-label={w.image ? typed(lang, w.title) : undefined}>
                {w.image ? <img src={w.image} alt="" /> : <span className="igtext">{w.year}<br />{typed(lang, w.title)}</span>}
              </button>
            ))}
          </div>
        ) : <p className="msub">{tx('Hələ iş paylaşılmayıb.')}</p>
      )}
      {view && (
        // a real modal dialog: the focus stays inside, Escape closes it, and the focus goes back to the picture
        <dialog className="lightbox" aria-label={typed(lang, view.title)} ref={(el) => { if (el && !el.open) el.showModal() }} onClose={() => setView(null)}
          onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
          <div className="card">
            {view.image && <img src={view.image} alt={typed(lang, view.title)} />}
            <h3>{typed(lang, view.title)} <span className="msub">({view.year})</span></h3>
            {view.caption && <p>{view.caption}</p>}
            {view.declaredReal && <p className="msub">✓ {tx('Mütəxəssis təsdiqləyib: real işdir, AI ilə yaradılmayıb, pasiyent razılığı var.')}</p>}
            {view.link && <a className="extlink" href={view.link} target="_blank" rel="noreferrer">{tx('Mənbəyə keç')}</a>}
            <button onClick={(e) => e.currentTarget.closest('dialog')?.close()}>{tx('Bağla')}</button>
          </div>
        </dialog>
      )}

      {tab === 'rəylər' && (
        <div>
          <p className="hint">{tx('Rəyi yalnız bu mütəxəssisdə görüşü olmuş pasiyent yaza bilər (hər görüşə bir rəy). Reytinq yalnız bu rəylərin ortalamasıdır.')}</p>
          {r.list.length ? r.list.map((x) => (
            <div key={x.id} className="review">
              <span className="stars">{'★'.repeat(x.stars)}{'☆'.repeat(5 - x.stars)}</span> <span className="msub">{x.date} · ✓ {tx('təsdiqlənmiş görüş')}{x.demo ? ' · demo' : ''}</span>
              {x.text && <p>{typed(lang, x.text)}</p>}
            </div>
          )) : <p className="msub">{tx('Hələ rəy yoxdur.')}</p>}
        </div>
      )}

      {tab === 'məlumat' && (
        <div className="card">
          <p>🌐 {tx('Dillər')}: {p.languages.join(', ')} · {tx('Forma')}: {p.modes.map((m) => tx(m)).join(' / ')} · {tx('{n} dəq', { n: p.slotMin })}</p>
          <p className="msub">{tx('Təhsil')}: {typed(lang, p.education)}</p>
          <WorkStats open since={p.since} stats={stats} />
          <h3>{tx('İş saatları')}</h3>
          <div className="tablewrap" tabIndex={0} role="region" aria-label={tx('İş saatları')}><table><tbody>{p.hours.map((h) => <tr key={h.day}><td>{DAYS[lang][h.day]}</td><td>{h.from} – {h.to}</td></tr>)}</tbody></table></div>
        </div>
      )}

      {tab === 'görüş' && <Booking p={p} apps={apps} fin={fin} onBook={onBook} />}
    </section>
  )
}

function Booking({ p, apps, fin, onBook }: { p: Pro; apps: Appointment[]; fin: string; onBook: (a: Appointment) => void }) {
  const { lang, tx } = useI18n()
  const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d })
  const [day, setDay] = useState(() => Math.max(0, days.findIndex((d) => freeSlots(p, d, apps).length)))
  const [time, setTime] = useState('')
  const [mode, setMode] = useState(p.modes[0])
  const [reason, setReason] = useState('')
  const [agree, setAgree] = useState(false)
  const [done, setDone] = useState<Appointment | null>(null)
  const slots = freeSlots(p, days[day], apps)
  if (p.fin === fin) return <p className="msub">{tx('Öz profilinizə görüş təyin edə bilməzsiniz.')}</p>
  return (
    <div className="card">
      {done ? (
        <div className="alertbox ok">
          <h3>✓ {tx('Görüş təsdiqləndi')}</h3>
          <p>{tx('{date} saat {time}', { date: done.date, time: done.time })} · {tx(done.mode)} · {done.price} ₼ ({tx('demo ödəniş')})</p>
          <p>{done.mode === 'onlayn' ? tx('Video görüş linki görüşdən əvvəl göndəriləcək (növbəti mərhələ).') : `${tx('Ünvan')}: ${typed(lang, p.hospital)}, ${typed(lang, p.address)}`}</p>
        </div>
      ) : (
        <>
          <div className="days" role="group" aria-label={tx('Gün')}>
            {days.map((d, i) => {
              const n = freeSlots(p, d, apps).length
              return <button key={i} disabled={!n} className={i === day ? 'primary' : ''} onClick={() => { setDay(i); setTime('') }}>
                {DAYS[lang][dow(d)]}<br />{d.getDate()}.{pad(d.getMonth() + 1)}<br /><small>{n ? tx('{n} boş', { n }) : '—'}</small></button>
            })}
          </div>
          <div className="opts">
            {slots.map((t) => <button key={t} className={t === time ? 'primary' : ''} onClick={() => setTime(t)}>{t}</button>)}
            {!slots.length && <p className="msub">{tx('Bu gün boş vaxt yoxdur.')}</p>}
          </div>
          {p.modes.length > 1 && <div className="chips">{p.modes.map((m) => <button key={m} className={'chipbtn' + (m === mode ? ' on' : '')} onClick={() => setMode(m)}>{tx(m)}</button>)}</div>}
          <label htmlFor="rs">{tx('Müraciət səbəbi (qısa)')}</label>
          <input id="rs" value={reason} onChange={(e) => setReason(e.target.value)} />
          <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            {tx('{price} ₼ ödənişi təsdiqləyirəm (demo — real ödəniş hələ qoşulmayıb)', { price: p.price })}</label>
          <button className="primary big" disabled={!time || !agree} onClick={() => {
            const a: Appointment = { id: uid(), proId: p.id, patientFin: fin, date: ymd(days[day]), time, slotMin: p.slotMin, mode, price: p.price, status: 'ödənilib', reason: reason.trim(), createdAt: new Date().toISOString() }
            onBook(a); setDone(a)
          }}>{tx('Ödə və təsdiqlə')}</button>
        </>
      )}
    </div>
  )
}

/* ---------- Pasiyent: görüşlərim + rəy ---------- */

export function MyAppointments({ apps, pros, reviews, fin, onCancel, onReview }: {
  apps: Appointment[]; pros: Pro[]; reviews: Review[]; fin: string; onCancel: (id: string) => void; onReview: (r: Review) => void
}) {
  const { lang, tx } = useI18n()
  const t = ymd(new Date())
  const mine = apps.filter((a) => a.patientFin === fin && a.status === 'ödənilib').sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
  const upcoming = mine.filter((a) => a.date >= t)
  const past = mine.filter((a) => a.date < t && !reviews.some((r) => r.appointmentId === a.id))
  const [draft, setDraft] = useState<{ id: string; stars: number; text: string } | null>(null)
  if (!upcoming.length && !past.length) return null
  return (
    <div className="card">
      {upcoming.length > 0 && <><h3>{tx('Mənim görüşlərim')}</h3>
        <ul className="history">{upcoming.map((a) => {
          const p = pros.find((x) => x.id === a.proId)
          return <li key={a.id}><span className="tdate">{a.date} {a.time}</span> {p?.name} — {typed(lang, p?.specialty ?? '')} · {tx(a.mode)} <button onClick={() => onCancel(a.id)}>{tx('Ləğv et')}</button></li>
        })}</ul></>}
      {past.length > 0 && <><h3>{tx('Görüşünüz necə keçdi? Rəy yazın')}</h3>
        {past.map((a) => {
          const p = pros.find((x) => x.id === a.proId)
          const d = draft?.id === a.id ? draft : null
          return (
            <div key={a.id} className="review">
              <p>{a.date} · {p?.name}</p>
              <div className="row" role="group" aria-label={tx('Ulduz')}>
                {[1, 2, 3, 4, 5].map((n) => <button key={n} className={'starbtn' + ((d?.stars ?? 0) >= n ? ' on' : '')} aria-label={tx('{n} ulduz', { n })} onClick={() => setDraft({ id: a.id, stars: n, text: d?.text ?? '' })}>★</button>)}
              </div>
              <textarea rows={2} aria-label={tx('Rəy')} value={d?.text ?? ''} onChange={(e) => setDraft({ id: a.id, stars: d?.stars ?? 0, text: e.target.value })} />
              <button className="primary" disabled={!d?.stars} onClick={() => {
                onReview({ id: uid(), proId: a.proId, appointmentId: a.id, patientFin: fin, stars: d!.stars as Review['stars'], text: d!.text.trim(), date: t }); setDraft(null)
              }}>{tx('Rəyi göndər')}</button>
            </div>
          )
        })}</>}
    </div>
  )
}

/* ---------- Peşəkar paneli: profil, iş paylaşmaq, görüşlər ---------- */

export function ProDesk({ fin, kind, pros, apps, reviews, onSave }: { fin: string; kind: Pro['kind']; pros: Pro[]; apps: Appointment[]; reviews: Review[]; onSave: (p: Pro) => void }) {
  const { lang, tx } = useI18n()
  const existing = pros.find((p) => p.fin === fin)
  const [edit, setEdit] = useState(!existing)
  const [f, setF] = useState<Pro>(existing ?? {
    id: uid(), fin, kind, name: '', specialty: '', license: '', verified: false, hospital: '', sector: 'özəl', address: '',
    hours: [1, 2, 3, 4, 5].map((day) => ({ day, from: '09:00', to: '17:00' })), modes: ['oflayn'], price: 30, slotMin: 30,
    bio: '', education: '', works: [], languages: ['az'],
  })
  const [nums, setNums] = useState({ price: String(f.price), slotMin: String(f.slotMin), since: String(f.since ?? '') }) // text while typing
  const blank = { title: '', year: String(new Date().getFullYear()), caption: '', link: '', image: undefined as string | undefined, real: false }
  const [post, setPost] = useState(blank)
  const [err, setErr] = useState('')
  const [profErr, setProfErr] = useState('')
  const upcoming = existing ? apps.filter((a) => a.proId === existing.id && a.status === 'ödənilib' && a.date >= ymd(new Date())).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)) : []
  const set = <K extends keyof Pro>(k: K, v: Pro[K]) => setF({ ...f, [k]: v })
  const r = existing ? rating(existing, reviews) : null

  const pickImage = async (file: File | undefined, target: 'avatar' | 'post') => {
    if (!file) return
    const fail = target === 'avatar' ? setProfErr : setErr
    fail('')
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return fail(tx('Yalnız JPG, PNG və ya WEBP şəkil'))
    try {
      const mark = await aiTrace(file)
      if (mark) return fail(tx('Bu şəkildə AI generatorunun izi tapıldı (“{mark}”). AI ilə yaradılmış şəkil qəbul edilmir — yalnız real iş.', { mark }))
      const url = await shrink(file, target === 'avatar' ? 240 : 720)
      if (target === 'avatar') set('avatar', url); else setPost({ ...post, image: url })
    } catch { fail(tx('Şəkil oxunmadı. Fayl zədəli ola bilər — başqa şəkil seçin.')) }
  }

  const saveProfile = () => {
    const price = num(nums.price), slotMin = num(nums.slotMin), since = nums.since.trim() ? num(nums.since) : undefined
    const problem = !(price >= 0) ? 'Qiyməti rəqəmlə yazın (məs. 30 və ya 9.99)'
      : !Number.isInteger(slotMin) || slotMin < 10 ? 'Görüş müddəti ən azı 10 dəqiqə və tam ədəd olmalıdır'
      : since !== undefined && (!Number.isInteger(since) || yearsWorked(since, new Date().getFullYear()) === null) ? 'İşə başladığınız ili düzgün yazın (1950-ci ildən bu ilə qədər)'
      : f.hours.some((h) => !h.from || h.to <= h.from) ? 'İş saatlarının bitməsi başlamasından sonra olmalıdır' : ''
    setProfErr(problem && tx(problem))
    if (problem) return
    const next = { ...f, price, slotMin, since, verified: existing?.verified ?? false }
    setF(next); onSave(next); setEdit(false)
  }

  const addPost = () => {
    const w: Work = { title: post.title.trim(), year: Number(post.year), caption: post.caption.trim() || undefined, image: post.image,
      link: /^https?:\/\//.test(post.link) ? post.link : undefined, declaredReal: true, postedAt: new Date().toISOString() }
    setF({ ...f, works: [w, ...f.works] }); if (existing) onSave({ ...existing, works: [w, ...existing.works] }) // only the post: open profile changes are not checked yet
    setPost(blank)
  }

  return (
    <div className="card">
      <h3>{tx('Mənim profilim')}</h3>
      {existing && !edit && (
        <>
          <div className="posthead"><Avatar p={existing} size={56} /><span><b>{existing.name}</b><br /><span className="msub">{typed(lang, existing.specialty)} · {typed(lang, existing.hospital)} ({tx(existing.sector)})</span><br />
            {r && <Stars v={r.avg} count={r.count} />}</span></div>
          <button onClick={() => setEdit(true)}>{tx('Profili redaktə et')}</button>
          <WorkStats since={existing.since} stats={proStats(existing.id, apps, ymd(new Date()))} />
          {/* a suspended specialist no longer sees who booked and why */}
          {!existing.suspended && <h4>{tx('Qarşıdakı görüşlər')} ({upcoming.length})</h4>}
          {existing.suspended ? null : upcoming.length ? <ul className="history">{upcoming.map((a) => <li key={a.id}><span className="tdate">{a.date} {a.time}</span> {tx('FİN')} {a.patientFin} · {tx(a.mode)} · {a.reason || '—'}</li>)}</ul> : <p className="msub">{tx('Yoxdur.')}</p>}
        </>
      )}
      {edit && (
        <>
          <div className="row">
            <Avatar p={f} size={72} />
            <label className="filebtn">{tx('Profil şəkli')}<input type="file" accept="image/jpeg,image/png,image/webp" className="filein" onChange={(e) => pickImage(e.target.files?.[0], 'avatar')} /></label>
          </div>
          <div className="grid">
            <div><label htmlFor="pn">{tx('Ad, soyad')}</label><input id="pn" value={f.name} onChange={(e) => set('name', e.target.value)} /></div>
            <div><label htmlFor="ps">{tx('İxtisas')}</label><input id="ps" value={f.specialty} onChange={(e) => set('specialty', e.target.value)} placeholder={tx('məs. LOR, cərrah, ailə psixoloqu')} /></div>
            <div><label htmlFor="pl">{tx('Lisenziya / diplom №')}</label><input id="pl" value={f.license} onChange={(e) => set('license', e.target.value)} /></div>
            <div><label htmlFor="ph">{tx('Xəstəxana / mərkəz')}</label><input id="ph" value={f.hospital} onChange={(e) => set('hospital', e.target.value)} /></div>
            <div><label htmlFor="pse">{tx('Sektor')}</label><select id="pse" value={f.sector} onChange={(e) => set('sector', e.target.value as Pro['sector'])}><option value="özəl">{tx('özəl')}</option><option value="dövlət">{tx('dövlət')}</option></select></div>
            <div><label htmlFor="pa">{tx('Ünvan')}</label><input id="pa" value={f.address} onChange={(e) => set('address', e.target.value)} /></div>
            <div><label htmlFor="pp">{tx('Qiymət (₼)')}</label><input id="pp" inputMode="numeric" value={nums.price} onChange={(e) => setNums({ ...nums, price: e.target.value })} /></div>
            <div><label htmlFor="pm">{tx('Görüş müddəti (dəq)')}</label><input id="pm" inputMode="numeric" value={nums.slotMin} onChange={(e) => setNums({ ...nums, slotMin: e.target.value })} /></div>
            <div><label htmlFor="py">{tx('İşə başladığınız il')}</label><input id="py" inputMode="numeric" maxLength={4} value={nums.since} onChange={(e) => setNums({ ...nums, since: e.target.value })} /></div>
            <div><label htmlFor="pe">{tx('Təhsil')}</label><input id="pe" value={f.education} onChange={(e) => set('education', e.target.value)} /></div>
          </div>
          <label htmlFor="pb">{tx('Haqqında')}</label>
          <textarea id="pb" rows={3} value={f.bio} onChange={(e) => set('bio', e.target.value)} />
          <label>{tx('Forma')}</label>
          <div className="row">{(['onlayn', 'oflayn'] as const).map((m) => (
            <label key={m} className="check"><input type="checkbox" checked={f.modes.includes(m)} onChange={(e) => set('modes', e.target.checked ? [...f.modes, m] : f.modes.filter((x) => x !== m))} /> {tx(m)}</label>
          ))}</div>
          <label>{tx('İş saatları')}</label>
          <div className="hoursgrid">{[1, 2, 3, 4, 5, 6, 7].map((d) => {
            const h = f.hours.find((x) => x.day === d)
            return (
              <div key={d} className="row">
                <label className="check"><input type="checkbox" checked={!!h} onChange={(e) => set('hours', e.target.checked ? [...f.hours, { day: d, from: '09:00', to: '17:00' }].sort((a, b) => a.day - b.day) : f.hours.filter((x) => x.day !== d))} /> {DAYS[lang][d]}</label>
                {h && <><input type="time" aria-label={tx('{day} başlama', { day: DAYS[lang][d] })} value={h.from} onChange={(e) => set('hours', f.hours.map((x) => (x.day === d ? { ...x, from: e.target.value } : x)))} />
                  <input type="time" aria-label={tx('{day} bitmə', { day: DAYS[lang][d] })} value={h.to} onChange={(e) => set('hours', f.hours.map((x) => (x.day === d ? { ...x, to: e.target.value } : x)))} /></>}
              </div>
            )
          })}</div>
          <p className="hint">{tx('Lisenziya administrator tərəfindən yoxlanılana qədər profildə "yoxlanılmayıb" görünəcək. Reytinqi siz dəyişə bilməzsiniz — yalnız pasiyent rəyləri.')}</p>
          <button className="primary big" disabled={!f.name.trim() || !f.specialty.trim() || !f.license.trim() || !f.hours.length || !f.modes.length}
            onClick={saveProfile}>{tx('Yadda saxla')}</button>
          {profErr && <p className="error" role="alert">{profErr}</p>}
        </>
      )}

      {existing && (
        <>
          <h3>{tx('İş paylaş (post)')}</h3>
          <p className="hint">{tx('Məs. cərrahiyyədən əvvəl/sonra, nəşr, sertifikat. Şəkildə pasiyentin üzü və şəxsi məlumatı olmamalıdır.')}</p>
          {post.image && <img className="postimg" src={post.image} alt={tx('Önbaxış')} />}
          <label className="filebtn">🖼 {tx('Şəkil seç')}<input type="file" accept="image/jpeg,image/png,image/webp" className="filein" onChange={(e) => pickImage(e.target.files?.[0], 'post')} /></label>
          {err && <p className="error" role="alert">{err}</p>}
          <div className="grid">
            <input aria-label={tx('Başlıq')} placeholder={tx('Başlıq')} value={post.title} onChange={(e) => setPost({ ...post, title: e.target.value })} />
            <input aria-label={tx('İl')} placeholder={tx('İl')} inputMode="numeric" value={post.year} onChange={(e) => setPost({ ...post, year: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
            <input aria-label="Link" placeholder={tx('Link (istəyə görə, məs. PubMed)')} value={post.link} onChange={(e) => setPost({ ...post, link: e.target.value })} />
          </div>
          <textarea rows={2} aria-label={tx('Təsvir')} placeholder={tx('Qısa təsvir')} value={post.caption} onChange={(e) => setPost({ ...post, caption: e.target.value })} />
          <label className="check"><input type="checkbox" checked={post.real} onChange={(e) => setPost({ ...post, real: e.target.checked })} />
            {tx('Təsdiqləyirəm: bu mənim real işimdir, AI ilə yaradılmayıb və ya dəyişdirilməyib, pasiyentin yazılı razılığı var.')}</label>
          <button className="primary" disabled={!post.title.trim() || post.year.length !== 4 || !post.real} onClick={addPost}>{tx('Paylaş')}</button>
        </>
      )}
    </div>
  )
}
