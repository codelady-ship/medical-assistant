import { useState } from 'react'
import { EvidenceDecisionHistory, EvidenceReview, type EvidenceDecision } from './EvidenceReview'
import { readEvidenceFile, type EvidenceFile } from './evidenceFiles'
import { useI18n } from './i18n/I18n'

/* Server cavabının tipləri (server/evidence.mjs) */
export interface Article {
  n: number; id: string; pmid: string | null; pmcid: string | null; doi: string | null
  title: string; journal: string; year: number | null; authors: string; openAccess: boolean
  level: string; levelRank: number; abstract: string; quotes: string[]; finding: string; relevant: boolean
  /** the AI call for this article failed: it was not read, which is not the same as "no evidence" */
  unread?: boolean
}
export interface Claim { text: string; refs: number[] }
interface Cause extends Claim { category: string; checks: string }
export interface Result {
  query: string; totalHits: number
  incomplete?: boolean
  counts: { analyzed: number; unread?: number; withEvidence: number; rejectedQuotes: number }
  articles: Article[]
  synthesis: { summary: Claim[]; causes: Cause[]; considerations: Claim[]; redFlags: Claim[]; gaps: string[] }
}
interface Question { id: string; text: string; options: string[] }
async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const d = await r.json().catch(() => ({ error: 'Server cavab vermədi' }))
  if (!r.ok) throw new Error(d.error || 'Xəta')
  return d as T
}

function fileToText(f: EvidenceFile): string {
  if (f.kind === 'image') return `Şəkildə görünən (təsvir, diaqnoz deyil): ${f.observations.join('; ')}${f.location ? `. Yer: ${f.location}` : ''}`
  return `Sənəd (${f.date || 'tarix yoxdur'}): ` + f.items.map((i) => `${i.name} ${i.value} ${i.unit}${i.ref ? ` (norma ${i.ref})` : ''}`).join('; ')
}

