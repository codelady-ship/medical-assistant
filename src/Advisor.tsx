import { useState } from 'react'

interface Msg { role: 'user' | 'ai'; text: string }

// Təcili sözlər — AI-dan ƏVVƏL dərhal 103 xəbərdarlığı göstərilir
const URGENT = /qanaxma|qan gəl|huşsuz|huşunu|nəfəs ala bilmir|nəfəs darlığı|qıcolma|sinə ağrı|ürək ağrı|boğulur|intihar|özümü öldür|yaşamaq istəmir|zərər ver/i

const SUGGEST = [
  'Hamiləlikdə baş ağrısı nə vaxt təhlükəlidir?',
  'Doğuşdan sonra özümü çox kədərli hiss edirəm, bu normaldır?',
  'Körpə yaxşı əmmir, nə etməliyəm?',
  'Dializ xəstəsi nə qədər maye içə bilər?',
]

export default function Advisor({ hasSub, onPlans, onBack }: { hasSub: boolean; onPlans: () => void; onBack: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const urgent = msgs.some((m) => m.role === 'user' && URGENT.test(m.text))

  if (!hasSub) {
    return (
      <section className="card narrow">
        <button className="big" onClick={onBack}>← Geri</button>
        <h2>AI məsləhətçi</h2>
        <p>Həkim və psixoloq yanaşması ilə 24 saat sual verin. Bu xidmət ailə abunəsinə daxildir.</p>
        <button className="primary big" onClick={onPlans}>Abunə ol</button>
      </section>
    )
  }

  const send = async (q: string) => {
    q = q.trim()
    if (!q || busy) return
    const next: Msg[] = [...msgs, { role: 'user', text: q }]
    setMsgs(next); setText(''); setBusy(true); setErr('')
    try {
      const r = await fetch('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: next }) })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Xəta')
      setMsgs([...next, { role: 'ai', text: d.answer }])
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Xəta baş verdi')
    } finally { setBusy(false) }
  }

  return (
    <section>
      <button className="big" onClick={onBack}>← Geri</button>
      <h2>AI məsləhətçi</h2>
      <p className="hint">Həkim və psixoloq yanaşması, ÜST/NHS mənbələri əsasında. Diaqnoz qoymur, həkimi əvəz etmir.</p>

      {urgent && (
        <div className="alertbox danger" role="alert">
          <h3>Bu təcili ola bilər — dərhal 103-ə zəng edin</h3>
          <a className="callbtn" href="tel:103">📞 103-ə zəng et</a>
        </div>
      )}

      {msgs.length === 0 && (
        <div className="opts">
          {SUGGEST.map((s) => <button key={s} onClick={() => send(s)}>{s}</button>)}
        </div>
      )}

      <div className="chat" aria-live="polite">
        {msgs.map((m, i) => (
          <div key={i} className={'bubble ' + m.role}>
            <span className="who">{m.role === 'user' ? 'Siz' : 'Köməkçi'}</span>
            <p>{m.text}</p>
          </div>
        ))}
        {busy && <p className="hint">Köməkçi yazır…</p>}
      </div>
      {err && <p className="error" role="alert">{err}</p>}

      <label htmlFor="q">Sualınızı yazın</label>
      <textarea id="q" rows={3} value={text} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text) } }} />
      <button className="primary big" disabled={busy || !text.trim()} onClick={() => send(text)}>Soruş</button>
    </section>
  )
}
