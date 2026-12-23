import { CancelledMark } from '../Alarm'
import { useState } from 'react'
import { useI18n } from '../i18n/I18n'
import { typed } from '../i18n/inner'
import type { CalEvent, CalKind, DocKind, FamilyDoc, Member, Notice } from '../types'
import { CAL_KINDS, DOC_KINDS, canRemove, docsFor, familyNotices, inProfile, upcoming, validateDoc, validateEvent, visibleMembers, type HubProblem } from './family'

const PROBLEM: Record<HubProblem, string> = {
  member: 'Ailə üzvünü seçin', title: 'Başlıq yazın (ən çox 120 simvol)', date: 'Tarixi düzgün yazın',
  time: 'Saat SS:DD formatında olsun', kind: 'Növü seçin', future: 'Sənəd tarixi gələcəkdə ola bilməz',
  past: 'Plan tarixi keçmişdə ola bilməz',
}
const LEVEL = { ok: 'Normal', warn: 'Diqqət', danger: 'Təcili' }

/**
 * #5 — family hub: profile switching (B118), family alerts (B119), shared calendar (B120),
 * shared documents (B121). Only members the user is authorized for are shown (B127: not the subscription).
 */
export function FamilyHub({ seen, fin, members, notices, calendar, docs, today, onBack, onOpen, onRead, onCalendar, onDocs }: {
  seen?: (n: Notice) => React.ReactNode; fin: string; members: Member[]; notices: Notice[]; calendar: CalEvent[]; docs: FamilyDoc[]; today: string
  onBack: () => void; onOpen: (id: string) => void; onRead: (id: string) => void
  onCalendar: (next: CalEvent[]) => void; onDocs: (next: FamilyDoc[]) => void
}) {
  const { lang, tx } = useI18n()
  const mine = visibleMembers(members, fin)
  const [profile, setProfile] = useState('all')
  const ids = inProfile(members, fin, profile)
  const allowed = mine.map((m) => m.id)
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? '—'
  const firstId = ids[0] ?? ''
  const [ev, setEv] = useState<Partial<CalEvent>>({ kind: 'dializ', date: today })
  const [evErr, setEvErr] = useState<HubProblem[]>([])
  const [doc, setDoc] = useState<Partial<FamilyDoc>>({ kind: 'analiz', date: today })
  const [docErr, setDocErr] = useState<HubProblem[]>([])
  const alerts = familyNotices(notices, ids, fin)
  const events = upcoming(calendar, ids, today)
  const files = docsFor(docs, ids)

  const addEvent = () => {
    const e = { ...ev, memberId: ev.memberId ?? firstId, title: ev.title?.trim() }
    const p = validateEvent(e, allowed, today); setEvErr(p)
    if (p.length) return
    onCalendar([...calendar, { id: crypto.randomUUID(), memberId: e.memberId!, date: e.date!, time: e.time || undefined, title: e.title!, kind: e.kind!, by: fin }])
    setEv({ kind: e.kind, date: e.date, memberId: e.memberId })
  }
  const addDoc = () => {
    const d = { ...doc, memberId: doc.memberId ?? firstId, title: doc.title?.trim() }
    const p = validateDoc(d, allowed, today); setDocErr(p)
    if (p.length) return
    onDocs([...docs, { id: crypto.randomUUID(), memberId: d.memberId!, title: d.title!, kind: d.kind!, date: d.date!, note: (d.note ?? '').trim().slice(0, 500), by: fin }])
    setDoc({ kind: d.kind, date: d.date, memberId: d.memberId })
  }

  return (
    <section className="familyhub">
      <button className="big" onClick={onBack}>{tx('← Geri')}</button>
      <h2>{tx('Ailə paneli')}</h2>
      <p className="hint">{tx('Burada yalnız sizə icazə verilmiş ailə üzvləri görünür. Abunə başqasının məlumatına giriş vermir.')}</p>

      <div className="segment profiles" role="group" aria-label={tx('Profil seçimi')}>
        <button aria-pressed={profile === 'all'} className={profile === 'all' ? 'on' : ''} onClick={() => setProfile('all')}>{tx('Hamısı')}</button>
        {mine.map((m) => (
          <button key={m.id} aria-pressed={profile === m.id} className={profile === m.id ? 'on' : ''} onClick={() => setProfile(m.id)}>{m.name}</button>
        ))}
      </div>
      {profile !== 'all' && <button onClick={() => onOpen(profile)}>{tx('{name} — profilini aç', { name: name(profile) })}</button>}

      <div className="card hub-alerts">
        <h3>{tx('Xəbərdarlıqlar')}</h3>
        {alerts.length === 0 ? <p>{tx('Xəbərdarlıq yoxdur.')}</p> : (
          <ul>
            {alerts.map((n) => {
              const read = n.readBy.includes(fin)
              return (
                <li key={n.id}>
                  <span className={'badge ' + n.level}>{tx(LEVEL[n.level])}</span> <b>{name(n.memberId)}</b> · {n.date} — {tx(n.text)} <CancelledMark n={n} />{seen && <> · {seen(n)}</>}
                  {read ? <span className="hint"> · {tx('oxunub')}</span> : <button onClick={() => onRead(n.id)}>{tx('Oxudum')}</button>}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className="card hub-calendar">
        <h3>{tx('Ortaq təqvim')}</h3>
        {events.length === 0 ? <p>{tx('Qarşıda plan yoxdur.')}</p> : (
          <ul>
            {events.map((e) => (
              <li key={e.id}>
                <b>{e.date}{e.time ? ' ' + e.time : ''}</b> · {typed(lang, e.title)} <span className="hint">({tx(e.kind)}, {name(e.memberId)})</span>
                {canRemove(e, members, fin) && <button aria-label={tx('Sil: {title}', { title: typed(lang, e.title) })} onClick={() => onCalendar(calendar.filter((x) => x.id !== e.id))}>{tx('Sil')}</button>}
              </li>
            ))}
          </ul>
        )}
        <fieldset>
          <legend>{tx('Plan əlavə et')}</legend>
          <label>{tx('Kim üçün')} <select value={ev.memberId ?? firstId} onChange={(e) => setEv({ ...ev, memberId: e.target.value })}>
            {mine.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
          <label>{tx('Başlıq')} <input value={ev.title ?? ''} maxLength={120} onChange={(e) => setEv({ ...ev, title: e.target.value })} /></label>
          <label>{tx('Tarix')} <input type="date" value={ev.date ?? ''} min={today} onChange={(e) => setEv({ ...ev, date: e.target.value })} /></label>
          <label>{tx('Saat')} <input type="time" value={ev.time ?? ''} onChange={(e) => setEv({ ...ev, time: e.target.value })} /></label>
          <label>{tx('Növ')} <select value={ev.kind} onChange={(e) => setEv({ ...ev, kind: e.target.value as CalKind })}>
            {CAL_KINDS.map((k) => <option key={k} value={k}>{tx(k)}</option>)}</select></label>
          {evErr.length > 0 && <div role="alert"><ul className="errors">{evErr.map((p) => <li key={p}>{tx(PROBLEM[p])}</li>)}</ul></div>}
          <button className="primary" onClick={addEvent}>{tx('Təqvimə əlavə et')}</button>
        </fieldset>
      </div>

      <div className="card hub-docs">
        <h3>{tx('Ortaq sənədlər')}</h3>
        {files.length === 0 ? <p>{tx('Sənəd yoxdur.')}</p> : (
          <ul>
            {files.map((d) => (
              <li key={d.id}>
                <b>{typed(lang, d.title)}</b> <span className="hint">({tx(d.kind)}, {d.date}, {name(d.memberId)})</span>{d.note && <> — {typed(lang, d.note)}</>}
                {canRemove(d, members, fin) && <button aria-label={tx('Sil: {title}', { title: typed(lang, d.title) })} onClick={() => onDocs(docs.filter((x) => x.id !== d.id))}>{tx('Sil')}</button>}
              </li>
            ))}
          </ul>
        )}
        <fieldset>
          <legend>{tx('Sənəd qeydi əlavə et')}</legend>
          <label>{tx('Kimin')} <select value={doc.memberId ?? firstId} onChange={(e) => setDoc({ ...doc, memberId: e.target.value })}>
            {mine.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
          <label>{tx('Ad')} <input value={doc.title ?? ''} maxLength={120} onChange={(e) => setDoc({ ...doc, title: e.target.value })} /></label>
          <label>{tx('Tarix')} <input type="date" value={doc.date ?? ''} max={today} onChange={(e) => setDoc({ ...doc, date: e.target.value })} /></label>
          <label>{tx('Növ')} <select value={doc.kind} onChange={(e) => setDoc({ ...doc, kind: e.target.value as DocKind })}>
            {DOC_KINDS.map((k) => <option key={k} value={k}>{tx(k)}</option>)}</select></label>
          <label>{tx('Qeyd')} <input value={doc.note ?? ''} maxLength={500} onChange={(e) => setDoc({ ...doc, note: e.target.value })} /></label>
          {docErr.length > 0 && <div role="alert"><ul className="errors">{docErr.map((p) => <li key={p}>{tx(PROBLEM[p])}</li>)}</ul></div>}
          <button className="primary" onClick={addDoc}>{tx('Sənədi əlavə et')}</button>
          <p className="hint">{tx('Fayl yükləmə server (şifrəli saxlama) qoşulandan sonra əlavə olunacaq; indi yalnız qeyd saxlanır.')}</p>
        </fieldset>
      </div>
    </section>
  )
}