export default function Research({ onBack, initialProblem = '', initialContext = '', clinician }: {
  onBack: () => void
  initialProblem?: string
  initialContext?: string
  clinician?: {
    decisions: EvidenceDecision[]
    onDecide: (decision: Omit<EvidenceDecision, 'id' | 'reviewerFin' | 'decidedAt'>) => void
  }
}) {
  const [step, setStep] = useState<'input' | 'questions' | 'loading' | 'result'>('input')
  const [problem, setProblem] = useState(initialProblem)
  const [context, setContext] = useState(initialContext)
  const [file, setFile] = useState<EvidenceFile | null>(null)
  const [fileOk, setFileOk] = useState(false)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [qs, setQs] = useState<Question[]>([])
  const [ans, setAns] = useState<Record<string, string>>({})
  const [res, setRes] = useState<Result | null>(null)
  const [reportId, setReportId] = useState('')
  const [open, setOpen] = useState<number | null>(null)

  const fullContext = [context, file && fileOk ? fileToText(file) : ''].filter(Boolean).join('\n')

  const upload = async (f?: File) => {
    if (!f) return
    if (f.size > 8_000_000) return setErr('Fayl 8 MB-dan böyük olmamalıdır')
    setErr(''); setBusy('Fayl oxunur…'); setFile(null); setFileOk(false)
    try { setFile(await readEvidenceFile(f)) }
    catch (e) { setErr((e as Error).message) } finally { setBusy('') }
  }

  const getQuestions = async () => {
    if (!problem.trim()) return setErr('Problemi və ya simptomları yazın')
    setErr(''); setBusy('Dəqiqləşdirici suallar hazırlanır…')
    try {
      const d = await post<{ questions: Question[] }>('/api/evidence/questions', { problem, context: fullContext })
      setQs(d.questions); setAns({}); setStep('questions')
    } catch (e) { setErr((e as Error).message) } finally { setBusy('') }
  }

  const run = async () => {
    setErr(''); setStep('loading')
    try {
      const answers = qs.map((q) => ({ question: q.text, answer: ans[q.id] || '' }))
      setRes(await post<Result>('/api/evidence/analyze', { problem, context: fullContext, answers }))
      setReportId(crypto.randomUUID())
      setOpen(null)
      setStep('result')
    } catch (e) { setErr((e as Error).message); setStep('questions') }
  }

  return (
    <section>
      <button className="big" onClick={onBack}>← Geri</button>
      <h2>Elmi analiz</h2>
      <p className="hint">Hər nəticə PubMed/Europe PMC məqalələrindəki <b>hərfi sitatlara</b> əsaslanır. Sitat məqalədə sözbəsöz tapılmasa, sistem onu atır.</p>
      {clinician && <EvidenceDecisionHistory decisions={clinician.decisions} />}

      {step === 'input' && (
        <div className="card">
          <label htmlFor="pr">Problem və ya simptomlar</label>
          <textarea id="pr" rows={3} value={problem} onChange={(e) => setProblem(e.target.value)}
            placeholder="Məs.: Üzdə sızanaqlar çıxıb. Stressdən, hormonal, yoxsa allergik ola bilər?" />
          <label htmlFor="cx">Əlavə məlumat (analizlər, dərmanlar, xroniki xəstəliklər)</label>
          <textarea id="cx" rows={3} value={context} onChange={(e) => setContext(e.target.value)} />
          <label htmlFor="fl">Şəkil və ya PDF (analiz cavabı, epikriz)</label>
          <input id="fl" type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={(e) => upload(e.target.files?.[0])} />
          {file && <FileReview f={file} ok={fileOk} onOk={() => setFileOk(true)} onDrop={() => { setFile(null); setFileOk(false) }} />}
          <p className="hint">Məxfilik: ad, soyad və FİN yazmayın — axtarışa yalnız klinik məlumat gedir.</p>
          {err && <p className="error" role="alert">{err}</p>}
          {busy ? <p className="hint">{busy}</p> : <button className="primary big" onClick={getQuestions}>Davam et</button>}
        </div>
      )}

      {step === 'questions' && (
        <div className="card">
          <h3>Dəqiq mənbə tapmaq üçün bir neçə sual</h3>
          {qs.map((q) => (
            <fieldset key={q.id} className="psyq">
              <legend>{q.text}</legend>
              {q.options.length > 0 && (
                <div className="opts">
                  {q.options.map((o) => (
                    <button key={o} className={ans[q.id] === o ? 'primary' : ''} aria-pressed={ans[q.id] === o}
                      onClick={() => setAns({ ...ans, [q.id]: o })}>{o}</button>
                  ))}
                </div>
              )}
              <input aria-label={`${q.text} — öz cavabınız`} placeholder="və ya özünüz yazın"
                value={q.options.includes(ans[q.id]) ? '' : ans[q.id] || ''} onChange={(e) => setAns({ ...ans, [q.id]: e.target.value })} />
            </fieldset>
          ))}
          {err && <p className="error" role="alert">{err}</p>}
          <div className="row">
            <button className="primary big" onClick={run}>Araşdır (30+ məqalə)</button>
            <button className="big" onClick={() => setStep('input')}>Geri</button>
          </div>
        </div>
      )}

      {step === 'loading' && (
        <div className="card loading" role="status">
          <h3>Araşdırılır… (1–3 dəqiqə)</h3>
          <ol>
            <li>Elmi bazada axtarış (Europe PMC: PubMed + PMC)</li>
            <li>30–40 məqalənin abstraktı oxunur</li>
            <li>Hər məqalədən hərfi sitatlar seçilir və yoxlanılır</li>
            <li>Yalnız sübutlu nəticə yazılır</li>
          </ol>
        </div>
      )}

      {step === 'result' && res && (
        <>
          <div className="row stats">
            <span className="badge ok">{res.counts.analyzed} məqalə analiz olundu</span>
            <span className="badge ok">{res.counts.withEvidence} məqalədə sübut</span>
            <span className="badge warn">{res.counts.rejectedQuotes} yoxlanılmayan sitat atıldı</span>
            <span className="msub">Bazada cəmi {res.totalHits.toLocaleString()} uyğun nəticə</span>
          </div>

          <Incomplete unread={res.counts.unread} />

          {res.synthesis.redFlags.length > 0 && (
            <div className="card section-danger">
              <h3>Diqqət</h3>
              <Claims items={res.synthesis.redFlags} onRef={setOpen} />
            </div>
          )}
          <div className="card">
            <h3>Xülasə</h3>
            <Claims items={res.synthesis.summary} onRef={setOpen} />
          </div>
          {res.synthesis.causes.length > 0 && (
            <div className="card">
              <h3>Mümkün səbəb istiqamətləri</h3>
              {res.synthesis.causes.map((c, i) => (
                <div key={i} className="cause">
                  <span className={'cat cat-' + c.category}>{c.category}</span>
                  <p>{c.text} <Refs refs={c.refs} onRef={setOpen} /></p>
                  {c.checks && <p className="msub">Həkim nəzərdən keçirə bilər: {c.checks}</p>}
                </div>
              ))}
            </div>
          )}
          {res.synthesis.considerations.length > 0 && (
            <div className="card"><h3>Klinik qeydlər</h3><Claims items={res.synthesis.considerations} onRef={setOpen} /></div>
          )}
          {res.synthesis.gaps.length > 0 && (
            <div className="card"><h3>Sübut olmayan / çatışmayan məlumat</h3><ul>{res.synthesis.gaps.map((g, i) => <li key={i}>{g}</li>)}</ul></div>
          )}

          {clinician && (
            <EvidenceReview key={reportId} result={res} reportId={reportId} decisions={clinician.decisions}
              onDecide={(item) => clinician.onDecide({ ...item, reportId })} onRef={(ref) => openReference(ref, setOpen)} />
          )}

          <h3>Mənbələr ({res.articles.length}) — sübut səviyyəsinə görə</h3>
          <div className="list">
            {res.articles.map((a) => <ArticleCard key={a.n} a={a} open={open === a.n} onToggle={() => setOpen(open === a.n ? null : a.n)} />)}
          </div>
          <p className="hint">Axtarış sorğusu: <code>{res.query}</code></p>
          <p className="hint">Bu hesabat klinik qərar dəstəyidir; diaqnoz və müalicə qərarı həkimindir.</p>
          <button className="big" onClick={() => { setStep('input'); setRes(null) }}>Yeni analiz</button>
        </>
      )}
    </section>
  )
}

