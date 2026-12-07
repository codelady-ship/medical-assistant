import { useId, useState } from 'react'
import type { Article, Claim, Result } from './Research'

const decisionLabels = { approved: 'Təsdiqləndi', edited: 'Dəyişdirildi', rejected: 'Rədd edildi' } as const

export interface EvidenceDecision {
  id: string
  reportId: string
  claimId: string
  reviewerFin: string
  decidedAt: string
  section: string
  originalText: string
  sources: Pick<Article, 'title' | 'year' | 'level' | 'pmid' | 'doi'>[]
  decision: keyof typeof decisionLabels
  note: string
}

interface ReviewProps {
  result: Result
  reportId: string
  decisions: EvidenceDecision[]
  onDecide: (decision: Omit<EvidenceDecision, 'id' | 'reportId' | 'reviewerFin' | 'decidedAt'>) => void
  onRef: (ref: number) => void
}

export function EvidenceReview({ result, reportId, decisions, onDecide, onRef }: ReviewProps) {
  const groups = [
    ['Diqqət', result.synthesis.redFlags],
    ['Xülasə', result.synthesis.summary],
    ['Mümkün səbəb istiqamətləri', result.synthesis.causes],
    ['Klinik qeydlər', result.synthesis.considerations],
  ] as const
  const byNumber = new Map(result.articles.map((article) => [article.n, article]))
  const latest = new Map(decisions.filter((item) => item.reportId === reportId).map((item) => [item.claimId, item]))

  return (
    <section className="card">
      <h3>Həkimin sübut yoxlaması</h3>
      <p className="hint">Hər nəticənin mənbəsini açın və qərarınızı qeyd edin. Qərarlar bu brauzerdəki demo tarixçəsində görünür.</p>
      <div className="tablewrap" tabIndex={0} role="region" aria-label="Cədvəl">
        <table>
          <thead><tr><th scope="col">AI nəticəsi</th><th scope="col">Mənbə və sübut səviyyəsi</th><th scope="col">Həkimin qərarı</th></tr></thead>
          <tbody>
            {groups.flatMap(([section, claims]) => claims.map((claim, index) => {
              const claimId = `${section}-${index}`
              const sources = claim.refs.flatMap((ref) => {
                const article = byNumber.get(ref)
                return article?.quotes.length ? [article] : []
              })
              return <ReviewRow key={claimId} claim={claim} sources={sources} section={section} latest={latest.get(claimId)}
                onRef={onRef} onDecide={(decision, note) => onDecide({
                  claimId, section, originalText: claim.text, decision, note,
                  sources: sources.map(({ title, year, level, pmid, doi }) => ({ title, year, level, pmid, doi })),
                })} />
            }))}
          </tbody>
        </table>
      </div>
      {groups.every(([, claims]) => !claims.length) && <p className="hint">Yoxlanacaq nəticə yoxdur.</p>}
    </section>
  )
}

function ReviewRow({ claim, section, sources, latest, onRef, onDecide }: {
  claim: Claim
  section: string
  sources: Article[]
  latest?: EvidenceDecision
  onRef: (ref: number) => void
  onDecide: (decision: EvidenceDecision['decision'], note: string) => void
}) {
  const editId = useId()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')

  return (
    <tr>
      <td><strong>{section}</strong><p>{claim.text}</p></td>
      <td>{sources.length ? sources.map((source) => (
        <p key={source.n}><button onClick={() => onRef(source.n)}>[{source.n}] {source.title}</button>
          <br /><small>{source.year ?? 'Tarix göstərilməyib'} · {source.level}</small></p>
      )) : <small>Yoxlanılmış mənbə yoxdur</small>}</td>
      <td>
        {latest && <p role="status"><strong>{decisionLabels[latest.decision]}</strong>{latest.note && <><br />{latest.note}</>}</p>}
        {editing ? (
          <form onSubmit={(event) => {
            event.preventDefault()
            const note = draft.trim()
            if (!note || note === claim.text.trim()) return
            onDecide('edited', note)
            setEditing(false)
          }}>
            <label htmlFor={editId}>Həkimin düzəlişi</label>
            <textarea id={editId} value={draft} onChange={(event) => setDraft(event.target.value)} rows={3} required />
            <div className="row">
              <button className="primary" disabled={!draft.trim() || draft.trim() === claim.text.trim()}>Saxla</button>
              <button type="button" onClick={() => setEditing(false)}>İmtina et</button>
            </div>
          </form>
        ) : (
          <div className="row">
            <button className="primary" disabled={!sources.length || latest?.decision === 'approved'} onClick={() => onDecide('approved', '')}>Təsdiqlə</button>
            <button onClick={() => { setDraft(latest?.note || claim.text); setEditing(true) }}>Dəyiş</button>
            <button disabled={latest?.decision === 'rejected'} onClick={() => onDecide('rejected', '')}>Rədd et</button>
          </div>
        )}
      </td>
    </tr>
  )
}

export function EvidenceDecisionHistory({ decisions }: { decisions: EvidenceDecision[] }) {
  if (!decisions.length) return null
  return (
    <details className="card">
      <summary>Həkim qərarlarının tarixçəsi ({decisions.length})</summary>
      <ol>
        {decisions.slice().reverse().map((item) => (
          <li key={item.id}>
            <strong>{decisionLabels[item.decision]}</strong>
            <p>{item.originalText}</p>
            {item.note && <p>{item.note}</p>}
            {item.sources.length > 0 && (
              <ul>{item.sources.map((source, index) => (
                <li key={index}>
                  {source.pmid ? <a href={`https://pubmed.ncbi.nlm.nih.gov/${source.pmid}/`} target="_blank" rel="noreferrer">{source.title}</a>
                    : source.doi ? <a href={`https://doi.org/${source.doi}`} target="_blank" rel="noreferrer">{source.title}</a> : source.title}
                  {' · '}{source.year ?? 'Tarix göstərilməyib'}{' · '}{source.level}
                </li>
              ))}</ul>
            )}
            <p className="hint">{new Date(item.decidedAt).toLocaleString('az-AZ')} · Həkim FİN-i {item.reviewerFin}</p>
          </li>
        ))}
      </ol>
    </details>
  )
}
