import { useI18n } from '../i18n/I18n'
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { StockUpload } from '../care/StockUpload'
import type { Prescription } from '../rx/prescriptions'
import { num } from '../num'
import { localNow } from '../nurse/nurse'
import { AMOUNT, DEMO_PHARMACIES, SUPPLY_TEXT, allowedTotal, dispense, dispensed, isAmount, issueQr, move, nextMoves, resolve, type PharmacyData, type SupplyStatus } from './pharmacy'

const id = () => Math.random().toString(36).slice(2, 10)

/** #18 A263/A264/A267 — per approved prescription: QR (opaque token only) and dispense history. */
export function RxQr({ rx, data, canIssue, onChange }: { rx: Prescription; data: PharmacyData; canIssue: boolean; onChange: (d: PharmacyData) => void }) {
  const { tx, lang } = useI18n()
  const live = data.tokens.find((t) => t.rxId === rx.id && !t.revoked && new Date(t.expiresAt) > new Date() && rx.status === 'approved')
  const [img, setImg] = useState('')
  const [err, setErr] = useState('')
  useEffect(() => {
    if (!live) return
    QRCode.toDataURL(live.token, { margin: 1, width: 180 }).then(setImg).catch(() => setImg(''))
  }, [live])
  const given = data.dispenses.filter((d) => d.rxId === rx.id)
  return (
    <div className="rxqr">
      {canIssue && rx.status === 'approved' && (
        <button onClick={() => { try { onChange(issueQr(data, rx, new Date())); setErr('') } catch (e) { setErr((e as Error).message) } }}>
          {tx(live ? 'Yeni QR yarat' : 'Aptek üçün QR yarat')}
        </button>
      )}
      {err && <p className="error" role="alert">{tx(err)}</p>}
      {live && rx.status === 'approved' && (
        <figure>
          {img && <img src={img} width={180} height={180} alt={tx('Resept QR kodu — yalnız aptekdə oxunur, daxilində şəxsi məlumat yoxdur')} />}
          <figcaption>{tx('Kod:')} <code data-testid="qr-text">{live.token}</code> · {tx('{date}-dək', { date: new Date(live.expiresAt).toLocaleString(lang === 'en' ? 'en-GB' : 'az') })}</figcaption>
        </figure>
      )}
      <p className="hint">{tx('Verilib:')} {dispensed(data, rx.id)} / {allowedTotal(rx)}{given.length > 0 && ` · ${given.map((g) => `${localNow(new Date(g.at)).slice(0, 10)} (${g.qty})`).join(', ')}`}</p>
    </div>
  )
}