function FileReview({ f, ok, onOk, onDrop }: { f: EvidenceFile; ok: boolean; onOk: () => void; onDrop: () => void }) {
  return (
    <div className="filereview">
      <b>{f.kind === 'image' ? 'Şəkildə görünənlər (diaqnoz deyil)' : 'Sənəddən oxunan göstəricilər'}</b>
      {f.kind === 'image' ? (
        <>
          <ul>{f.observations.map((o, i) => <li key={i}>{o}</li>)}</ul>
          {!f.qualityOk && <p className="error">Şəkil keyfiyyəti zəifdir: {f.note}</p>}
        </>
      ) : (
        <div className="tablewrap" tabIndex={0} role="region" aria-label="Göstəricilər"><table><thead><tr><th>Göstərici</th><th>Nəticə</th><th>Vahid</th><th>Norma</th></tr></thead>
          <tbody>{f.items.map((x, i) => <tr key={i}><td>{x.name}</td><td>{x.value}</td><td>{x.unit}</td><td>{x.ref}</td></tr>)}</tbody></table></div>
      )}
      {ok ? <p>✓ Təsdiqləndi, analizə əlavə olunacaq.</p> : (
        <div className="row">
          <button className="primary" onClick={onOk}>Düzdür, əlavə et</button>
          <button onClick={onDrop}>Səhvdir, atın</button>
        </div>
      )}
    </div>
  )
}

function openReference(n: number, onRef: (n: number) => void) {
  onRef(n)
  setTimeout(() => document.getElementById('art-' + n)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
}

function Refs({ refs, onRef }: { refs: number[]; onRef: (n: number) => void }) {
  return <>{refs.map((n) => (
    <button key={n} className="ref" onClick={() => openReference(n, onRef)}
      aria-label={`Mənbə ${n}`}>[{n}]</button>
  ))}</>
}

export function Claims({ items, onRef }: { items: Claim[]; onRef: (n: number) => void }) {
  if (!items.length) return <p className="msub">Sübutla dəstəklənən nəticə yoxdur.</p>
  return <ul>{items.map((c, i) => <li key={i}>{c.text} <Refs refs={c.refs} onRef={onRef} /></li>)}</ul>
}

/** Abstraktda sübut cümlələri sarı markerlə */
export function Highlighted({ text, quotes }: { text: string; quotes: string[] }) {
  const parts: { t: string; m: boolean }[] = []
  let rest = text
  while (rest) {
    let best = -1, q = ''
    for (const x of quotes) { const i = rest.indexOf(x); if (i !== -1 && (best === -1 || i < best)) { best = i; q = x } }
    if (best === -1) { parts.push({ t: rest, m: false }); break }
    if (best > 0) parts.push({ t: rest.slice(0, best), m: false })
    parts.push({ t: q, m: true })
    rest = rest.slice(best + q.length)
  }
  return <p className="abstract">{parts.map((p, i) => p.m ? <mark key={i}>{p.t}</mark> : <span key={i}>{p.t}</span>)}</p>
}

/** Some articles could not be read (e.g. the AI limit): the result must not look complete. */
export function Incomplete({ unread }: { unread?: number }) {
  const { t, lang } = useI18n()
  return unread ? <p className="alertbox warn" role="status" lang={lang}>{t('ev.incomplete', { n: unread })}</p> : null
}

export function ArticleCard({ a, open, onToggle }: { a: Article; open: boolean; onToggle: () => void }) {
  const { t, lang } = useI18n()
  const has = a.quotes.length > 0
  return (
    <div id={'art-' + a.n} className={'card article' + (has ? ' has' : '')}>
      <div className="arthead">
        <span className="artn">[{a.n}]</span>
        <span className={'lvl lvl' + Math.min(a.levelRank, 8)}>{a.level}</span>
        <span className="msub">{a.year} · {a.journal}</span>
      </div>
      <b>{a.title}</b>
      <p className="msub">{a.authors}</p>
      {has ? <p className="finding">→ {a.finding}</p> : a.unread ? <p className="msub" lang={lang}>{t('ev.unread')}</p> : <p className="msub">Bu suala birbaşa sübut tapılmadı.</p>}
      <div className="row">
        <button onClick={onToggle}>{open ? 'Bağla' : has ? 'Mənbəni aç (sarı = əsas)' : 'Abstraktı oxu'}</button>
        {a.pmid && <a className="extlink" href={`https://pubmed.ncbi.nlm.nih.gov/${a.pmid}/`} target="_blank" rel="noreferrer">PubMed</a>}
        {a.pmcid && <a className="extlink" href={`https://europepmc.org/article/PMC/${a.pmcid}`} target="_blank" rel="noreferrer">Tam mətn (pulsuz)</a>}
        {a.doi && <a className="extlink" href={`https://doi.org/${a.doi}`} target="_blank" rel="noreferrer">DOI</a>}
      </div>
      {open && <Highlighted text={a.abstract} quotes={a.quotes} />}
    </div>
  )
}
