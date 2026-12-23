import { useEffect, useRef, useState } from 'react'
import { useStartOnChange } from './focusHeading'
import type { CarePlan, Explore, FamilyReport, MedEvent, Member, Pro, PsychCheck, Session, SessionMsg, SessionSummary } from './types'
import { ArticleCard, Incomplete, type Article, type Result } from './Research'
import { today, uid } from './store'
import { gad2, phq2 } from './rules'
import { crisisWords } from './urgent'
import { isSuspended, isVerifiedPro } from './directory/directory'
import { hasGrant, type PsychData } from './psychology/psych'

/** Changes the session as it is now, so a late AI answer cannot bring back older fields (for example withdrawn sharing). */
type ChangeSession = (id: string, f: (s: Session) => Session) => void

async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const d = await r.json().catch(() => ({ error: 'Server cavab vermədi' }))
  if (!r.ok) throw new Error(d.error || 'Xəta')
  return d as T
}
const now = () => new Date().toISOString()

/* ---------- Səs: danışmaq (STT) və dinləmək (TTS) ---------- */

type SR = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null }
const SpeechRec = (window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition
  || (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition

let audio: HTMLAudioElement | null = null
async function speak(text: string) {
  audio?.pause(); speechSynthesis.cancel()
  const clean = text.replace(/\[\d+(,\s*\d+)*\]/g, '')
  try {
    const r = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: clean }) })
    if (!r.ok) throw new Error()
    audio = new Audio(URL.createObjectURL(await r.blob()))
    await audio.play()
  } catch {
    // ehtiyat: brauzerin öz səsi (Azərbaycan səsi yoxdursa türk səsi)
    const u = new SpeechSynthesisUtterance(clean)
    const v = speechSynthesis.getVoices()
    u.voice = v.find((x) => x.lang.startsWith('az')) || v.find((x) => x.lang.startsWith('tr')) || null
    u.lang = u.voice?.lang || 'az-AZ'
    speechSynthesis.speak(u)
  }
}

/* ---------- Seanslar siyahısı ---------- */

