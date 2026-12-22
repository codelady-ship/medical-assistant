import { useMemo, useState } from 'react'
import { WorkStats } from './nurse/WorkStats'
import { proStats } from './nurse/stats'
import type { Appointment, Pro, Review, Work } from './types'
import { uid } from './store'
import { useStartOnChange } from './focusHeading'

const DAYS = ['', 'B.e', 'Ç.a', 'Ç', 'C.a', 'C', 'Ş', 'B']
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
  const taken = new Set(apps.filter((a) => a.proId === p.id && a.date === ymd(date) && a.status === 'ödənilib').map((a) => a.time))
  const nowMin = ymd(date) === ymd(new Date()) ? new Date().getHours() * 60 + new Date().getMinutes() + 30 : -1
  const out: string[] = []
  for (let m = toMin(wd.from); m + p.slotMin <= toMin(wd.to); m += p.slotMin) if (m > nowMin && !taken.has(toTime(m))) out.push(toTime(m))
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
  return count ? <span className="stars" aria-label={`Reytinq ${v.toFixed(1)}, ${count} rəy`}>★ {v.toFixed(1)} <span className="msub">({count} rəy)</span></span>
    : <span className="msub">Hələ rəy yoxdur</span>
}

/* ---------- Lent (Instagram kimi) ---------- */

export function ProDirectory({ pros, apps, reviews, fin, initialKind, onBook, onBack }: {
  pros: Pro[]; apps: Appointment[]; reviews: Review[]; fin: string; initialKind?: Pro['kind']
  onBook: (a: Appointment) => void; onBack: () => void
}) {
  const [kind, setKind] = useState<Pro['kind'] | 'hamısı'>(initialKind ?? 'hamısı')
  const [mode, setMode] = useState<'hamısı' | 'onlayn' | 'oflayn'>('hamısı')
  const [sector, setSector] = useState<'hamısı' | Pro['sector']>('hamısı')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  useStartOnChange(open)
  const list = useMemo(() => fairOrder(pros.filter((p) =>
    (kind === 'hamısı' || p.kind === kind) && (sector === 'hamısı' || p.sector === sector) && (mode === 'hamısı' || p.modes.includes(mode)) &&
    (!q.trim() || `${p.name} ${p.specialty} ${p.hospital}`.toLowerCase().includes(q.trim().toLowerCase()))), apps), [pros, apps, kind, mode, sector, q])
  const pro = pros.find((p) => p.id === open)
  if (pro) return <ProProfile p={pro} apps={apps} reviews={reviews} fin={fin} onBook={onBook} onBack={() => setOpen(null)} />

  return (
    <section className="feed">
      <button className="big" onClick={onBack}>← Geri</button>
      <h2>Həkim və psixoloqlar</h2>

      <div className="stories" role="group" aria-label="Mütəxəssislər">
        {list.map(({ p }) => (
          <button key={p.id} className="story" onClick={() => setOpen(p.id)}>
            <span className="ring"><Avatar p={p} size={64} /></span>
            <span className="sname">{p.name.replace(/\s*\(demo\)/, '').replace(/^Dr\.\s*/, '').split(' ')[0]}</span>
          </button>
        ))}
      </div>

      <input aria-label="Axtar" placeholder="🔍 Axtar: ixtisas, ad, xəstəxana (məs. LOR, cərrah, ailə psixoloqu)" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="chips" role="group" aria-label="Süzgəc">
        {(['hamısı', 'həkim', 'psixoloq'] as const).map((k) => <button key={k} aria-pressed={kind === k} className={'chipbtn' + (kind === k ? ' on' : '')} onClick={() => setKind(k)}>{k}</button>)}
        {(['dövlət', 'özəl'] as const).map((x) => <button key={x} aria-pressed={sector === x} className={'chipbtn' + (sector === x ? ' on' : '')} onClick={() => setSector(sector === x ? 'hamısı' : x)}>{x}</button>)}
        {(['onlayn', 'oflayn'] as const).map((m) => <button key={m} aria-pressed={mode === m} className={'chipbtn' + (mode === m ? ' on' : '')} onClick={() => setMode(mode === m ? 'hamısı' : m)}>{m}</button>)}
      </div>
      <p className="fair">⚖️ Pulla yuxarı çıxmaq yoxdur. Reytinq yalnız görüşə gəlmiş pasiyentlərin rəyindəndir. AI ilə yaradılmış iş qəbul edilmir.</p>

      {list.map(({ p, nf }) => {
        const r = rating(p, reviews)
        const w = p.works.find((x) => x.image)
        return (
          <article key={p.id} className="post">
            <button className="posthead" onClick={() => setOpen(p.id)}>
              <Avatar p={p} size={44} />
              <span><b>{p.name}</b> {p.verified && <span className="tick" title="Lisenziya yoxlanılıb">✔</span>}<br /><span className="msub">{p.specialty} · {p.hospital} ({p.sector})</span></span>
            </button>
            {w && <img className="postimg" src={w.image} alt={w.title} />}
            <div className="postbody">
              <Stars v={r.avg} count={r.count} /> · {p.price} ₼ · {p.modes.join(' / ')}
              <p className="msub">{nf ? `Ən yaxın boş vaxt: ${nf.date} ${nf.time}` : 'Yaxın 3 həftədə boş vaxt yoxdur'}</p>
              <button className="primary" onClick={() => setOpen(p.id)}>Profilə bax və görüş təyin et</button>
            </div>
          </article>
        )
      })}
      {!list.length && <p>Uyğun mütəxəssis tapılmadı.</p>}
    </section>
  )
}