/** #18 A265/A266/A269 — pharmacist desk: QR in, never a FIN. Supply requests for this pharmacy. */
export function PharmacyDesk({ fin, rxs, data, onChange }: { fin: string; rxs: Prescription[]; data: PharmacyData; onChange: (d: PharmacyData) => void }) {
  const ph = DEMO_PHARMACIES.find((p) => p.staffFin === fin)
  const [code, setCode] = useState('')
  const [qty, setQty] = useState('1')
  const [msg, setMsg] = useState('')
  const [checked, setChecked] = useState('')
  const r = checked ? resolve(data, rxs, fin, checked, new Date()) : null
  const reqs = data.supply.filter((s) => s.pharmacyId === ph?.id)
  return (
    <section className="card" aria-labelledby="pd-h">
      <h2 id="pd-h">Aptek paneli</h2>
      {!ph ? <p role="status">Bu FİN heç bir aptekə bağlı deyil.</p> : (
        <>
          <p className="msub">{ph.name} · {ph.verified ? 'yoxlanılıb' : 'yoxlamada — resept buraxa bilməz'}. Resept yalnız QR kodu ilə açılır; FİN ilə axtarış yoxdur.</p>
          <label htmlFor="pd-code">QR kodu</label>
          <input id="pd-code" value={code} onChange={(e) => { setCode(e.target.value); setChecked(''); setMsg('') }} autoComplete="off" />
          <button onClick={() => { setChecked(code); setMsg('') }}>Yoxla</button>
          {r && !r.ok && <p className="error" role="alert">{r.reason === 'gone' ? 'QR artıq etibarlı deyil (müddəti bitib və ya ləğv edilib)' : r.reason === 'not-pharmacy' ? 'Aptek yoxlanmayıb — resept buraxıla bilməz' : 'QR tapılmadı'}</p>}
          {r && r.ok && (
            <div aria-label="Resept məlumatı" role="group">
              <p><b>{r.rx.drug}</b> ({r.rx.ingredient}) · {r.rx.dose}, {r.rx.regimen}{r.rx.controlled && <span className="badge warn">nəzarətli</span>}</p>
              <p>Qalıb: <b>{r.remaining}</b> / {allowedTotal(r.rx)} · {r.rx.validUntil}-dək</p>
              <label htmlFor="pd-qty">Verilən miqdar</label>
              <input id="pd-qty" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
              <button onClick={() => {
                try { onChange(dispense(data, rxs, fin, checked, num(qty), new Date())); setChecked(''); setMsg('Buraxılış qeyd edildi') } catch (e) { setMsg((e as Error).message) }
              }}>Burax</button>
            </div>
          )}
          {msg && <p role="status">{msg}</p>}
          <StockUpload pharmacyId={ph.id} verified={ph.verified} current={data.stock?.find((s) => s.pharmacyId === ph.id)}
            onConfirm={(s) => onChange({ ...data, stock: [...(data.stock ?? []).filter((x) => x.pharmacyId !== ph.id), s] })} />
          <h3>Dərman sorğuları</h3>
          <ul aria-label="Aptekə gələn sorğular" className="list">
            {reqs.map((s) => (
              <li key={s.id}>{s.drug} × {s.qty} — {SUPPLY_TEXT[s.status]}
                {nextMoves(s.status, 'staff').map((to) => <button key={to} onClick={() => onChange(move(data, s.id, to, 'staff'))}>{SUPPLY_TEXT[to]}</button>)}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

/** #18 A258 — patient asks a verified pharmacy to obtain a drug. Not a price comparison (A261). */
export function SupplyCard({ memberId, data, onChange }: { memberId: string; data: PharmacyData; onChange: (d: PharmacyData) => void }) {
  const { tx } = useI18n()
  const verified = DEMO_PHARMACIES.filter((p) => p.verified)
  const [pid, setPid] = useState(verified[0]?.id ?? '')
  const [drug, setDrug] = useState('')
  const [qty, setQty] = useState('1')
  const [err, setErr] = useState('')
  const mine = data.supply.filter((s) => s.memberId === memberId)
  return (
    <section className="card" aria-labelledby="sc-h">
      <h3 id="sc-h">{tx('Dərman tapılmır? Aptekdən sorğu')}</h3>
      <p className="msub">{tx('Yalnız yoxlanmış apteklər. Stok "var" yalnız aptek son 24 saatda təsdiqləyibsə göstərilir. Qiymət müqayisəsi deyil.')}</p>
      <label htmlFor="sc-ph">{tx('Aptek')}</label>
      <select id="sc-ph" value={pid} onChange={(e) => setPid(e.target.value)}>{verified.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.hours}</option>)}</select>
      <label htmlFor="sc-drug">{tx('Dərman')}</label>
      <input id="sc-drug" value={drug} onChange={(e) => setDrug(e.target.value)} />
      <label htmlFor="sc-qty">{tx('Miqdar')}</label>
      <input id="sc-qty" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
      <button disabled={drug.trim().length < 2} onClick={() => {
        const n = num(qty)
        if (!isAmount(n)) return setErr(AMOUNT)
        setErr('')
        onChange({ ...data, supply: [...data.supply, { id: id(), memberId, pharmacyId: pid, drug: drug.trim(), qty: n, status: 'REQUESTED', at: new Date().toISOString() }] })
        setDrug('')
      }}>{tx('Sorğu göndər')}</button>
      {err && <p className="error" role="alert">{tx(err)}</p>}
      <ul aria-label={tx('Dərman sorğularım')} className="list">
        {mine.map((s) => (
          <li key={s.id}>{s.drug} × {s.qty} — <b>{tx(SUPPLY_TEXT[s.status])}</b>
            {nextMoves(s.status, 'patient').map((to: SupplyStatus) => <button key={to} onClick={() => onChange(move(data, s.id, to, 'patient'))}>{tx('Ləğv et')}</button>)}</li>
        ))}
      </ul>
    </section>
  )
}