export function PsychSessions({ fin, sessions, onSave, onChange, onResearch, onBack, onFindPro, onFamily, name, onRename }: {
  name: string; onRename: (n: string) => void; fin: string; sessions: Session[]; onSave: (s: Session) => void; onChange: ChangeSession; onResearch: (q: string) => void; onBack: () => void; onFindPro: () => void; onFamily: () => void
}) {
  const [openId, setOpenId] = useState<string | null>(null)
  useStartOnChange(openId)
  const [profile, setProfile] = useState('')
  const mine = sessions.filter((s) => s.ownerFin === fin).sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  const open = mine.find((s) => s.id === openId)
  if (open) return <SessionView s={open} onChange={onChange} onResearch={onResearch} onFindPro={onFindPro} name={name} onRename={onRename} onBack={() => setOpenId(null)} />

  return (
    <section>
      <button className="big" onClick={onBack}>← Geri</button>
      <h2>Rəqəmsal psixoloq</h2>
      <p>Fikirlərinizi yazın və ya <b>səslə danışın</b>. Psixoloq suallar verir, uşağa və ya sizə təsir haqqında fikirləri <b>elmi mənbələrə</b> əsaslanaraq deyir. Seans qeydləri saxlanılır; istəsəniz real psixoloqla paylaşa bilərsiniz.</p>
      <div className="row">
        <button className="big" onClick={onFindPro}>👩‍⚕️ Real psixoloqla görüş (onlayn / oflayn)</button>
        <button className="big" onClick={onFamily}>👨‍👩‍👧 Ailə psixoloqu</button>
      </div>
      <div className="card">
        <label htmlFor="pf">Özünüz haqqında qısa (istəyə görə)</label>
        <input id="pf" value={profile} onChange={(e) => setProfile(e.target.value)} placeholder="Məs.: yeni ana, körpə 8 aylıq; ilk dəfə valideynəm" />
        <button className="primary big" onClick={() => {
          const s: Session = { id: uid(), ownerFin: fin, startedAt: now(), profile: profile.trim(), shared: false,
            messages: [{ role: 'ai', at: now(), text: `Salam. Mən ${name}, rəqəmsal psixoloqam —`.replace('Mən Psixoloq, ', 'Mən ') + ' lisenziyalı psixoloqu əvəz etmirəm, amma sizi dinləyib sübut əsaslı dəstək verə bilərəm. Bu gün nə haqqında danışmaq istərdiniz?' }] }
          onSave(s); setOpenId(s.id)
        }}>Yeni seans başlat</button>
      </div>
      {mine.length > 0 && <h3>Əvvəlki seanslar</h3>}
      <div className="list">
        {mine.map((s) => (
          <button key={s.id} className="memberrow" onClick={() => setOpenId(s.id)}>
            <span className="mname">{new Date(s.startedAt).toLocaleString('az-AZ')}</span>
            <span className="msub">{s.summary?.reason || s.messages.find((m) => m.role === 'user')?.text.slice(0, 80) || 'Yeni seans'}</span>
            <span className={'badge ' + (s.shared ? 'ok' : 'warn')}>{s.shared ? 'Paylaşılıb' : 'Gizli'}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

/* ---------- Seans ---------- */

const CrisisHelp = ({ kind }: { kind: 'child' | 'self' }) => (
  <div className="alertbox danger">
    {kind === 'child'
      ? <><b>Uşağın təhlükəsizliyi birinci:</b> <a className="callbtn" href="tel:116111">📞 116 111</a> Uşaq Qaynar Xətti (24 saat) · təcili: <a href="tel:102">102</a> / <a href="tel:103">103</a></>
      : <><b>Tək qalmayın.</b> <a className="callbtn" href="tel:103">📞 103</a> və yaxın birinə deyin.</>}
  </div>
)

function SessionView({ s, onChange, onResearch, onBack, onFindPro, name, onRename }: { s: Session; onChange: ChangeSession; onResearch: (q: string) => void; onBack: () => void; onFindPro: () => void; name: string; onRename: (n: string) => void }) {
  const [text, setText] = useState('')
  const typed = crisisWords(text) // help is visible while typing: a photo, the camera or a failed request cannot delay it
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [listening, setListening] = useState(false)
  const [autoRead, setAutoRead] = useState(() => localStorage.getItem('medasist.autoread') === '1')
  const recRef = useRef<SR | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  // An ordinary message scrolls only the list, so the header stays in place. While the last thing the person wrote (or an answer to it)
  // carries crisis words, each new message brings the help box (103 / 116 111) into view; other work on the page does not move it.
  const inCrisis = s.messages.slice(Math.max(0, s.messages.findLastIndex((m) => m.role === 'user'))).some((m) => m.crisis)
  const shown = useRef(-1)
  useEffect(() => {
    const list = endRef.current?.parentElement
    const added = shown.current !== s.messages.length
    shown.current = s.messages.length
    const help = inCrisis ? [...(list?.querySelectorAll('.alertbox') ?? [])].pop() : undefined
    if (!help) list?.scrollTo({ top: list.scrollHeight, behavior: 'smooth' })
    else if (added) help.scrollIntoView({ block: 'center' })
  }, [s.messages.length, busy, inCrisis])

  /* ---- Kamera: yalnız razılıqla; kadr serverdə saxlanılmır, yalnız neytral təsvir qalır ---- */
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [cam, setCam] = useState<'off' | 'consent' | 'on'>('off')
  const [consent, setConsent] = useState(false)
  const stopCam = () => { streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; setCam('off') }
  useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), [])
  const startCam = async () => {
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 } }, audio: false })
      streamRef.current = st; setCam('on')
      requestAnimationFrame(() => { if (videoRef.current) { videoRef.current.srcObject = st; videoRef.current.play().catch(() => {}) } })
    } catch { setErr('Kameraya icazə verilmədi'); setCam('off') }
  }
  const look = async (): Promise<string[] | undefined> => {
    const v = videoRef.current
    if (cam !== 'on' || !v || !v.videoWidth) return undefined
    const k = Math.min(1, 512 / v.videoWidth)
    const c = document.createElement('canvas'); c.width = v.videoWidth * k; c.height = v.videoHeight * k
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
    try {
      const o = await post<{ people: number; cues: string[]; qualityOk: boolean }>('/api/psych/observe', { data: c.toDataURL('image/jpeg', 0.7).split(',')[1], mime: 'image/jpeg' })
      return o.qualityOk && o.cues.length ? [`Kadrda ${o.people} nəfər`, ...o.cues] : undefined
    } catch { return undefined }
  }

  const add = (m: SessionMsg) => onChange(s.id, (cur) => ({ ...cur, messages: [...cur.messages, m] }))

  const ask = async (messages: SessionMsg[], evidence?: string) => {
    const d = await post<{ reply: string; evidenceQuestion: string | null; explore: { field: string; goal: string } | null; crisis: 'child' | 'self' | null }>('/api/psych/turn',
      { messages: messages.map((m) => ({ role: m.role, text: m.text + (m.image ? `\n[Şəklin təsviri: ${m.image}]` : '') + (m.nonverbal ? `\n[Kamera müşahidəsi: ${m.nonverbal.join('; ')}]` : '') })), profile: s.profile, evidence, name })
    return d
  }

  /** Koç: sahə üzrə real mənbələri gətirir, sonra psixoloq onları fərdi şəkildə izah edir */
  const runExplore = async (msgs: SessionMsg[], field: string, goal = '') => {
    setBusy('Real mənbələr axtarılır: kitablar, videolar, təcrübə imkanları (≈1 dəq)…')
    const ex = await post<Explore>('/api/psych/explore', { field, goal, profile: s.profile })
    const summary = `[Tapılan mənbələr — ${ex.field}: kitablar: ${ex.books.map((b) => b.title).join('; ') || 'yoxdur'}; imkanlar: ${ex.opportunities.map((o) => o.domain).join(', ') || 'tapılmadı'}; 7 günlük plan hazırdır]`
    const found: SessionMsg = { role: 'ai', at: now(), text: `📚 "${ex.field}" üzrə topladıqlarım:`, explore: ex }
    const next = [...msgs, found]
    add(found)
    setBusy(`${name} mənbələri sizə uyğunlaşdırır…`)
    const d = await ask([...next, { role: 'user', at: now(), text: summary }])
    const reply: SessionMsg = { role: 'ai', at: now(), text: d.reply, crisis: d.crisis ?? undefined }
    add(reply)
    return [...next, reply]
  }
  const [exForm, setExForm] = useState<{ field: string; goal: string } | null>(null)

  const send = async (q: string, opts: { voice?: boolean; image?: string } = {}) => {
    q = q.trim()
    if ((!q && !opts.image) || busy) return
    const crisis = crisisWords(q) ?? undefined // the help box appears with the message itself: no camera, no AI, no network before it
    const nonverbal = cam === 'on' && !crisis ? await look() : undefined
    const mine: SessionMsg = { role: 'user', text: q || 'Şəkil əlavə etdim', at: now(), ...opts, ...(nonverbal ? { nonverbal } : {}), ...(crisis ? { crisis } : {}) }
    let msgs = [...s.messages, mine]
    const voiceReply = autoRead || !!opts.voice // səsli mesaja səsli cavab
    add(mine); setText(''); setErr('')
    try {
      setBusy('Psixoloq düşünür…')
      const d = await ask(msgs)
      const reply: SessionMsg = { role: 'ai', text: d.reply, at: now(), crisis: d.crisis ?? undefined }
      msgs = [...msgs, reply]
      add(reply)
      if (voiceReply) speak(d.reply)
      if (d.explore) msgs = await runExplore(msgs, d.explore.field, d.explore.goal)
      if (d.evidenceQuestion) {
        setBusy('Elmi mənbələr yoxlanılır (30+ məqalə, 1–3 dəqiqə)…')
        const r = await post<Result>('/api/evidence/analyze', { problem: d.evidenceQuestion, context: s.profile })
        const claims = [...r.synthesis.redFlags, ...r.synthesis.summary, ...r.synthesis.causes, ...r.synthesis.considerations]
        const cited = new Set(claims.flatMap((c) => c.refs))
        const evText = (claims.map((c) => `- ${c.text} [${c.refs.join(', ')}]`).join('\n') || 'Bu sual üzrə yoxlanılmış sübut tapılmadı.')
          + (r.incomplete ? '\n(Məqalələrin bir hissəsi oxuna bilmədi: nəticə natamamdır, bunu istifadəçiyə de.)' : '')
        setBusy('Psixoloq sübutu izah edir…')
        const d2 = await ask(msgs, evText)
        add({
          role: 'ai', text: d2.reply, at: now(), crisis: d2.crisis ?? undefined,
          evidence: {
            question: d.evidenceQuestion, claims, counts: r.counts,
            articles: r.articles.filter((a) => cited.has(a.n)).map((a) => ({ n: a.n, title: a.title, year: a.year, level: a.level, quotes: a.quotes, pmid: a.pmid, doi: a.doi, abstract: a.abstract, finding: a.finding })),
          },
        })
        if (voiceReply) speak(d2.reply)
      }
    } catch (e) { setErr((e as Error).message) } finally { setBusy('') }
  }

  const mic = () => {
    if (!SpeechRec) return setErr('Bu brauzer səsi tanımır. Chrome istifadə edin.')
    if (listening) { recRef.current?.stop(); return }
    const rec = new SpeechRec()
    rec.lang = 'az-AZ'; rec.interimResults = true; rec.continuous = false
    let final = ''
    rec.onresult = (e) => {
      let interim = ''
      for (let i = 0; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) final += r[0].transcript; else interim += r[0].transcript }
      setText(final + interim)
    }
    rec.onend = () => { setListening(false); if (final.trim()) send(final, { voice: true }) }
    rec.onerror = (e) => { setListening(false); if (e.error !== 'no-speech') setErr('Mikrofon xətası: ' + e.error) }
    recRef.current = rec; setListening(true); setErr(''); rec.start()
  }

  const addImage = async (f?: File) => {
    if (!f) return
    if (f.size > 8_000_000) return setErr('Şəkil 8 MB-dan böyük olmamalıdır')
    setBusy('Şəkil təsvir olunur…')
    try {
      const data = await new Promise<string>((res, rej) => { const rd = new FileReader(); rd.onload = () => res(String(rd.result).split(',')[1]); rd.onerror = rej; rd.readAsDataURL(f) })
      const d = await post<{ observations: string[] }>('/api/evidence/read-file', { data, mime: f.type })
      setBusy('')
      await send(text || 'Bu şəkil barədə nə düşünürsünüz?', { image: d.observations.join('; ') })
    } catch (e) { setErr((e as Error).message); setBusy('') }
  }

  const finish = async () => {
    setBusy('Seans xülasəsi hazırlanır…')
    try {
      const summary = await post<SessionSummary>('/api/psych/summary', { messages: s.messages })
      onChange(s.id, (cur) => ({ ...cur, summary }))
    }
    catch (e) { setErr((e as Error).message) } finally { setBusy('') }
  }

  const [renaming, setRenaming] = useState(false)
  const [nameDraft, setNameDraft] = useState(name)
  const hm = (iso: string) => new Date(iso).toLocaleTimeString('az-AZ', { hour: '2-digit', minute: '2-digit' })
  const rename = () => { onRename(nameDraft.trim().slice(0, 30) || 'Psixoloq'); setRenaming(false) }

  return (
    <section className="wa">
      <header className="wahead">
        <button className="waback" onClick={onBack} aria-label="Seanslara qayıt">←</button>
        <span className="avatar" style={{ width: 44, height: 44, fontSize: 18 }} aria-hidden>{(name || 'P')[0].toUpperCase()}</span>
        <div className="watitle" data-start>
          {renaming ? (
            <form onSubmit={(e) => { e.preventDefault(); rename() }}>
              <input autoFocus aria-label="Assistentin adı" value={nameDraft} maxLength={30} onChange={(e) => setNameDraft(e.target.value)} onBlur={rename} />
            </form>
          ) : <b>{name}</b>}
          <span className="msub">{busy ? 'yazır…' : listening ? 'sizi dinləyir…' : cam === 'on' ? '📷 kamera açıqdır' : 'rəqəmsal psixoloq · onlayn'}</span>
        </div>
        <button className={'waicon' + (cam === 'on' ? ' camon' : '')} onClick={() => (cam === 'on' ? stopCam() : setCam('consent'))} aria-label={cam === 'on' ? 'Kameranı bağla' : 'Kameranı aç'} title="Kamera">📷</button>
        <button className="waicon" onClick={() => { setNameDraft(name); setRenaming(true) }} aria-label="Assistentə ad ver" title="Assistentə ad ver">✏️ Ad ver</button>
      </header>
      <div className="watools">
        <button onClick={onFindPro}>👩‍⚕️ Real psixoloq</button>
        <button onClick={() => setExForm(exForm ? null : { field: '', goal: '' })}>🧭 Sahəni araşdır</button>
        <label className="check"><input type="checkbox" checked={autoRead} onChange={(e) => { setAutoRead(e.target.checked); localStorage.setItem('medasist.autoread', e.target.checked ? '1' : '0') }} /> Cavabları səslə oxu</label>
      </div>

      {cam === 'consent' && (
        <div className="camconsent" role="dialog" aria-label="Kamera razılığı">
          <h3>📷 Kamera ilə seans</h3>
          <p>{name} danışarkən duruşu, baxışı, əl və üz hərəkətlərini <b>görüb neytral qeyd edəcək</b> və real psixoloq kimi bunu incə sual vermək üçün istifadə edəcək.</p>
          <ul>
            <li>Üz ifadəsindən emosiyanı “oxumaq” elmi cəhətdən etibarlı deyil — ona görə nəticə çıxarılmır, yalnız soruşulur.</li>
            <li>Video yazılmır. Hər mesajda bir kadr təsvir üçün göndərilir və saxlanılmır; söhbətdə yalnız mətn təsviri qalır.</li>
            <li>Kimlik, yaş, görünüş qiymətləndirilmir.</li>
          </ul>
          <label className="check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> Kadrda olan hər kəs razıdır (uşaqlar üçün valideyn razılığı)</label>
          <div className="row"><button className="primary" disabled={!consent} onClick={startCam}>Kameranı aç</button><button onClick={() => setCam('off')}>İmtina</button></div>
        </div>
      )}
      {exForm && (
        <form className="camconsent" onSubmit={async (e) => {
          e.preventDefault(); const f = exForm; setExForm(null); setErr('')
          try { await runExplore(s.messages, f.field.trim(), f.goal.trim()) } catch (er) { setErr((er as Error).message) } finally { setBusy('') }
        }}>
          <h3>🧭 Hansı sahəni araşdırmaq istəyirsiniz?</h3>
          <input aria-label="Sahə" placeholder="məs. qrafik dizayn, tibb, öz biznesim (kafe)" value={exForm.field} onChange={(e) => setExForm({ ...exForm, field: e.target.value })} />
          <input aria-label="Məqsəd" placeholder="Məqsədiniz (məs. qəbuldan əvvəl mənə uyğundurmu?)" value={exForm.goal} onChange={(e) => setExForm({ ...exForm, goal: e.target.value })} />
          <div className="row"><button className="primary" disabled={!exForm.field.trim() || !!busy}>Mənbələri tap</button><button type="button" onClick={() => setExForm(null)}>Bağla</button></div>
        </form>
      )}
      {cam === 'on' && <video ref={videoRef} className="campip" muted playsInline aria-label="Kamera önbaxışı" />}
      <div className="wachat" aria-live="polite">
        <p className="waday">{new Date(s.startedAt).toLocaleDateString('az-AZ')}</p>
        <p className="wanote">🔒 Söhbət şifrəli şəkildə serverdə saxlanılır. {name} lisenziyalı psixoloqu əvəz etmir.</p>
        {s.messages.map((m, i) => (
          <div key={i} className={'wabubble ' + (m.role === 'user' ? 'out' : 'in')}>
            {m.voice && <span className="wavoice">🎤 Səsli mesaj</span>}
            {m.image && <p className="msub">🖼 Şəklin təsviri: {m.image}</p>}
            <p>{m.text}</p>
            {m.nonverbal && <details className="nv"><summary>📷 Görünən davranış</summary><ul>{m.nonverbal.map((c, j) => <li key={j}>{c}</li>)}</ul></details>}
            {m.crisis && !(m.role === 'ai' && s.messages[i - 1]?.crisis === m.crisis) && <CrisisHelp kind={m.crisis} />}
            {m.evidence && <EvidenceBlock ev={m.evidence} onMore={() => onResearch(m.evidence!.question)} />}
            {m.explore && <ExploreCard ex={m.explore} />}
            <span className="watime">{m.role === 'ai' && <button className="waplay" onClick={() => speak(m.text)} aria-label="Səslə oxu">🔊</button>}{hm(m.at)}{m.role === 'user' && ' ✓✓'}</span>
          </div>
        ))}
        {busy && <div className="wabubble in typing"><p>{busy}</p></div>}
        <div ref={endRef} />
      </div>
      {err && <p className="error" role="alert">{err}</p>}

      <div className="wahelp" role="status">{typed && <CrisisHelp kind={typed} />}</div>
      <div className="wabar">
        <label className="waicon" aria-label="Şəkil əlavə et">📎<input type="file" accept="image/png,image/jpeg,image/webp" className="filein" onChange={(e) => addImage(e.target.files?.[0])} /></label>
        <textarea rows={1} aria-label="Mesaj" placeholder={listening ? 'Danışın…' : 'Mesaj yazın'} value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text) } }} />
        {text.trim() && !listening
          ? <button className="wasend" disabled={!!busy} onClick={() => send(text)} aria-label="Göndər">➤</button>
          : <button className={'wasend' + (listening ? ' rec' : '')} disabled={!!busy} onClick={mic} aria-label={listening ? 'Dayandır və göndər' : 'Səsli mesaj'}>{listening ? '⏹' : '🎤'}</button>}
      </div>

      <div className="card">
        <h3>Seansı bitir və paylaş</h3>
        <button className="big" disabled={!!busy || s.messages.length < 3} onClick={finish}>{s.summary ? 'Xülasəni yenilə' : 'Seansı bitir — xülasə hazırla'}</button>
        {s.summary && <SummaryView sm={s.summary} />}
        <label className="check">
          <input type="checkbox" checked={s.shared} onChange={(e) => { const shared = e.target.checked; onChange(s.id, (cur) => ({ ...cur, shared })) }} />
          Real psixoloq FİN kodumu yazanda bu seansı (transkript və xülasə) görə bilsin
        </label>
        <p className="hint">Səs yazısının özü saxlanmır — yalnız mətn transkripti. Şəklin özü saxlanmır — yalnız təsviri.</p>
      </div>
    </section>
  )
}

