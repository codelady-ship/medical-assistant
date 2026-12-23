import { useI18n } from './i18n/I18n'
import { typed } from './i18n/inner'
import { useState } from 'react'
import type { DialysisReading, MedEvent, Member } from './types'
import { Highlighted } from './Research'
import { hasMed, removeMed, validEventDate } from './memberData'
import { today, uid } from './store'

/* ---------- Tibbi tarixçə + hazırkı dərmanlar ---------- */

export function History({ member, events, canEdit, isDoctor, onAdd, onRemove, onMeds }: {
  member: Member; events: MedEvent[]; canEdit: boolean; isDoctor: boolean
  onAdd: (e: MedEvent) => void; onRemove: (id: string) => void; onMeds: (m: string[]) => void
}) {
  const { lang, tx } = useI18n()
  const [f, setF] = useState({ date: '', text: '', organ: '' })
  const [med, setMed] = useState('')
  const [dateErr, setDateErr] = useState(false)
  const [medErr, setMedErr] = useState(false)
  const sorted = [...events].sort((a, b) => b.date.localeCompare(a.date))
  const meds = member.meds ?? []
  return (
    <div className="card">
      <h3>{tx('Tibbi tarixçə (keçmiş xəstəliklər, müalicələr)')}</h3>
      <p className="hint">{tx('Pasiyent həkimə deməsə də, burada yazılan hər şey resept yoxlamasında nəzərə alınır.')}</p>
      {sorted.length === 0 ? <p className="msub">{tx('Qeyd yoxdur.')}</p> : (
        <ul className="history">
          {sorted.map((e) => (
            <li key={e.id}>
              <span className="tdate">{e.date}</span> {typed(lang, e.text)}
              {e.organ && <span className="cat">{typed(lang, e.organ)}</span>} <span className="msub">({tx(e.by)})</span>
              {(canEdit || isDoctor) && <button onClick={() => onRemove(e.id)}>{tx('Sil')}</button>}
            </li>
          ))}
        </ul>
      )}
      {(canEdit || isDoctor) && (
        <div className="grid">
          <div><label htmlFor="hd">{tx('Tarix (il-ay)')}</label><input id="hd" placeholder="2025-03" value={f.date} aria-invalid={dateErr || undefined} aria-describedby={dateErr ? 'hd-err' : undefined} onChange={(e) => { setF({ ...f, date: e.target.value }); setDateErr(false) }} />
            {dateErr && <p className="error" id="hd-err" role="alert">{tx('Tarixi il-ay kimi yazın (məs. 2025-03); gələcək tarix olmaz')}</p>}</div>
          <div><label htmlFor="ht">{tx('Nə olub')}</label><input id="ht" placeholder={tx('Mədə xorası, müalicə alıb')} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /></div>
          <div><label htmlFor="ho">{tx('Orqan (istəyə görə)')}</label><input id="ho" placeholder={tx('mədə')} value={f.organ} onChange={(e) => setF({ ...f, organ: e.target.value })} /></div>
          <div className="alignend">
            <button className="primary big" disabled={!f.date.trim() || !f.text.trim()} onClick={() => {
              if (!validEventDate(f.date.trim(), today())) return setDateErr(true)
              onAdd({ id: uid(), memberId: member.id, date: f.date.trim(), text: f.text.trim(), organ: f.organ.trim() || undefined, by: isDoctor ? 'həkim' : 'özü' })
              setF({ date: '', text: '', organ: '' })
            }}>{tx('+ Əlavə et')}</button>
          </div>
        </div>
      )}

      <h4>{tx('Hazırda qəbul etdiyi dərmanlar')}</h4>
      {meds.length === 0 ? <p className="msub">{tx('Yoxdur.')}</p> : (
        <div className="row">{meds.map((m, i) => (
          <span key={i} className="chip">{m}{(canEdit || isDoctor) && <button aria-label={tx('{name} sil', { name: m })} onClick={() => onMeds(removeMed(meds, i))}>×</button>}</span>
        ))}</div>
      )}
      {(canEdit || isDoctor) && (
        <div className="row">
          <input aria-label={tx('Dərman adı')} placeholder={tx('Dərman adı')} value={med} aria-invalid={medErr || undefined} aria-describedby={medErr ? 'med-err' : undefined} onChange={(e) => { setMed(e.target.value); setMedErr(false) }} />
          <button disabled={!med.trim()} onClick={() => { if (hasMed(meds, med)) return setMedErr(true); onMeds([...meds, med.trim()]); setMed('') }}>{tx('+ Dərman')}</button>
          {medErr && <p className="error" id="med-err" role="alert">{tx('Bu dərman artıq siyahıdadır')}</p>}
        </div>
      )}
    </div>
  )
}

/* ---------- Resept yoxlaması (həkim) ---------- */

