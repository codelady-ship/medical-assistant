import { useState } from 'react'
import type { Alert, Contact, Member, Notice } from './types'
import { isValidFin, normFin } from './store'

/** Siqnallar: nə baş verir + bu səviyyədə qalsa nəyə səbəb ola bilər + elmi əsas düyməsi */
export function AlertList({ alerts, onResearch }: { alerts: Alert[]; onResearch: (q: string) => void }) {
  return (
    <ul className="alertlist">
      {alerts.map((a, i) => (
        <li key={i}>
          <b>{a.text}</b>
          {a.explain && (
            <div className="explain">
              <span className="explain-h">Bu səviyyədə qalsa nəyə səbəb ola bilər:</span> {a.explain}
              {a.research && (
                <div><button className="ref-btn" onClick={() => onResearch(a.research!)}>Elmi əsasını göstər (30+ məqalə)</button></div>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}

/** #111 shown wherever the notice is shown; no new SMS is sent (whether the family must be told separately is a clinician's call). */
export function CancelledMark({ n }: { n: Notice }) {
  if (!n.sessionCancelled) return null
  return <span className="badge warn cancelmark">Bu xəbərdarlığın səbəbi olan seansı tibb bacısı sonra sildi. Səbəb: {n.sessionCancelled.reason} · {n.sessionCancelled.at.replace('T', ' ')}. Narahatlıq qalırsa, həkimə müraciət edin.</span>
}

/** Təhlükəli hal yazılanda yaxınlara gedən bildiriş — ekranın ən üstündə */
export function NoticeBanner({ notices, members, onRead, onOpen, seen }: {
  notices: Notice[]; members: Member[]; onRead: (id: string) => void; onOpen: (memberId: string) => void; seen?: (n: Notice) => React.ReactNode
}) {
  if (!notices.length) return null
  return (
    <>
      {notices.map((n) => {
        const m = members.find((x) => x.id === n.memberId)
        return (
          <div key={n.id} className="alertbox danger alarm" role="alert">
            <h2>🚨 Təhlükəli vəziyyət: {m?.name ?? 'yaxınınız'}</h2>
            <p className="msub">{n.date}{seen && <> · {seen(n)}</>}</p>
            <p><b>{n.text}</b></p>
            <CancelledMark n={n} />
            <div className="row">
              <a className="callbtn" href="tel:103">📞 103</a>
              <button className="big primary" onClick={() => onOpen(n.memberId)}>Ətraflı bax</button>
              <button className="big" onClick={() => onRead(n.id)}>Xəbərim var</button>
            </div>
          </div>
        )
      })}
    </>
  )
}

/** Yaxınlar: FİN + telefon — təhlükədə avtomatik xəbər alırlar */
export function Contacts({ member, onSave, onSms }: { member: Member; onSave: (c: Contact[]) => void; onSms?: (on: boolean) => void }) {
  const list = member.contacts ?? []
  const [f, setF] = useState({ name: '', relation: '', fin: '', phone: '' })
  const [err, setErr] = useState('')
  const add = () => {
    const fin = normFin(f.fin)
    if (!f.name.trim() || !f.relation.trim()) return setErr('Ad və qohumluq yazın')
    if (!isValidFin(fin)) return setErr('FİN kod 7 simvol olmalıdır')
    if (!/^\+?[0-9 ()-]{9,18}$/.test(f.phone)) return setErr('Telefon nömrəsi düzgün deyil (məs. +994 50 123 45 67)')
    if (list.some((c) => c.fin === fin)) return setErr('Bu FİN artıq əlavə edilib')
    onSave([...list, { name: f.name.trim(), relation: f.relation.trim(), fin, phone: f.phone.trim() }])
    setF({ name: '', relation: '', fin: '', phone: '' }); setErr('')
  }
  return (
    <div className="card">
      <h3>Təhlükədə xəbər veriləcək yaxınlar</h3>
      <p className="hint">Qırmızı siqnal yazılanda bu insanlar FİN kodu ilə daxil olduqda ekranlarında dərhal görəcəklər. Bu, tətbiqdaxili bildirişdir və pulsuzdur.</p>
      {onSms && (
        <label className="check">
          <input type="checkbox" checked={!!member.smsSandbox} onChange={(e) => onSms(e.target.checked)} />
          SMS ilə də xəbər ver (sandbox: demoda real SMS göndərilmir)
        </label>
      )}
      {list.length > 0 && (
        <ul>
          {list.map((c) => (
            <li key={c.fin}>
              <b>{c.name}</b> ({c.relation}) · FİN {c.fin} · {c.phone}{' '}
              <button onClick={() => onSave(list.filter((x) => x.fin !== c.fin))}>Sil</button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid">
        <div><label htmlFor="cn">Adı</label><input id="cn" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div><label htmlFor="cr">Kimdir (qızı, oğlu, həyat yoldaşı…)</label><input id="cr" value={f.relation} onChange={(e) => setF({ ...f, relation: e.target.value })} /></div>
        <div><label htmlFor="cf">FİN kodu</label><input id="cf" maxLength={7} value={f.fin} onChange={(e) => setF({ ...f, fin: e.target.value.toUpperCase() })} /></div>
        <div><label htmlFor="cp">Telefon</label><input id="cp" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
      </div>
      {err && <p className="error" role="alert">{err}</p>}
      <button className="primary big" onClick={add}>+ Yaxın əlavə et</button>
    </div>
  )
}