/* ---------- Profil (Instagram profili kimi) ---------- */

function ProProfile({ p, apps, reviews, fin, onBook, onBack }: { p: Pro; apps: Appointment[]; reviews: Review[]; fin: string; onBook: (a: Appointment) => void; onBack: () => void }) {
  const [tab, setTab] = useState<'işlər' | 'rəylər' | 'məlumat' | 'görüş'>('işlər')
  const [view, setView] = useState<Work | null>(null)
  const r = rating(p, reviews)
  const done = apps.filter((a) => a.proId === p.id && a.status === 'ödənilib' && a.date < ymd(new Date())).length

  return (
    <section className="profile-ig">
      <button className="big" onClick={onBack}>← Lent</button>
      {p.demo && <p><span className="badge warn">Demo profil — uydurma şəxs</span></p>}
      <div className="ighead">
        <span className="ring"><Avatar p={p} size={96} /></span>
        <div className="igstats">
          <div><b>{p.works.length}</b><span>iş</span></div>
          <div><b>{r.count ? r.avg.toFixed(1) : '—'}</b><span>reytinq</span></div>
          <div><b>{r.count}</b><span>rəy</span></div>
          <div><b>{done}</b><span>görüş</span></div>
        </div>
      </div>
      <h2>{p.name} {p.verified && <span className="tick">✔</span>}</h2>
      <p><b>{p.specialty}</b> · {p.kind}</p>
      <p>🏥 {p.hospital} <span className="cat">{p.sector}</span> — {p.address}</p>
      <p>{p.bio}</p>
      <p>{p.verified ? <span className="badge ok">✓ Lisenziya yoxlanılıb: {p.license}</span> : <span className="badge warn">Lisenziya hələ yoxlanılmayıb: {p.license}</span>}</p>
      <button className="primary big" onClick={() => setTab('görüş')}>📅 Görüş təyin et · {p.price} ₼</button>

      <div className="tabs" role="tablist">
        {(['işlər', 'rəylər', 'məlumat', 'görüş'] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}
      </div>

      {tab === 'işlər' && (
        p.works.length ? (
          <div className="iggrid">
            {p.works.map((w, i) => (
              <button key={i} className="igcell" onClick={() => setView(w)} aria-label={w.image ? w.title : undefined}>
                {w.image ? <img src={w.image} alt="" /> : <span className="igtext">{w.year}<br />{w.title}</span>}
              </button>
            ))}
          </div>
        ) : <p className="msub">Hələ iş paylaşılmayıb.</p>
      )}
      {view && (
        // a real modal dialog: the focus stays inside, Escape closes it, and the focus goes back to the picture
        <dialog className="lightbox" aria-label={view.title} ref={(el) => { if (el && !el.open) el.showModal() }} onClose={() => setView(null)}
          onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
          <div className="card">
            {view.image && <img src={view.image} alt={view.title} />}
            <h3>{view.title} <span className="msub">({view.year})</span></h3>
            {view.caption && <p>{view.caption}</p>}
            {view.declaredReal && <p className="msub">✓ Mütəxəssis təsdiqləyib: real işdir, AI ilə yaradılmayıb, pasiyent razılığı var.</p>}
            {view.link && <a className="extlink" href={view.link} target="_blank" rel="noreferrer">Mənbəyə keç</a>}
            <button onClick={(e) => e.currentTarget.closest('dialog')?.close()}>Bağla</button>
          </div>
        </dialog>
      )}

      {tab === 'rəylər' && (
        <div>
          <p className="hint">Rəyi yalnız bu mütəxəssisdə görüşü olmuş pasiyent yaza bilər (hər görüşə bir rəy). Reytinq yalnız bu rəylərin ortalamasıdır.</p>
          {r.list.length ? r.list.map((x) => (
            <div key={x.id} className="review">
              <span className="stars">{'★'.repeat(x.stars)}{'☆'.repeat(5 - x.stars)}</span> <span className="msub">{x.date} · ✓ təsdiqlənmiş görüş{x.demo ? ' · demo' : ''}</span>
              {x.text && <p>{x.text}</p>}
            </div>
          )) : <p className="msub">Hələ rəy yoxdur.</p>}
        </div>
      )}

      {tab === 'məlumat' && (
        <div className="card">
          <p>🌐 Dillər: {p.languages.join(', ')} · Forma: {p.modes.join(' / ')} · {p.slotMin} dəq</p>
          <p className="msub">Təhsil: {p.education}</p>
          <WorkStats open since={p.since} stats={proStats(p.id, apps, ymd(new Date()))} />
          <h3>İş saatları</h3>
          <div className="tablewrap" tabIndex={0} role="region" aria-label="İş saatları"><table><tbody>{p.hours.map((h) => <tr key={h.day}><td>{DAYS[h.day]}</td><td>{h.from} – {h.to}</td></tr>)}</tbody></table></div>
        </div>
      )}

      {tab === 'görüş' && <Booking p={p} apps={apps} fin={fin} onBook={onBook} />}
    </section>
  )
}

function Booking({ p, apps, fin, onBook }: { p: Pro; apps: Appointment[]; fin: string; onBook: (a: Appointment) => void }) {
  const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d })
  const [day, setDay] = useState(() => Math.max(0, days.findIndex((d) => freeSlots(p, d, apps).length)))
  const [time, setTime] = useState('')
  const [mode, setMode] = useState(p.modes[0])
  const [reason, setReason] = useState('')
  const [agree, setAgree] = useState(false)
  const [done, setDone] = useState<Appointment | null>(null)
  const slots = freeSlots(p, days[day], apps)
  if (p.fin === fin) return <p className="msub">Öz profilinizə görüş təyin edə bilməzsiniz.</p>
  return (
    <div className="card">
      {done ? (
        <div className="alertbox ok">
          <h3>✓ Görüş təsdiqləndi</h3>
          <p>{done.date} saat {done.time} · {done.mode} · {done.price} ₼ (demo ödəniş)</p>
          <p>{done.mode === 'onlayn' ? 'Video görüş linki görüşdən əvvəl göndəriləcək (növbəti mərhələ).' : `Ünvan: ${p.hospital}, ${p.address}`}</p>
        </div>
      ) : (
        <>
          <div className="days" role="group" aria-label="Gün">
            {days.map((d, i) => {
              const n = freeSlots(p, d, apps).length
              return <button key={i} disabled={!n} className={i === day ? 'primary' : ''} onClick={() => { setDay(i); setTime('') }}>
                {DAYS[dow(d)]}<br />{d.getDate()}.{pad(d.getMonth() + 1)}<br /><small>{n ? `${n} boş` : '—'}</small></button>
            })}
          </div>
          <div className="opts">
            {slots.map((t) => <button key={t} className={t === time ? 'primary' : ''} onClick={() => setTime(t)}>{t}</button>)}
            {!slots.length && <p className="msub">Bu gün boş vaxt yoxdur.</p>}
          </div>
          {p.modes.length > 1 && <div className="chips">{p.modes.map((m) => <button key={m} className={'chipbtn' + (m === mode ? ' on' : '')} onClick={() => setMode(m)}>{m}</button>)}</div>}
          <label htmlFor="rs">Müraciət səbəbi (qısa)</label>
          <input id="rs" value={reason} onChange={(e) => setReason(e.target.value)} />
          <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            {p.price} ₼ ödənişi təsdiqləyirəm (demo — real ödəniş hələ qoşulmayıb)</label>
          <button className="primary big" disabled={!time || !agree} onClick={() => {
            const a: Appointment = { id: uid(), proId: p.id, patientFin: fin, date: ymd(days[day]), time, mode, price: p.price, status: 'ödənilib', reason: reason.trim(), createdAt: new Date().toISOString() }
            onBook(a); setDone(a)
          }}>Ödə və təsdiqlə</button>
        </>
      )}
    </div>
  )
}