interface Reminder { severity: 'yüksək' | 'orta'; organ: string; text: string; check: string; history: string; quote: string; section: string; sectionText: string; url: string | null }
interface RxResult { drug: string; ingredients: string[]; cls: string; verified: boolean; incomplete?: string | null; reminders: Reminder[]; sources: { name: string; url: string | null }[] }

/** "Tapılmadı" yalnız tam aparılmış yoxlamada yazılır; qalan hallarda həkim əl ilə yoxlamalı olduğunu görür. */
export function RxStatus({ r }: { r: Pick<RxResult, 'verified' | 'incomplete' | 'reminders'> }) {
  if (!r.verified) return <p className="error" role="alert">Rəsmi təlimat tapılmadı — maddəni əl ilə yoxlayın. Bu dərman üçün xatırlatma yoxdur.</p>
  if (r.incomplete) return <p className="error" role="alert">⚠ Yoxlama tam deyil — əl ilə yoxlayın və ya yenidən cəhd edin. {r.incomplete}</p>
  return r.reminders.length === 0 ? <p>✓ Yoxlanılan məlumatlarda uyğunsuzluq tapılmadı. Bu, dərmanın təhlükəsiz olması demək deyil — qərar həkimindir.</p> : null
}

export function RxCheck({ member, events, readings }: { member: Member; events: MedEvent[]; readings: DialysisReading[] }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [res, setRes] = useState<RxResult[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)

  const run = async () => {
    const drugs = text.split(/\n|,/).map((s) => s.trim()).filter(Boolean)
    if (!drugs.length) return setErr('Reseptdəki dərmanları yazın')
    setErr(''); setBusy(true); setRes(null)
    const last = [...readings].sort((a, b) => a.date.localeCompare(b.date)).pop()
    try {
      const r = await fetch('/api/rx/check', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          drugs,
          patient: {
            age: member.birthYear ? new Date(today()).getFullYear() - member.birthYear : undefined,
            sex: member.sex,
            history: events.map((e) => ({ date: e.date, text: e.text, organ: e.organ })),
            currentMeds: member.meds ?? [],
            recent: last ? `${last.date}: təzyiq ${last.sysBefore}/${last.diaBefore}, çəki ${last.weightBefore} kq, nəbz ${last.pulse}; dializ xəstəsi` : undefined,
          },
        }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Xəta')
      setRes(d.results)
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="card rx">
      <h3>💊 Resept yoxlaması</h3>
      <p className="hint">Dərmanları yazın (hər sətirdə bir). Sistem pasiyentin tarixçəsini, yaşını və hazırkı dərmanlarını rəsmi dərman təlimatı (FDA / DailyMed) ilə müqayisə edir. Hər xatırlatmada təlimatdan hərfi sitat var.</p>
      <textarea rows={3} aria-label="Reseptdəki dərmanlar" value={text} onChange={(e) => setText(e.target.value)} placeholder={'Nurofen 400 mq\nOmeprazol 20 mq'} />
      {err && <p className="error" role="alert">{err}</p>}
      <button className="primary big" disabled={busy} onClick={run}>{busy ? 'Yoxlanılır… (≈1–2 dəq)' : 'Resepti yoxla'}</button>

      {res && res.map((r) => (
        <div key={r.drug} className="rxdrug">
          <h4>{r.drug} {r.ingredients.length > 0 && <span className="msub">— təsiredici maddə: {r.ingredients.join(', ')}{r.cls ? ` (${r.cls})` : ''}</span>}</h4>
          <RxStatus r={r} />
          {r.reminders.map((m, i) => {
            const key = r.drug + i
            return (
              <div key={key} className={'reminder ' + (m.severity === 'yüksək' ? 'danger' : 'warn')}>
                <p><span className={'badge ' + (m.severity === 'yüksək' ? 'danger' : 'warn')}>{m.severity}</span> {m.organ && <span className="cat">{m.organ}</span>}</p>
                <p><b>Həkimə qeyd:</b> {m.text}</p>
                {m.history && <p className="msub">Tarixçədən: {m.history}</p>}
                <p><b>Tövsiyə:</b> {m.check}</p>
                <blockquote><mark>{m.quote}</mark><br /><span className="msub">— {m.section}</span></blockquote>
                <div className="row">
                  <button onClick={() => setOpen(open === key ? null : key)}>{open === key ? 'Bağla' : 'Təlimatın bölməsini aç'}</button>
                  {m.url && <a className="extlink" href={m.url} target="_blank" rel="noreferrer">Tam təlimat (DailyMed)</a>}
                </div>
                {open === key && <Highlighted text={m.sectionText} quotes={[m.quote]} />}
              </div>
            )
          })}
        </div>
      ))}
      {res && <p className="error">Hamiləlik və əmizdirmə bu yoxlamaya daxil deyil — ayrıca soruşun.</p>}
      {res && <p className="hint">Xatırlatmalar rəsmi təlimata əsaslanır; dozaj forması (tablet, gel və s.) fərqli ola bilər — linkdən yoxlayın. Qərar həkimindir.</p>}
    </div>
  )
}