function EvidenceBlock({ ev, onMore }: { ev: NonNullable<SessionMsg['evidence']>; onMore: () => void }) {
  const [show, setShow] = useState(false)
  return (
    <div className="evblock">
      <p className="msub">📚 {ev.counts.analyzed} məqalə analiz olundu · {ev.counts.withEvidence} məqalədə sübut · {ev.counts.rejectedQuotes} yoxlanılmayan sitat atıldı</p>
      <Incomplete unread={ev.counts.unread} />
      <ul>{ev.claims.slice(0, 6).map((c, i) => <li key={i}>{c.text} <span className="msub">[{c.refs.join(', ')}]</span></li>)}</ul>
      <div className="row">
        <button onClick={() => setShow(!show)}>{show ? 'Mənbələri bağla' : 'Mənbələri aç (sarı = əsas)'}</button>
        <button onClick={onMore}>Tam elmi analiz</button>
      </div>
      {show && ev.articles.map((a) => (
        <ArticleCard key={a.n} open a={{ ...a, id: String(a.n), pmcid: null, journal: '', authors: '', openAccess: false, levelRank: 0, relevant: true } as Article} onToggle={() => {}} />
      ))}
    </div>
  )
}

function SummaryView({ sm }: { sm: SessionSummary }) {
  const block = (t: string, xs: string[]) => xs.length > 0 && <><h4>{t}</h4><ul>{xs.map((x, i) => <li key={i}>{x}</li>)}</ul></>
  return (
    <div className="summarybox">
      <p><b>Müraciət səbəbi:</b> {sm.reason}</p>
      {block('Ailə və ətraf (ana, ata, partnyor, dəstək)', sm.familyContext ?? [])}
      {block('Həyat tarixçəsi', sm.history ?? [])}
      {block('Mövzular', sm.themes)}
      {block('Güclü tərəflər', sm.strengths)}
      {block('Narahatlıqlar', sm.concerns)}
      {block('Razılaşdırılan addımlar', sm.stepsAgreed)}
      {block('Risk işarələri', sm.riskFlags)}
      {block('Psixoloq üçün suallar', sm.questionsForPsychologist)}
    </div>
  )
}

