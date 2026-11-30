import { useEffect, useRef, useState } from 'react'
import type { MedEvent, Member, PsychCheck, Session, SessionMsg, SessionSummary } from './types'
import { ArticleCard, type Article, type Result } from './Research'
import { uid } from './store'
import { gad2, phq2 } from './rules'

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

export function PsychSessions({ fin, sessions, onSave, onResearch, onBack }: {
  fin: string; sessions: Session[]; onSave: (s: Session) => void; onResearch: (q: string) => void; onBack: () => void
}) {
  const [openId, setOpenId] = useState<string | null>(null)
  const [profile, setProfile] = useState('')
  const mine = sessions.filter((s) => s.ownerFin === fin).sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  const open = mine.find((s) => s.id === openId)
  if (open) return <SessionView s={open} onSave={onSave} onResearch={onResearch} onBack={() => setOpenId(null)} />

  return (
    <section>
      <button className="big" onClick={onBack}>← Geri</button>
      <h2>Rəqəmsal psixoloq</h2>
      <p>Fikirlərinizi yazın və ya <b>səslə danışın</b>. Psixoloq suallar verir, uşağa və ya sizə təsir haqqında fikirləri <b>elmi mənbələrə</b> əsaslanaraq deyir. Seans qeydləri saxlanılır; istəsəniz real psixoloqla paylaşa bilərsiniz.</p>
      <div className="card">
        <label htmlFor="pf">Özünüz haqqında qısa (istəyə görə)</label>
        <input id="pf" value={profile} onChange={(e) => setProfile(e.target.value)} placeholder="Məs.: yeni ana, körpə 8 aylıq; ilk dəfə valideynəm" />
        <button className="primary big" onClick={() => {
          const s: Session = { id: uid(), ownerFin: fin, startedAt: now(), profile: profile.trim(), shared: false,
            messages: [{ role: 'ai', at: now(), text: 'Salam. Mən rəqəmsal psixoloqam — lisenziyalı psixoloqu əvəz etmirəm, amma sizi dinləyib sübut əsaslı dəstək verə bilərəm. Bu gün nə haqqında danışmaq istərdiniz?' }] }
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

function SessionView({ s, onSave, onResearch, onBack }: { s: Session; onSave: (s: Session) => void; onResearch: (q: string) => void; onBack: () => void }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [listening, setListening] = useState(false)
  const [autoRead, setAutoRead] = useState(() => localStorage.getItem('medasist.autoread') === '1')
  const recRef = useRef<SR | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [s.messages.length, busy])

  const save = (messages: SessionMsg[], extra: Partial<Session> = {}) => onSave({ ...s, messages, ...extra })

  const ask = async (messages: SessionMsg[], evidence?: string) => {
    const d = await post<{ reply: string; evidenceQuestion: string | null; crisis: 'child' | 'self' | null }>('/api/psych/turn',
      { messages: messages.map((m) => ({ role: m.role, text: m.image ? `${m.text}\n[Şəklin təsviri: ${m.image}]` : m.text })), profile: s.profile, evidence })
    return d
  }

  const send = async (q: string, opts: { voice?: boolean; image?: string } = {}) => {
    q = q.trim()
    if ((!q && !opts.image) || busy) return
    let msgs: SessionMsg[] = [...s.messages, { role: 'user', text: q || 'Şəkil əlavə etdim', at: now(), ...opts }]
    save(msgs); setText(''); setErr('')
    try {
      setBusy('Psixoloq düşünür…')
      const d = await ask(msgs)
      msgs = [...msgs, { role: 'ai', text: d.reply, at: now(), crisis: d.crisis ?? undefined }]
      save(msgs)
      if (autoRead) speak(d.reply)
      if (d.evidenceQuestion) {
        setBusy('Elmi mənbələr yoxlanılır (30+ məqalə, 1–3 dəqiqə)…')
        const r = await post<Result>('/api/evidence/analyze', { problem: d.evidenceQuestion, context: s.profile })
        const claims = [...r.synthesis.redFlags, ...r.synthesis.summary, ...r.synthesis.causes, ...r.synthesis.considerations]
        const cited = new Set(claims.flatMap((c) => c.refs))
        const evText = claims.map((c) => `- ${c.text} [${c.refs.join(', ')}]`).join('\n') || 'Bu sual üzrə yoxlanılmış sübut tapılmadı.'
        setBusy('Psixoloq sübutu izah edir…')
        const d2 = await ask(msgs, evText)
        msgs = [...msgs, {
          role: 'ai', text: d2.reply, at: now(), crisis: d2.crisis ?? undefined,
          evidence: {
            question: d.evidenceQuestion, claims, counts: r.counts,
            articles: r.articles.filter((a) => cited.has(a.n)).map((a) => ({ n: a.n, title: a.title, year: a.year, level: a.level, quotes: a.quotes, pmid: a.pmid, doi: a.doi, abstract: a.abstract, finding: a.finding })),
          },
        }]
        save(msgs)
        if (autoRead) speak(d2.reply)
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
    try { save(s.messages, { summary: await post<SessionSummary>('/api/psych/summary', { messages: s.messages }) }) }
    catch (e) { setErr((e as Error).message) } finally { setBusy('') }
  }

  return (
    <section>
      <button className="big" onClick={onBack}>← Seanslar</button>
      <h2>Seans · {new Date(s.startedAt).toLocaleDateString('az-AZ')}</h2>
      <div className="row">
        <label className="check"><input type="checkbox" checked={autoRead} onChange={(e) => { setAutoRead(e.target.checked); localStorage.setItem('medasist.autoread', e.target.checked ? '1' : '0') }} /> Cavabları səslə oxu</label>
      </div>

      <div className="chat" aria-live="polite">
        {s.messages.map((m, i) => (
          <div key={i} className={'bubble ' + m.role}>
            <span className="who">{m.role === 'user' ? `Siz${m.voice ? ' 🎤' : ''}` : 'Psixoloq'} · {new Date(m.at).toLocaleTimeString('az-AZ', { hour: '2-digit', minute: '2-digit' })}</span>
            {m.image && <p className="msub">🖼 Şəklin təsviri: {m.image}</p>}
            <p>{m.text}</p>
            {m.crisis && (
              <div className="alertbox danger">
                {m.crisis === 'child'
                  ? <><b>Uşağın təhlükəsizliyi birinci:</b> <a className="callbtn" href="tel:116111">📞 116 111</a> Uşaq Qaynar Xətti (24 saat) · təcili: <a href="tel:102">102</a> / <a href="tel:103">103</a></>
                  : <><b>Tək qalmayın.</b> <a className="callbtn" href="tel:103">📞 103</a> və yaxın birinə deyin.</>}
              </div>
            )}
            {m.evidence && <EvidenceBlock ev={m.evidence} onMore={() => onResearch(m.evidence!.question)} />}
            {m.role === 'ai' && <button className="speak" onClick={() => speak(m.text)} aria-label="Səslə oxu">🔊 Dinlə</button>}
          </div>
        ))}
        {busy && <p className="hint">{busy}</p>}
        <div ref={endRef} />
      </div>
      {err && <p className="error" role="alert">{err}</p>}

      <label htmlFor="pt">Yazın və ya mikrofonla danışın</label>
      <textarea id="pt" rows={3} value={text} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text) } }} />
      <div className="row">
        <button className={'big mic' + (listening ? ' on' : '')} onClick={mic} disabled={!!busy}>{listening ? '⏹ Dayandır' : '🎤 Danış'}</button>
        <button className="primary big" disabled={!!busy || !text.trim()} onClick={() => send(text)}>Göndər</button>
        <label className="big filebtn">🖼 Şəkil<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => addImage(e.target.files?.[0])} /></label>
      </div>

      <div className="card">
        <h3>Seansı bitir və paylaş</h3>
        <button className="big" disabled={!!busy || s.messages.length < 3} onClick={finish}>{s.summary ? 'Xülasəni yenilə' : 'Seansı bitir — xülasə hazırla'}</button>
        {s.summary && <SummaryView sm={s.summary} />}
        <label className="check">
          <input type="checkbox" checked={s.shared} onChange={(e) => save(s.messages, { shared: e.target.checked })} />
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

export function PsychologistView({ sessions, members, history, psych, onBack }: {
  sessions: Session[]; members: Member[]; history: MedEvent[]; psych: PsychCheck[]; onBack?: () => void
}) {
  const [fin, setFin] = useState('')
  const [q, setQ] = useState('')
  const f = q.trim().toUpperCase()
  const shared = sessions.filter((s) => s.ownerFin === f && s.shared).sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  const member = members.find((m) => m.fin === f)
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
        <p className="hint">Yalnız pasiyentin paylaşmağa razılıq verdiyi seanslar görünür.</p>
      </div>
      {q && !shared.length && !member && <p className="error">Bu FİN kodla paylaşılmış məlumat tapılmadı.</p>}

      {member && (
        <div className="card">
          <h3>Həkim qeydləri və tibbi tarixçə — {member.name}</h3>
          {events.length ? <ul className="history">{events.map((e) => <li key={e.id}><span className="tdate">{e.date}</span> {e.text} <span className="msub">({e.by})</span></li>)}</ul> : <p className="msub">Qeyd yoxdur.</p>}
          {(member.meds?.length ?? 0) > 0 && <p><b>Dərmanlar:</b> {member.meds!.join(', ')}</p>}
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
    </section>
  )
}
