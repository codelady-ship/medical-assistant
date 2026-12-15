import { useState } from 'react'
import { approveLink, isBackupOff, uploadBackup, type CloudKeys } from './cloud'

/** Telefon: kompüterdəki kodu təsdiqləyir (WhatsApp → Bağlı cihazlar kimi) */
export function LinkDevice({ keys, role, db, initialCode = '', onBack }: { keys: CloudKeys; role: string; db: unknown; initialCode?: string; onBack: () => void }) {
  const [code, setCode] = useState(initialCode)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const go = async () => {
    setBusy(true); setErr(''); setMsg('')
    try {
      // kompüter ən son məlumatı görsün; nüsxə söndürülübsə qoşulma yenə işləyir, sadəcə məlumat köçmür
      const off = await uploadBackup(keys, db).then(() => false, (e) => { if (isBackupOff(e)) return true; throw e })
      await approveLink(code.replace(/\D/g, ''), keys, role)
      setMsg('✓ Kompüter qoşuldu. Ekranında tətbiq açılacaq.' + (off ? ' Serverdəki nüsxə söndürüldüyü üçün bu cihazdakı məlumat kompüterə köçmədi.' : ''))
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <section className="card narrow">
      <button className="big" onClick={onBack}>← Geri</button>
      <h2>💻 Web versiyaya qoşul</h2>
      <ol>
        <li>Kompüterdə saytı açın → <b>💻 Web versiya</b></li>
        <li>Ekrandakı QR-ı telefonun kamerası ilə oxudun — və ya 8 rəqəmli kodu aşağıya yazın</li>
      </ol>
      <label htmlFor="lc">Kompüterdəki kod</label>
      <input id="lc" className="finbox" inputMode="numeric" maxLength={9} value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ''))} placeholder="1234 5678" />
      {err && <p className="error" role="alert">{err}</p>}
      {msg && <p className="alertbox ok">{msg}</p>}
      <button className="primary big" disabled={busy || code.replace(/\D/g, '').length !== 8} onClick={go}>{busy ? 'Qoşulur…' : 'Təsdiqlə'}</button>
      <p className="hint">Yalnız öz kompüterinizdə təsdiqləyin. Kompüterdə "Çıxış" basanda əlaqə kəsilir.</p>
    </section>
  )
}