/* ---------- Pasiyent: görüşlərim + rəy ---------- */

export function MyAppointments({ apps, pros, reviews, fin, onCancel, onReview }: {
  apps: Appointment[]; pros: Pro[]; reviews: Review[]; fin: string; onCancel: (id: string) => void; onReview: (r: Review) => void
}) {
  const t = ymd(new Date())
  const mine = apps.filter((a) => a.patientFin === fin && a.status === 'ödənilib').sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
  const upcoming = mine.filter((a) => a.date >= t)
  const past = mine.filter((a) => a.date < t && !reviews.some((r) => r.appointmentId === a.id))
  const [draft, setDraft] = useState<{ id: string; stars: number; text: string } | null>(null)
  if (!upcoming.length && !past.length) return null
  return (
    <div className="card">
      {upcoming.length > 0 && <><h3>Mənim görüşlərim</h3>
        <ul className="history">{upcoming.map((a) => {
          const p = pros.find((x) => x.id === a.proId)
          return <li key={a.id}><span className="tdate">{a.date} {a.time}</span> {p?.name} — {p?.specialty} · {a.mode} <button onClick={() => onCancel(a.id)}>Ləğv et</button></li>
        })}</ul></>}
      {past.length > 0 && <><h3>Görüşünüz necə keçdi? Rəy yazın</h3>
        {past.map((a) => {
          const p = pros.find((x) => x.id === a.proId)
          const d = draft?.id === a.id ? draft : null
          return (
            <div key={a.id} className="review">
              <p>{a.date} · {p?.name}</p>
              <div className="row" role="group" aria-label="Ulduz">
                {[1, 2, 3, 4, 5].map((n) => <button key={n} className={'starbtn' + ((d?.stars ?? 0) >= n ? ' on' : '')} aria-label={`${n} ulduz`} onClick={() => setDraft({ id: a.id, stars: n, text: d?.text ?? '' })}>★</button>)}
              </div>
              <textarea rows={2} aria-label="Rəy" value={d?.text ?? ''} onChange={(e) => setDraft({ id: a.id, stars: d?.stars ?? 0, text: e.target.value })} />
              <button className="primary" disabled={!d?.stars} onClick={() => {
                onReview({ id: uid(), proId: a.proId, appointmentId: a.id, patientFin: fin, stars: d!.stars as Review['stars'], text: d!.text.trim(), date: t }); setDraft(null)
              }}>Rəyi göndər</button>
            </div>
          )
        })}</>}
    </div>
  )
}

