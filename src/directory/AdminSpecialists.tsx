import { useState } from 'react'
import type { CredEvent, Pro } from '../types'
import { uid } from '../store'
import { clinics, credStatus, setCredential, type CredProblem, type CredStatus } from './directory'

const PROBLEM: Record<CredProblem, string> = {
  reason: 'Səbəb yazın (ən azı 3 simvol)', same: 'Status artıq belədir', self: 'Öz profilinizi təsdiqləyə bilməzsiniz',
}
const BADGE: Record<CredStatus, string> = { 'yoxlamada': 'warn', 'təsdiqli': 'ok', 'dayandırılıb': 'bad' }

/**
 * #17 B254/B255 — admin pages for verified specialists and clinics; #21 k threshold (demo, this browser only).
 * Real decisions go through /api/v1/admin/specialists/{id}/status (ROLE_ADMIN) and are logged append-only.
 * A250: the check against the state registry is done by a person; there is no live registry integration.
 */
export function AdminSpecialists({ pros, log, adminFin, k, onChange, onK }: {
  pros: Pro[]; log: CredEvent[]; adminFin: string; k: number | null
  onChange: (pros: Pro[], log: CredEvent[]) => void; onK: (k: number | null) => void
}) {
  const [reason, setReason] = useState<Record<string, string>>({})
  const [err, setErr] = useState<Record<string, string>>({})
  const [kText, setKText] = useState(k === null ? '' : String(k))
  const decide = (p: Pro, to: CredStatus) => {
    const r = setCredential(pros, log, p.id, to, reason[p.id] ?? '', adminFin, new Date().toISOString(), uid())
    if ('problem' in r) return setErr({ ...err, [p.id]: PROBLEM[r.problem] })
    setErr({ ...err, [p.id]: '' }); setReason({ ...reason, [p.id]: '' })
    onChange(r.pros, r.log)
  }
  const kValue = /^\d+$/.test(kText.trim()) ? Number(kText.trim()) : null
  return (
    <section className="card" aria-labelledby="adm-pros">
      <h2 id="adm-pros">Mütəxəssislərin yoxlanışı</h2>
      <p className="msub">Yalnız <b>təsdiqli</b> mütəxəssislər kataloqda görünür və bron edilə bilər. Diplom/lisenziya reyestrdə insan tərəfindən yoxlanılır.</p>
      <ul className="list">
        {pros.map((p) => {
          const s = credStatus(p)
          return (
            <li key={p.id} aria-label={p.name}>
              <b>{p.name}</b> <span className={'badge ' + BADGE[s]}>{s}</span><br />
              <span className="msub">{p.specialty} · {p.hospital} · lisenziya {p.license}</span>
              <div className="row">
                <input aria-label={`Səbəb: ${p.name}`} placeholder="Səbəb (məs. reyestrdə yoxlanıldı)" value={reason[p.id] ?? ''}
                  onChange={(e) => setReason({ ...reason, [p.id]: e.target.value })} />
                {s !== 'təsdiqli' && <button onClick={() => decide(p, 'təsdiqli')}>Təsdiqlə</button>}
                {s !== 'dayandırılıb' && <button onClick={() => decide(p, 'dayandırılıb')}>Dayandır</button>}
                {s === 'dayandırılıb' && <button onClick={() => decide(p, 'yoxlamada')}>Yenidən yoxlamaya</button>}
              </div>
              {err[p.id] && <p className="err" role="alert">{err[p.id]}</p>}
            </li>
          )
        })}
      </ul>

      <h3>Klinikalar</h3>
      <div className="tablewrap" tabIndex={0} role="region" aria-label="Klinika cədvəli"><table aria-label="Klinikalar">
        <thead><tr><th>Klinika</th><th>Sektor</th><th>Təsdiqli / cəmi</th></tr></thead>
        <tbody>{clinics(pros).map((c) => <tr key={c.name}><td>{c.name}</td><td>{c.sector}</td><td>{c.verified} / {c.total}</td></tr>)}</tbody>
      </table></div>

      <h3>Qərar jurnalı</h3>
      {log.length === 0 ? <p className="msub">Hələ qərar yoxdur.</p> : (
        <ol aria-label="Qərar jurnalı">{log.slice().reverse().map((e) => (
          <li key={e.id}>{pros.find((p) => p.id === e.proId)?.name ?? e.proId}: {e.from} → {e.to} — {e.reason} <span className="msub">({e.at.slice(0, 16).replace('T', ' ')})</span></li>
        ))}</ol>
      )}

      <h3>Tədqiqat: kiçik qrup həddi (k)</h3>
      <p className="msub">k-dan kiçik qruplar gizlədilir. Boş qalarsa tədqiqatçıya heç bir rəqəm göstərilmir — sistem öz-özünə dəyər seçmir.</p>
      <div className="row">
        <input aria-label="k həddi" inputMode="numeric" value={kText} onChange={(e) => setKText(e.target.value)} placeholder="boş" />
        <button onClick={() => onK(kValue !== null && kValue >= 2 ? kValue : null)}>k-nı saxla</button>
      </div>
      {kText.trim() && (kValue === null || kValue < 2) && <p className="err" role="alert">k ən azı 2 olan tam ədəd olmalıdır</p>}
    </section>
  )
}
