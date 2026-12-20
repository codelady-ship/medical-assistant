import { useState } from 'react'
import { confirmStock, isFresh, type StockList } from './stock'

type Row = { name: string; qty: string; price: string }

const read = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = () => no(new Error('Fayl oxunmadı')); r.readAsDataURL(f) })

/** Pharmacist: PDF → rows read by AI → checked by a person → published. Nothing is published without the confirmation. */
export function StockUpload({ pharmacyId, current, verified, onConfirm }: { pharmacyId: string; current?: StockList; verified: boolean; onConfirm: (s: StockList) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [more, setMore] = useState(false) // the last PDF was cut: the next one continues the same list
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ bad: boolean; text: string } | null>(null)
  const str = (n: number | null) => (n === null ? '' : String(n))
  const set = (i: number, k: keyof Row, v: string) => setRows((r) => r!.map((x, j) => (j === i ? { ...x, [k]: v } : x)))

  const upload = async (f?: File) => {
    if (!f) return
    setMsg(null)
    if (f.type !== 'application/pdf') return setMsg({ bad: true, text: 'Yalnız PDF faylı seçin' })
    if (f.size > 3_000_000) return setMsg({ bad: true, text: 'PDF 3 MB-dan böyük olmamalıdır' })
    setBusy(true)
    try {
      const r = await fetch('/api/pharmacy/read-stock', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: await read(f), mime: f.type }), signal: AbortSignal.timeout(180_000) }).catch(() => { throw new Error('PDF oxunmadı. Yenidən cəhd edin.') })
      const d = await r.json().catch(() => ({})) as { error?: string; cut?: boolean; items?: { name: string; qty: number | null; price: number | null }[] }
      if (!r.ok || !d.items) throw new Error(d.error || 'PDF oxunmadı')
      if (!d.items.length) throw new Error('PDF-də dərman siyahısı tapılmadı')
      const found = d.items.map((x) => ({ name: x.name, qty: str(x.qty), price: str(x.price) }))
      setRows((old) => (more && old ? [...old, ...found] : found)); setMore(!!d.cut)
      setMsg(d.cut ? { bad: true, text: `Siyahı uzundur: yalnız ilk ${d.items.length} dərman oxundu, qalanını ayrıca PDF kimi yükləyin, bu sətirlərə əlavə olunacaq` } : null)
    } catch (e) { setMsg({ bad: true, text: (e as Error).message }) } finally { setBusy(false) }
  }
  const publish = () => {
    try { onConfirm(confirmStock(pharmacyId, rows!, new Date())); setRows(null); setMore(false); setMsg({ bad: false, text: 'Stok yalnız bu brauzerdə dərc olundu (demo). 24 saatdan sonra yenidən təsdiqləyin.' }) }
    catch (e) { setMsg({ bad: true, text: (e as Error).message }) }
  }

  return (
    <div role="group" aria-labelledby="su-h">
      <h3 id="su-h">Stok siyahısı</h3>
      {!verified ? <p role="status">Aptek yoxlanmayıb, stok dərc oluna bilməz.</p> : <>
        <p className="msub">{current ? `Son təsdiq: ${new Date(current.confirmedAt).toLocaleString('az')}, ${current.items.length} dərman${isFresh(current, new Date()) ? '' : '. Köhnəlib, xəritədə "məlum deyil" görünür'}.` : 'Hələ siyahı yüklənməyib.'} PDF oxunmaq üçün Google Gemini-yə göndərilir: siyahıda pasiyent məlumatı olmamalıdır.</p>
        <label htmlFor="su-f">Stok PDF-i (ad, miqdar, qiymət)</label>
        <input id="su-f" type="file" accept="application/pdf" disabled={busy} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = '' }} />
        {current && !rows && <button onClick={() => { setMsg(null); setRows(current.items.map((x) => ({ name: x.name, qty: str(x.qty), price: str(x.price) }))) }}>Son siyahını yenilə</button>}
        {busy && <p role="status">PDF oxunur… (≈1 dəq)</p>}
        {rows && <>
          <p className="hint"><b>Hər sətri PDF ilə tutuşdurun, AI səhv oxuya bilər.</b> Miqdar 0 "bitib" deməkdir, boş qoysanız axtarışda "məlum deyil" görünəcək.</p>
          <div className="care-rows">
            <table><thead><tr><th scope="col">Dərman</th><th scope="col">Miqdar</th><th scope="col">Qiymət (AZN)</th><th scope="col">Sil</th></tr></thead>
              <tbody>{rows.map((r, i) => <tr key={i}>
                <td><input aria-label={`Dərman ${i + 1}`} value={r.name} maxLength={120} onChange={(e) => set(i, 'name', e.target.value)} /></td>
                <td><input aria-label={`Miqdar ${i + 1}`} inputMode="numeric" value={r.qty} onChange={(e) => set(i, 'qty', e.target.value)} /></td>
                <td><input aria-label={`Qiymət ${i + 1}`} inputMode="decimal" value={r.price} onChange={(e) => set(i, 'price', e.target.value)} /></td>
                <td><button aria-label={`Sətri sil ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}>✕</button></td>
              </tr>)}</tbody></table>
          </div>
          <div className="row"><button onClick={() => setRows([...rows, { name: '', qty: '', price: '' }])}>Sətir əlavə et</button>
            <button className="primary" disabled={busy} onClick={publish}>Yoxladım, dərc et</button><button disabled={busy} onClick={() => { setRows(null); setMore(false); setMsg(null) }}>İmtina</button></div>
        </>}
      </>}
      {msg && <p className={msg.bad ? 'error' : undefined} role={msg.bad ? 'alert' : 'status'}>{msg.text}</p>}
    </div>
  )
}
