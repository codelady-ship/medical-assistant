import { useState } from 'react'
import { isValidFin, normFin } from './store'

export type Role = 'family' | 'doctor' | 'psychologist'
const ROLES: { r: Role; t: string; i: string }[] = [
  { r: 'family', t: 'Ailə / pasiyent', i: '👨‍👩‍👧' }, { r: 'doctor', t: 'Həkim', i: '🩺' }, { r: 'psychologist', t: 'Psixoloq', i: '🧠' },
]
const KEY = 'medasist.pins'
const LEN = 4
interface PinRec { salt: string; hash: string; fails: number; lockUntil: number }
const loadPins = (): Record<string, PinRec> => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') } catch { return {} } }
const savePins = (p: Record<string, PinRec>) => localStorage.setItem(KEY, JSON.stringify(p))
async function hash(pin: string, salt: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`))
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
}

/** Bank tətbiqi kimi giriş: FİN → PIN. PIN cihazda yalnız heş şəklində saxlanılır (demo; real versiyada server + SMS OTP). */
export function PinLogin({ onLogin }: { onLogin: (fin: string, role: Role) => void }) {
  const [role, setRole] = useState<Role>('family')
  const [fin, setFin] = useState('')
  const [step, setStep] = useState<'fin' | 'pin' | 'new' | 'confirm'>('fin')
  const [pin, setPin] = useState('')
  const [first, setFirst] = useState('')
  const [err, setErr] = useState('')
  const key = `${role}:${fin}`

  const next = () => {
    const f = normFin(fin)
    if (!isValidFin(f)) return setErr('FİN kod 7 simvol olmalıdır (hərf və rəqəm). Məsələn: 7XYZ789')
    setFin(f); setErr(''); setPin('')
    setStep(loadPins()[`${role}:${f}`] ? 'pin' : 'new')
  }

  const press = async (d: string) => {
    if (pin.length >= LEN) return
    const p = pin + d
    setPin(p); setErr('')
    if (p.length < LEN) return
    const pins = loadPins()
    if (step === 'new') { setFirst(p); setPin(''); setStep('confirm'); return }
    if (step === 'confirm') {
      if (p !== first) { setErr('PIN-lər eyni deyil. Yenidən yaradın.'); setPin(''); setStep('new'); return }
      const salt = crypto.getRandomValues(new Uint32Array(2)).join('-')
      pins[key] = { salt, hash: await hash(p, salt), fails: 0, lockUntil: 0 }; savePins(pins)
      return onLogin(fin, role)
    }
    const rec = pins[key]
    if (rec.lockUntil > Date.now()) { setPin(''); return setErr(`Çox səhv cəhd. ${Math.ceil((rec.lockUntil - Date.now()) / 60000)} dəq sonra yenidən yoxlayın.`) }
    if (await hash(p, rec.salt) === rec.hash) { rec.fails = 0; savePins(pins); return onLogin(fin, role) }
    rec.fails += 1
    if (rec.fails >= 5) { rec.lockUntil = Date.now() + 5 * 60_000; rec.fails = 0 }
    savePins(pins); setPin('')
    setErr(rec.lockUntil > Date.now() ? 'Çox səhv cəhd. 5 dəqiqə gözləyin.' : `Səhv PIN. Qalan cəhd: ${5 - rec.fails}`)
  }

  return (
    <section className="card narrow bank">
      {step === 'fin' ? (
        <>
          <h2>Daxil olun</h2>
          <div className="segment" role="tablist" aria-label="Kim kimi">
            {ROLES.map((x) => <button key={x.r} role="tab" aria-selected={role === x.r} className={role === x.r ? 'on' : ''} onClick={() => setRole(x.r)}><span aria-hidden>{x.i}</span> {x.t}</button>)}
          </div>
          <label htmlFor="fin">FİN kodunuz</label>
          <input id="fin" className="finbox" value={fin} maxLength={7} autoComplete="off" autoCapitalize="characters"
            onChange={(e) => { setFin(e.target.value.toUpperCase()); setErr('') }} onKeyDown={(e) => e.key === 'Enter' && next()} placeholder="7XYZ789" />
          {err && <p className="error" role="alert">{err}</p>}
          <button className="primary big" onClick={next}>Davam et</button>
          <p className="hint">{role === 'doctor' ? 'Dövlət və özəl klinika həkimləri. Pasiyentin məlumatını FİN kodu ilə açırsınız.' : role === 'psychologist' ? 'Pasiyent paylaşdığı seansları FİN kodu ilə görürsünüz.' : 'Demo: ailə FİN 7XYZ789, xəstə FİN 5ABC123'}</p>
        </>
      ) : (
        <>
          <button className="linkbtn" onClick={() => { setStep('fin'); setPin(''); setErr('') }}>← {fin}</button>
          <h2>{step === 'pin' ? 'PIN-kodu daxil edin' : step === 'new' ? 'Yeni 4 rəqəmli PIN yaradın' : 'PIN-i təkrarlayın'}</h2>
          <div className="dots" aria-label={`${pin.length} / ${LEN} rəqəm`}>{Array.from({ length: LEN }, (_, i) => <span key={i} className={i < pin.length ? 'on' : ''} />)}</div>
          {err && <p className="error" role="alert">{err}</p>}
          <div className="keypad">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, i) => k === ''
              ? <span key={i} />
              : <button key={i} aria-label={k === '⌫' ? 'Sil' : k} onClick={() => (k === '⌫' ? setPin(pin.slice(0, -1)) : press(k))}>{k}</button>)}
          </div>
          {step === 'pin' && <p className="hint">PIN-i unutmusunuz? Real versiyada SMS kodu ilə bərpa olunacaq.</p>}
        </>
      )}
    </section>
  )
}
