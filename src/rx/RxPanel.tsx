import { useI18n } from '../i18n/I18n'
import { useState } from 'react'
import { num } from '../num'
import { approve, canPrescribe, revokeRx, validateDraft, visibleRx, type Prescription, type RxDraft } from './prescriptions'

/** Numbers stay text while typing. */
type Form = Omit<RxDraft, 'durationDays' | 'quantity' | 'refills'> & Record<'durationDays' | 'quantity' | 'refills', string>
const EMPTY: Form = { drug: '', ingredient: '', dose: '', regimen: '', durationDays: '30', quantity: '30', refills: '0', validUntil: '', controlled: false }
const STATUS: Record<Prescription['status'], string> = { draft: 'qaralama', approved: 'təsdiqlənib', revoked: 'ləğv edilib' }

/** #13 A200–A203 — e-prescription draft and approval (mock signature; the official e-Resept is only a sandbox adapter). */
export function RxPanel({ memberId, fin, role, treating, all, today, now, onChange, extra }: {
  memberId: string; fin: string; role: string; treating: boolean; all: Prescription[]; today: string; now: () => string
  onChange: (all: Prescription[]) => void; extra?: (rx: Prescription) => React.ReactNode
}) {
  const { tx } = useI18n()
  const [d, setD] = useState(EMPTY)
  const [err, setErr] = useState('')
  const [reason, setReason] = useState<Record<string, string>>({})
  const mine = visibleRx(all, memberId, fin)
  const writer = canPrescribe(role, treating)
  if (!writer && !mine.length) return null
  const set = (k: keyof Form, v: string | boolean) => setD({ ...d, [k]: v })
  const replace = (r: Prescription) => onChange(all.map((x) => (x.id === r.id ? r : x)))
  const act = (f: () => Prescription) => { try { replace(f()); setErr('') } catch (e) { setErr((e as Error).message) } }
  return (
    <section className="card" aria-labelledby="rx-h">
      <h3 id="rx-h">{tx('E-resept')}</h3>
      <p className="msub">{tx('Qaralama → həkim təsdiqi. İmza')} <b>mock</b>{tx('-dur (hüquqi e-imza deyil). Rəsmi e-Resept sistemi yalnız sandbox adapter vasitəsilə.')}</p>
      {writer && (
        <div className="grid">
          {([['drug', 'Dərman'], ['ingredient', 'Təsiredici maddə'], ['dose', 'Doza'], ['regimen', 'Qəbul rejimi']] as const).map(([k, l]) => (
            <div key={k}><label htmlFor={'rx-' + k}>{tx(l)}</label><input id={'rx-' + k} value={d[k]} onChange={(e) => set(k, e.target.value)} /></div>
          ))}
          {([['durationDays', 'Müddət (gün)'], ['quantity', 'Miqdar'], ['refills', 'Təkrar']] as const).map(([k, l]) => (
            <div key={k}><label htmlFor={'rx-' + k}>{tx(l)}</label><input id={'rx-' + k} inputMode="numeric" value={d[k]} onChange={(e) => set(k, e.target.value)} /></div>
          ))}
          <div><label htmlFor="rx-valid">{tx('Etibarlıdır (tarixədək)')}</label><input id="rx-valid" type="date" value={d.validUntil} onChange={(e) => set('validUntil', e.target.value)} /></div>
          <label className="check"><input type="checkbox" checked={d.controlled} onChange={(e) => set('controlled', e.target.checked)} /> {tx('Nəzarətli / psixotrop dərman')}</label>
          <button onClick={() => {
            const draft: RxDraft = { ...d, durationDays: num(d.durationDays), quantity: num(d.quantity), refills: num(d.refills) }
            const p = validateDraft(draft, today)
            if (p) return setErr(p)
            onChange([...all, { id: Math.random().toString(36).slice(2, 10), memberId, prescriberFin: fin, status: 'draft', ...draft,
              drug: d.drug.trim(), ingredient: d.ingredient.trim(), dose: d.dose.trim(), regimen: d.regimen.trim() }])
            setD(EMPTY); setErr('')
          }}>{tx('Qaralamanı saxla')}</button>
        </div>
      )}
      {err && <p className="error" role="alert">{tx(err)}</p>}
      <ul aria-label={tx('Reseptlər')} className="list">
        {mine.map((r) => (
          <li key={r.id}>
            <b>{r.drug}</b> ({r.ingredient}) · {r.dose}, {r.regimen} · {tx('{n} əd. · {date}-dək', { n: r.quantity, date: r.validUntil })}
            {r.controlled && <span className="badge warn">{tx('nəzarətli')}</span>} <span className="badge">{tx(STATUS[r.status])}</span>
            {r.signature && <small> · {tx('imza')}: {r.signature}</small>}
            {r.revokeReason && <small> · {tx('səbəb')}: {r.revokeReason}</small>}
            {writer && r.prescriberFin === fin && r.status === 'draft' && <button onClick={() => act(() => approve(r, fin, now()))}>{tx('Təsdiqlə')}</button>}
            {writer && r.prescriberFin === fin && r.status === 'approved' && (
              <>
                <label htmlFor={'rv-' + r.id} className="sr-only">{tx('Ləğv səbəbi')}: {r.drug}</label>
                <input id={'rv-' + r.id} placeholder={tx('Ləğv səbəbi')} value={reason[r.id] ?? ''} onChange={(e) => setReason({ ...reason, [r.id]: e.target.value })} />
                <button onClick={() => act(() => revokeRx(r, fin, reason[r.id] ?? ''))}>{tx('Ləğv et')}</button>
              </>
            )}
            {extra?.(r)}
          </li>
        ))}
      </ul>
    </section>
  )
}