/* ---------- Real psixoloq: FİN ilə baxış ---------- */

export function PsychologistView({ sessions, members, history, psych, pros, grants, onBack, plans, me, onPlan }: {
  sessions: Session[]; members: Member[]; pros: Pro[]; grants: PsychData; history: MedEvent[]; psych: PsychCheck[]; onBack?: () => void
  plans: CarePlan[]; me: { fin: string; role: CarePlan['authorRole']; name?: string }; onPlan: (p: CarePlan) => void
}) {
  const [fin, setFin] = useState('')
  const [q, setQ] = useState('')
  const f = q.trim().toUpperCase()
  // A psychologist must be verified, and needs the patient's own permission for everything except the shared sessions (the doctor's FIN lookup: known gap).
  const isPsy = me.role === 'psixoloq'
  const allowed = isPsy ? isVerifiedPro(pros, me.fin) : !isSuspended(pros, me.fin)
  const shared = sessions.filter((s) => allowed && s.ownerFin === f && s.shared).sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  const member = members.find((m) => m.fin === f && allowed && (!isPsy || hasGrant(grants, m.id, me.fin, 'psychology')))
  const meds = member && (!isPsy || hasGrant(grants, member.id, me.fin, 'medicines')) ? member.meds ?? [] : []
  const events = member ? history.filter((e) => e.memberId === member.id).sort((a, b) => b.date.localeCompare(a.date)) : []
  const checks = member ? psych.filter((c) => c.memberId === member.id).sort((a, b) => b.date.localeCompare(a.date)) : []
  const [openId, setOpenId] = useState<string | null>(null)

  return (
    <section>
      {onBack && <button className="big" onClick={onBack}>← Geri</button>}
      <h2>Psixoloq paneli</h2>
      <div className="card narrow">
        <label htmlFor="psf">Pasiyentin FİN kodu</label>
        <input id="psf" maxLength={7} value={fin} onChange={(e) => setFin(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === 'Enter' && setQ(fin)} />
        <button className="primary big" onClick={() => setQ(fin)}>Göstər</button>
        <p className="hint">Yalnız pasiyentin paylaşmağa razılıq verdiyi seanslar görünür.{isPsy && ' Tibbi tarixçə, əhval sorğuları və müalicə planı yalnız pasiyent sizə giriş verəndə və profiliniz təsdiqli olanda açılır.'}</p>
      </div>
      {q && !shared.length && !member && <p className="error">Bu FİN kodla paylaşılmış məlumat tapılmadı.</p>}

      {member && (
        <div className="card">
          <h3>Həkim qeydləri və tibbi tarixçə — {member.name}</h3>
          {events.length ? <ul className="history">{events.map((e) => <li key={e.id}><span className="tdate">{e.date}</span> {e.text} <span className="msub">({e.by})</span></li>)}</ul> : <p className="msub">Qeyd yoxdur.</p>}
          {meds.length > 0 && <p><b>Dərmanlar:</b> {meds.join(', ')}</p>}
          <h4>Əhval sorğuları (PHQ-4)</h4>
          {checks.length ? <ul>{checks.map((c) => <li key={c.id}>{c.date}: depressiya {phq2(c)}/6, narahatlıq {gad2(c)}/6</li>)}</ul> : <p className="msub">Yoxdur.</p>}
        </div>
      )}

      {shared.length > 0 && <h3>Paylaşılmış seanslar ({shared.length})</h3>}
      {shared.map((s) => (
        <div key={s.id} className="card">
          <p><b>{new Date(s.startedAt).toLocaleString('az-AZ')}</b> {s.profile && <span className="msub">· {s.profile}</span>}</p>
          {s.summary ? <SummaryView sm={s.summary} /> : <p className="msub">Xülasə hazırlanmayıb.</p>}
          <button onClick={() => setOpenId(openId === s.id ? null : s.id)}>{openId === s.id ? 'Transkripti bağla' : 'Tam transkript'}</button>
          {openId === s.id && (
            <div className="chat">
              {s.messages.map((m, i) => (
                <div key={i} className={'bubble ' + m.role}>
                  <span className="who">{m.role === 'user' ? 'Pasiyent' : 'Rəqəmsal psixoloq'}{m.voice ? ' 🎤' : ''}</span>
                  {m.image && <p className="msub">🖼 {m.image}</p>}
                  <p>{m.text}</p>
                  {m.evidence && <p className="msub">📚 Sübut: {m.evidence.counts.withEvidence}/{m.evidence.counts.analyzed} məqalə</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      ))}

      {q && (member || (!isPsy && shared.length > 0)) && <CarePlanPanel patientFin={f} plans={plans.filter((p) => p.patientFin === f)} sessions={shared} me={me} onPlan={onPlan} />}
    </section>
  )
}

/* ---------- Ailə psixoloqu: hər üzv ayrıca seans → ümumi ailə mənzərəsi ---------- */

export function FamilyPsych({ fin, members, sessions, reports, onSave, onBack, onFindPro }: {
  fin: string; members: Member[]; sessions: Session[]; reports: FamilyReport[]
  onSave: (r: FamilyReport) => void; onBack: () => void; onFindPro: () => void
}) {
  // ailə: hesab sahibi + onun əlavə etdiyi üzvlər + onların yaxınları
  const fam = members.filter((m) => m.ownerFin === fin)
  const people = [{ fin, label: 'Siz (hesab sahibi)' }, ...fam.map((m) => ({ fin: m.fin, label: m.name })),
    ...fam.flatMap((m) => (m.contacts ?? []).map((c) => ({ fin: c.fin, label: `${c.name} (${c.relation})` })))]
    .filter((p, i, a) => a.findIndex((x) => x.fin === p.fin) === i)
  const rows = people.map((p) => {
    const own = sessions.filter((s) => s.ownerFin === p.fin)
    const ready = own.filter((s) => s.shared && s.summary)
    return { ...p, total: own.length, ready }
  })
  const withData = rows.filter((r) => r.ready.length)
  const mine = reports.filter((r) => r.ownerFin === fin).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [openArt, setOpenArt] = useState<number | null>(null)
  const last = mine[0]

  const run = async () => {
    setBusy(true); setErr('')
    try {
      const r = await post<Omit<FamilyReport, 'id' | 'ownerFin' | 'createdAt' | 'members'>>('/api/psych/family',
        { members: withData.map((m) => ({ label: m.label, summaries: m.ready.map((s) => s.summary) })) })
      onSave({ ...r, id: uid(), ownerFin: fin, createdAt: now(), members: withData.map((m) => m.label) })
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <section>
      <button className="big" onClick={onBack}>← Geri</button>
      <h2>Ailə psixoloqu</h2>
      <p>Hər ailə üzvü <b>öz FİN kodu ilə daxil olub ayrıca seans</b> keçir (başqası onun söhbətini görmür). Seansı bitirib "paylaş" seçənlərin xülasələri burada birləşir və ailə haqqında fikirlər <b>elmi mənbələrlə</b> yoxlanılır.</p>
      <div className="card">
        <h3>Ailə üzvlərinin seansları</h3>
        <div className="tablewrap" tabIndex={0} role="region" aria-label="Ailə üzvlərinin seansları"><table><thead><tr><th>Üzv</th><th>FİN</th><th>Seans</th><th>Paylaşılıb (xülasə ilə)</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.fin}><td>{r.label}</td><td>{r.fin}</td><td>{r.total}</td><td>{r.ready.length ? <span className="badge ok">{r.ready.length}</span> : <span className="badge warn">yoxdur</span>}</td></tr>)}</tbody></table></div>
        <p className="hint">Üzv seans keçmək üçün çıxıb öz FİN kodu ilə "Ailə üzvü kimi" daxil olur → Psixoloq → seans → "Seansı bitir" → "paylaş".</p>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="primary big" disabled={busy || !withData.length} onClick={run}>
          {busy ? 'Ailə mənzərəsi hazırlanır (30+ məqalə, 1–3 dəq)…' : `Ailə hesabatı hazırla (${withData.length} üzv)`}</button>
      </div>

      {last && (
        <div className="card">
          <h3>Ailə hesabatı · {new Date(last.createdAt).toLocaleDateString('az-AZ')}</h3>
          <p className="msub">Daxil edilən: {last.members.join(', ')}</p>
          <p>{last.overview}</p>
          {last.perMember.length > 0 && <><h4>Hər üzv</h4><ul>{last.perMember.map((p, i) => <li key={i}><b>{p.label}:</b> {p.note}</li>)}</ul></>}
          {last.strengths.length > 0 && <><h4>Ailənin güclü tərəfləri</h4><ul>{last.strengths.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
          <h4>Elmi mənbələrə görə</h4>
          {last.evidenceCounts && <p className="msub">📚 {last.evidenceCounts.analyzed} məqalə analiz olundu · {last.evidenceCounts.withEvidence} məqalədə sübut · {last.evidenceCounts.rejectedQuotes} yoxlanılmayan sitat atıldı</p>}
          <Incomplete unread={last.evidenceCounts?.unread} />
          {last.dynamics.length ? <ul>{last.dynamics.map((d, i) => <li key={i}>{d.text} <span className="msub">[{d.refs.join(', ')}]</span></li>)}</ul> : <p className="msub">Bu ailənin vəziyyəti üzrə yoxlanılmış sübut tapılmadı — fikir deyilmir.</p>}
          {last.steps.length > 0 && <><h4>Ailə üçün addımlar</h4><ul>{last.steps.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
          {(last.articles ?? []).map((a) => (
            <ArticleCard key={a.n} open={openArt === a.n} onToggle={() => setOpenArt(openArt === a.n ? null : a.n)}
              a={{ ...a, id: String(a.n), pmcid: null, journal: '', authors: '', openAccess: false, levelRank: 0, relevant: true } as Article} />
          ))}
          <p className="hint">Bu, ailə terapiyasını əvəz etmir. Real ailə psixoloqu ilə görüş üçün: <button onClick={onFindPro}>Ailə psixoloqu tap</button></p>
        </div>
      )}
    </section>
  )
}

/* ---------- Real mütəxəssisin qərarı: müalicə planı ---------- */

// Sübut əsaslı yanaşmalar (seçim mütəxəssisindir; AI seçmir)
const METHODS = ['KDT (idrak-davranış terapiyası)', 'Ailə terapiyası (sistemli)', 'Valideyn–uşaq qarşılıqlı terapiyası (PCIT)', 'Valideynlik proqramı (ÜST / Triple P və s.)',
  'Travma-fokuslu KDT', 'EMDR', 'Kişilərarası terapiya (IPT)', 'Thinking Healthy (ÜST, doğuşdan sonrakı)', 'Problemin həlli terapiyası', 'Psixoedukasiya',
  'Cüt terapiyası', 'Psixiatr konsultasiyası', 'Həkimə yönləndirmə (fiziki səbəbləri istisna)', 'Müşahidə, təkrar qiymətləndirmə']

function CarePlanPanel({ patientFin, plans, sessions, me, onPlan }: {
  patientFin: string; plans: CarePlan[]; sessions: Session[]; me: { fin: string; role: CarePlan['authorRole']; name?: string }; onPlan: (p: CarePlan) => void
}) {
  const [methods, setMethods] = useState<string[]>([])
  const [other, setOther] = useState('')
  const [frequency, setFrequency] = useState('Həftədə 1 dəfə, 50 dəq')
  const [goals, setGoals] = useState('')
  const [notes, setNotes] = useState('')
  const [seen, setSeen] = useState(false)
  const sorted = [...plans].sort((a, b) => b.date.localeCompare(a.date))
  return (
    <div className="card careplan">
      <h3>Müalicə planı — mütəxəssisin qərarı</h3>
      {sorted.map((p) => (
        <div key={p.id} className="review">
          <p><b>{p.date}</b> · {p.authorName || p.authorFin} ({p.authorRole}) · baxılmış seans: {p.reviewedSessions.length}</p>
          <p><b>Metodlar:</b> {p.methods.join(', ')}</p>
          <p><b>Tezlik:</b> {p.frequency}</p>
          {p.goals && <p><b>Məqsədlər:</b> {p.goals}</p>}
          {p.notes && <p><b>Qeyd:</b> {p.notes}</p>}
        </div>
      ))}
      <p className="hint">Rəqəmsal assistentin qeydləri yalnız məlumatdır. Pasiyentlə necə davam ediləcəyinə <b>siz</b> qərar verirsiniz.</p>
      <label>Metodlar (bir neçəsi seçilə bilər)</label>
      <div className="chips">{METHODS.map((m) => <button key={m} className={'chipbtn' + (methods.includes(m) ? ' on' : '')} onClick={() => setMethods(methods.includes(m) ? methods.filter((x) => x !== m) : [...methods, m])}>{m}</button>)}</div>
      <input aria-label="Başqa metod" placeholder="Başqa metod (istəyə görə)" value={other} onChange={(e) => setOther(e.target.value)} />
      <label htmlFor="cf">Tezlik və müddət</label>
      <input id="cf" value={frequency} onChange={(e) => setFrequency(e.target.value)} />
      <label htmlFor="cg">Məqsədlər</label>
      <textarea id="cg" rows={2} value={goals} onChange={(e) => setGoals(e.target.value)} placeholder="məs. valideynin qışqırmasını azaltmaq; uşaqla gündəlik 10 dəq oyun" />
      <label htmlFor="cn">Klinik qeyd</label>
      <textarea id="cn" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
      <label className="check"><input type="checkbox" checked={seen} onChange={(e) => setSeen(e.target.checked)} /> Assistentin seans qeydlərinə ({sessions.length}) baxdım və pasiyentlə özüm görüşdüm / görüşəcəyəm</label>
      <button className="primary big" disabled={!seen || (!methods.length && !other.trim())} onClick={() => {
        onPlan({ id: uid(), patientFin, authorFin: me.fin, authorRole: me.role, authorName: me.name, date: today(),
          methods: [...methods, ...(other.trim() ? [other.trim()] : [])], frequency: frequency.trim(), goals: goals.trim(), notes: notes.trim(), reviewedSessions: sessions.map((x) => x.id) })
        setMethods([]); setOther(''); setGoals(''); setNotes(''); setSeen(false)
      }}>Planı yadda saxla</button>
    </div>
  )
}

/* ---------- Koç kartı: real mənbələr ---------- */
function ExploreCard({ ex }: { ex: Explore }) {
  const [done, setDone] = useState<number[]>([])
  return (
    <div className="excard">
      {ex.mustKnow.length > 0 && <><h4>Bu sahədə bilməli olduqların</h4><ul>{ex.mustKnow.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
      {ex.weekPlan.length > 0 && <><h4>🗓 7 gün: özünü bu peşədə sına</h4>
        <ol className="week">{ex.weekPlan.map((d) => (
          <li key={d.day}><label className="check"><input type="checkbox" checked={done.includes(d.day)} onChange={() => setDone(done.includes(d.day) ? done.filter((x) => x !== d.day) : [...done, d.day])} /> <b>{d.day}-ci gün:</b> {d.task}</label></li>
        ))}</ol></>}
      <h4>🤝 Real sınaq imkanları (təcrübə, könüllülük, kurslar)</h4>
      {ex.opportunities.length ? <ul>{ex.opportunities.map((o) => <li key={o.url}><a href={o.url} target="_blank" rel="noreferrer">{o.title || o.domain}</a> <span className="msub">({o.domain})</span></li>)}</ul>
        : <p className="msub">{ex.searchFailed ? 'Avtomatik axtarış limiti hazırda dolub — aşağıdakı Google linkləri ilə özünüz baxın.' : 'Avtomatik axtarış uyğun səhifə tapmadı — aşağıdakı Google linklərinə baxın.'}</p>}
      <h4>📖 Pulsuz kitablar (Open Library — qanuni)</h4>
      {ex.books.length ? <ul>{ex.books.map((b) => <li key={b.url}><a href={b.url} target="_blank" rel="noreferrer">{b.title}</a>{b.author && ` — ${b.author}`}{b.year && ` (${b.year})`} <span className="cat">{b.access}</span></li>)}</ul> : <p className="msub">Pulsuz nüsxəsi olan uyğun kitab tapılmadı.</p>}
      <h4>▶️ YouTube-da bax</h4>
      <div className="chips">{ex.youtube.map((y) => <a key={y.url} className="chipbtn" href={y.url} target="_blank" rel="noreferrer">{y.label}</a>)}</div>
      <h4>🔎 Google-da axtar</h4>
      <div className="chips">{ex.google.map((g) => <a key={g.url} className="chipbtn" href={g.url} target="_blank" rel="noreferrer">{g.label}</a>)}</div>
      {ex.reflect.length > 0 && <><h4>Sonra özünə sual ver</h4><ul>{ex.reflect.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
      <p className="msub">Oxuyub-baxandan sonra bura yazın və ya səsli deyin — birlikdə müzakirə edək.</p>
    </div>
  )
}