/* ---------- Peşəkar paneli: profil, iş paylaşmaq, görüşlər ---------- */

export function ProDesk({ fin, kind, pros, apps, reviews, onSave }: { fin: string; kind: Pro['kind']; pros: Pro[]; apps: Appointment[]; reviews: Review[]; onSave: (p: Pro) => void }) {
  const existing = pros.find((p) => p.fin === fin)
  const [edit, setEdit] = useState(!existing)
  const [f, setF] = useState<Pro>(existing ?? {
    id: uid(), fin, kind, name: '', specialty: '', license: '', verified: false, hospital: '', sector: 'özəl', address: '',
    hours: [1, 2, 3, 4, 5].map((day) => ({ day, from: '09:00', to: '17:00' })), modes: ['oflayn'], price: 30, slotMin: 30,
    bio: '', education: '', works: [], languages: ['az'],
  })
  const blank = { title: '', year: String(new Date().getFullYear()), caption: '', link: '', image: undefined as string | undefined, real: false }
  const [post, setPost] = useState(blank)
  const [err, setErr] = useState('')
  const upcoming = existing ? apps.filter((a) => a.proId === existing.id && a.status === 'ödənilib' && a.date >= ymd(new Date())).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)) : []
  const set = <K extends keyof Pro>(k: K, v: Pro[K]) => setF({ ...f, [k]: v })
  const r = existing ? rating(existing, reviews) : null

  const pickImage = async (file: File | undefined, target: 'avatar' | 'post') => {
    if (!file) return
    setErr('')
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return setErr('Yalnız JPG, PNG və ya WEBP şəkil')
    const mark = await aiTrace(file)
    if (mark) return setErr(`Bu şəkildə AI generatorunun izi tapıldı (“${mark}”). AI ilə yaradılmış şəkil qəbul edilmir — yalnız real iş.`)
    const url = await shrink(file, target === 'avatar' ? 240 : 720)
    if (target === 'avatar') set('avatar', url); else setPost({ ...post, image: url })
  }

  const addPost = () => {
    const w: Work = { title: post.title.trim(), year: Number(post.year), caption: post.caption.trim() || undefined, image: post.image,
      link: /^https?:\/\//.test(post.link) ? post.link : undefined, declaredReal: true, postedAt: new Date().toISOString() }
    const next = { ...f, works: [w, ...f.works] }
    setF(next); if (existing) onSave({ ...next, verified: existing.verified })
    setPost(blank)
  }

  return (
    <div className="card">
      <h3>Mənim profilim</h3>
      {existing && !edit && (
        <>
          <div className="posthead"><Avatar p={existing} size={56} /><span><b>{existing.name}</b><br /><span className="msub">{existing.specialty} · {existing.hospital} ({existing.sector})</span><br />
            {r && <Stars v={r.avg} count={r.count} />}</span></div>
          <button onClick={() => setEdit(true)}>Profili redaktə et</button>
          <WorkStats since={existing.since} stats={proStats(existing.id, apps, ymd(new Date()))} />
          <h4>Qarşıdakı görüşlər ({upcoming.length})</h4>
          {upcoming.length ? <ul className="history">{upcoming.map((a) => <li key={a.id}><span className="tdate">{a.date} {a.time}</span> FİN {a.patientFin} · {a.mode} · {a.reason || '—'}</li>)}</ul> : <p className="msub">Yoxdur.</p>}
        </>
      )}
      {edit && (
        <>
          <div className="row">
            <Avatar p={f} size={72} />
            <label className="filebtn">Profil şəkli<input type="file" accept="image/jpeg,image/png,image/webp" className="filein" onChange={(e) => pickImage(e.target.files?.[0], 'avatar')} /></label>
          </div>
          <div className="grid">
            <div><label htmlFor="pn">Ad, soyad</label><input id="pn" value={f.name} onChange={(e) => set('name', e.target.value)} /></div>
            <div><label htmlFor="ps">İxtisas</label><input id="ps" value={f.specialty} onChange={(e) => set('specialty', e.target.value)} placeholder="məs. LOR, cərrah, ailə psixoloqu" /></div>
            <div><label htmlFor="pl">Lisenziya / diplom №</label><input id="pl" value={f.license} onChange={(e) => set('license', e.target.value)} /></div>
            <div><label htmlFor="ph">Xəstəxana / mərkəz</label><input id="ph" value={f.hospital} onChange={(e) => set('hospital', e.target.value)} /></div>
            <div><label htmlFor="pse">Sektor</label><select id="pse" value={f.sector} onChange={(e) => set('sector', e.target.value as Pro['sector'])}><option value="özəl">özəl</option><option value="dövlət">dövlət</option></select></div>
            <div><label htmlFor="pa">Ünvan</label><input id="pa" value={f.address} onChange={(e) => set('address', e.target.value)} /></div>
            <div><label htmlFor="pp">Qiymət (₼)</label><input id="pp" inputMode="numeric" value={f.price} onChange={(e) => set('price', Number(e.target.value.replace(/\D/g, '')) || 0)} /></div>
            <div><label htmlFor="pm">Görüş müddəti (dəq)</label><input id="pm" inputMode="numeric" value={f.slotMin} onChange={(e) => set('slotMin', Math.max(10, Number(e.target.value.replace(/\D/g, '')) || 30))} /></div>
            <div><label htmlFor="py">İşə başladığınız il</label><input id="py" inputMode="numeric" maxLength={4} value={f.since ?? ''} onChange={(e) => set('since', Number(e.target.value.replace(/\D/g, '')) || undefined)} /></div>
            <div><label htmlFor="pe">Təhsil</label><input id="pe" value={f.education} onChange={(e) => set('education', e.target.value)} /></div>
          </div>
          <label htmlFor="pb">Haqqında</label>
          <textarea id="pb" rows={3} value={f.bio} onChange={(e) => set('bio', e.target.value)} />
          <label>Forma</label>
          <div className="row">{(['onlayn', 'oflayn'] as const).map((m) => (
            <label key={m} className="check"><input type="checkbox" checked={f.modes.includes(m)} onChange={(e) => set('modes', e.target.checked ? [...f.modes, m] : f.modes.filter((x) => x !== m))} /> {m}</label>
          ))}</div>
          <label>İş saatları</label>
          <div className="hoursgrid">{[1, 2, 3, 4, 5, 6, 7].map((d) => {
            const h = f.hours.find((x) => x.day === d)
            return (
              <div key={d} className="row">
                <label className="check"><input type="checkbox" checked={!!h} onChange={(e) => set('hours', e.target.checked ? [...f.hours, { day: d, from: '09:00', to: '17:00' }].sort((a, b) => a.day - b.day) : f.hours.filter((x) => x.day !== d))} /> {DAYS[d]}</label>
                {h && <><input type="time" aria-label={`${DAYS[d]} başlama`} value={h.from} onChange={(e) => set('hours', f.hours.map((x) => (x.day === d ? { ...x, from: e.target.value } : x)))} />
                  <input type="time" aria-label={`${DAYS[d]} bitmə`} value={h.to} onChange={(e) => set('hours', f.hours.map((x) => (x.day === d ? { ...x, to: e.target.value } : x)))} /></>}
              </div>
            )
          })}</div>
          <p className="hint">Lisenziya administrator tərəfindən yoxlanılana qədər profildə "yoxlanılmayıb" görünəcək. Reytinqi siz dəyişə bilməzsiniz — yalnız pasiyent rəyləri.</p>
          <button className="primary big" disabled={!f.name.trim() || !f.specialty.trim() || !f.license.trim() || !f.hours.length || !f.modes.length}
            onClick={() => { onSave({ ...f, verified: existing?.verified ?? false }); setEdit(false) }}>Yadda saxla</button>
        </>
      )}

      {existing && (
        <>
          <h3>İş paylaş (post)</h3>
          <p className="hint">Məs. cərrahiyyədən əvvəl/sonra, nəşr, sertifikat. Şəkildə pasiyentin üzü və şəxsi məlumatı olmamalıdır.</p>
          {post.image && <img className="postimg" src={post.image} alt="Önbaxış" />}
          <label className="filebtn">🖼 Şəkil seç<input type="file" accept="image/jpeg,image/png,image/webp" className="filein" onChange={(e) => pickImage(e.target.files?.[0], 'post')} /></label>
          {err && <p className="error" role="alert">{err}</p>}
          <div className="grid">
            <input aria-label="Başlıq" placeholder="Başlıq" value={post.title} onChange={(e) => setPost({ ...post, title: e.target.value })} />
            <input aria-label="İl" placeholder="İl" inputMode="numeric" value={post.year} onChange={(e) => setPost({ ...post, year: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
            <input aria-label="Link" placeholder="Link (istəyə görə, məs. PubMed)" value={post.link} onChange={(e) => setPost({ ...post, link: e.target.value })} />
          </div>
          <textarea rows={2} aria-label="Təsvir" placeholder="Qısa təsvir" value={post.caption} onChange={(e) => setPost({ ...post, caption: e.target.value })} />
          <label className="check"><input type="checkbox" checked={post.real} onChange={(e) => setPost({ ...post, real: e.target.checked })} />
            Təsdiqləyirəm: bu mənim real işimdir, AI ilə yaradılmayıb və ya dəyişdirilməyib, pasiyentin yazılı razılığı var.</label>
          <button className="primary" disabled={!post.title.trim() || post.year.length !== 4 || !post.real} onClick={addPost}>Paylaş</button>
        </>
      )}
    </div>
  )
}
