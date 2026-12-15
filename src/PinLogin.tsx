import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { isValidFin, normFin } from './store'
import { useI18n } from './i18n/I18n'
import { backupExists, deriveKeys, downloadBackup, keysFromRaw, pollLink, startLink, type CloudKeys } from './cloud'
import { ForgotPin } from './recovery/ForgotPin'
import { recoveryEnabled } from './recovery/recovery'

export type Role = 'family' | 'doctor' | 'psychologist' | 'admin' | 'researcher' | 'pharmacist'
const ROLES: { r: Role; t: string; i: string }[] = [
  { r: 'family', t: 'Ailə / pasiyent', i: '👨‍👩‍👧' }, { r: 'doctor', t: 'Həkim', i: '🩺' }, { r: 'psychologist', t: 'Psixoloq', i: '🧠' },
  { r: 'admin', t: 'Admin (demo)', i: '⚙️' }, { r: 'researcher', t: 'Tədqiqatçı (demo)', i: '📊' },
  { r: 'pharmacist', t: 'Aptekçi (demo)', i: '💊' },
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
async function rememberPin(fin: string, pin: string) {
  const pins = loadPins()
  const salt = crypto.getRandomValues(new Uint32Array(2)).join('-')
  pins[fin] = { salt, hash: await hash(pin, salt), fails: 0, lockUntil: 0 }
  savePins(pins)
}

type Login = (fin: string, role: Role, keys: CloudKeys, restored?: unknown) => void

/** Bank tətbiqi kimi giriş: rol → FİN → PIN. Yenidən yükləyəndə köhnə PIN ilə serverdən bərpa. Kompüterdə "Web versiya" (QR). */
export function PinLogin({ onLogin }: { onLogin: Login }) {
  const { t } = useI18n()
  const [tab, setTab] = useState<'phone' | 'web'>('phone')
  const [role, setRole] = useState<Role>('family')
  const [fin, setFin] = useState('')
  const [step, setStep] = useState<'fin' | 'pin' | 'new' | 'confirm' | 'restore' | 'forgot'>('fin')
  const [canReset, setCanReset] = useState(false) // #80: serverdə e-poçtla PIN bərpası qoşulub
  const [pin, setPin] = useState('')
  const [first, setFirst] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState('')
  const [cloud, setCloud] = useState<string | null>(null) // serverdə nüsxənin tarixi

  const next = async () => {
    const f = normFin(fin)
    if (!isValidFin(f)) return setErr('FİN kod 7 simvol olmalıdır (hərf və rəqəm). Məsələn: 7XYZ789')
    setFin(f); setErr(''); setPin('')
    recoveryEnabled().then(setCanReset)
    if (loadPins()[f]) return setStep('pin')
    setStep('new')
    backupExists(f).then((r) => setCloud(r.exists ? r.savedAt : null)).catch(() => setCloud(null))
  }

  const press = async (d: string) => {
    if (pin.length >= LEN || busy) return
    const p = pin + d
    setPin(p); setErr('')
    if (p.length < LEN) return
    if (step === 'new') { setFirst(p); setPin(''); setStep('confirm'); return }
    if (step === 'confirm') {
      if (p !== first) { setErr('PIN-lər eyni deyil. Yenidən yaradın.'); setPin(''); setStep('new'); return }
      setBusy('Açar hazırlanır…')
      await rememberPin(fin, p)
      return onLogin(fin, role, await deriveKeys(fin, p))
    }
    if (step === 'restore') {
      setBusy('Serverdən məlumatlar gətirilir…')
      try {
        const keys = await deriveKeys(fin, p)
        const { data } = await downloadBackup(keys)
        await rememberPin(fin, p)
        return onLogin(fin, role, keys, data)
      } catch (e) { setErr((e as Error).message === 'The operation failed for an operation-specific reason' ? 'PIN səhvdir' : (e as Error).message); setPin('') } finally { setBusy('') }
      return
    }
    const pins = loadPins()
    const rec = pins[fin]
    if (rec.lockUntil > Date.now()) { setPin(''); return setErr(`Çox səhv cəhd. ${Math.ceil((rec.lockUntil - Date.now()) / 60000)} dəq sonra yenidən yoxlayın.`) }
    if (await hash(p, rec.salt) === rec.hash) {
      rec.fails = 0; savePins(pins); setBusy('Açar hazırlanır…')
      return onLogin(fin, role, await deriveKeys(fin, p))
    }
    rec.fails += 1
    if (rec.fails >= 5) { rec.lockUntil = Date.now() + 5 * 60_000; rec.fails = 0 }
    savePins(pins); setPin('')
    setErr(rec.lockUntil > Date.now() ? 'Çox səhv cəhd. 5 dəqiqə gözləyin.' : `Səhv PIN. Qalan cəhd: ${5 - rec.fails}`)
  }

  const title = { pin: 'PIN-kodu daxil edin', new: 'Yeni 4 rəqəmli PIN yaradın', confirm: 'PIN-i təkrarlayın', restore: 'Köhnə PIN-i daxil edin', fin: '', forgot: '' }[step]

  return (
    <section className="card narrow bank">
      <div className="segment" role="tablist" aria-label={t('login.where')}>
        <button role="tab" aria-selected={tab === 'phone'} className={tab === 'phone' ? 'on' : ''} onClick={() => setTab('phone')}>{t('login.phone')}</button>
        <button role="tab" aria-selected={tab === 'web'} className={tab === 'web' ? 'on' : ''} onClick={() => setTab('web')}>{t('login.web')}</button>
      </div>
      {tab === 'web' ? <WebLink onLogin={onLogin} /> : step === 'forgot' ? (
        <ForgotPin fin={fin} onBack={() => { setStep('fin'); setPin(''); setErr('') }} onDone={async (p, keys, data) => {
          // bu cihazda FİN artıq varsa, buradakı məlumat ən yenisidir; yoxdursa serverdəki qayıdır
          const local = !!loadPins()[fin]
          await rememberPin(fin, p)
          onLogin(fin, role, keys, local ? undefined : data)
        }} />
      ) : step === 'fin' ? (
        <>
          <h2>{t('login.title')}</h2>
          <div className="segment roles" role="tablist" aria-label={t('login.who')}>
            {ROLES.map((x) => <button key={x.r} role="tab" aria-selected={role === x.r} className={role === x.r ? 'on' : ''} onClick={() => setRole(x.r)}><span className="rico" aria-hidden>{x.i}</span><span className="rlabel">{t(`login.role.${x.r}`)}</span></button>)}
          </div>
          <label htmlFor="fin">{t('login.fin')}</label>
          <input id="fin" className="finbox" value={fin} maxLength={7} autoComplete="off" autoCapitalize="characters"
            onChange={(e) => { setFin(e.target.value.toUpperCase()); setErr('') }} onKeyDown={(e) => e.key === 'Enter' && next()} placeholder="7XYZ789" />
          {err && <p className="error" role="alert">{err}</p>}
          <button className="primary big" onClick={next}>{t('login.continue')}</button>
          <p className="hint">{role === 'doctor' ? 'Dövlət və özəl klinika həkimləri. Pasiyentin məlumatını FİN kodu ilə açırsınız.' : role === 'psychologist' ? 'Pasiyent paylaşdığı seansları FİN kodu ilə görürsünüz.' : role === 'pharmacist' ? 'Demo aptek FİN 1APT001. Resepti yalnız pasiyentin QR kodu ilə açırsınız.' : 'Demo: ailə FİN 7XYZ789, xəstə FİN 5ABC123'}</p>
        </>
      ) : (
        <>
          <button className="linkbtn" onClick={() => { setStep('fin'); setPin(''); setErr('') }}>← {fin}</button>
          <h2>{title}</h2>
          {step === 'new' && cloud && (
            <div className="restorebox">
              <p>☁️ Bu FİN üçün serverdə məlumatlarınız var ({new Date(cloud).toLocaleString('az-AZ')}).</p>
              <button className="primary big" onClick={() => { setStep('restore'); setPin(''); setErr('') }}>Məlumatları geri gətir</button>
            </div>
          )}
          <div className="dots" aria-label={`${pin.length} / ${LEN} rəqəm`}>{Array.from({ length: LEN }, (_, i) => <span key={i} className={i < pin.length ? 'on' : ''} />)}</div>
          {busy && <p className="hint">{busy}</p>}
          {err && <p className="error" role="alert">{err}</p>}
          <div className="keypad">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, i) => k === ''
              ? <span key={i} />
              : <button key={i} aria-label={k === '⌫' ? 'Sil' : k} onClick={() => (k === '⌫' ? setPin(pin.slice(0, -1)) : press(k))}>{k}</button>)}
          </div>
          {step === 'restore' && <p className="hint">Məlumatlar köhnə PIN ilə şifrələnib — PIN bərpasını qoşmamısınızsa, onsuz açmaq mümkün deyil.</p>}
          {step !== 'confirm' && (canReset ? <button className="linkbtn note" onClick={() => { setStep('forgot'); setPin(''); setErr('') }}>{t('rec.forgot')}</button>
            : step !== 'new' && <p className="hint">{t('rec.notYet')}</p>)}
        </>
      )}
    </section>
  )
}

/** Kompüter: QR və kod göstərir, telefon təsdiqləyəndə avtomatik daxil olur (WhatsApp Web kimi) */
function WebLink({ onLogin }: { onLogin: Login }) {
  const [code, setCode] = useState('')
  const [qr, setQr] = useState('')
  const [err, setErr] = useState('')
  const [round, setRound] = useState(0)
  const login = useRef(onLogin)
  login.current = onLogin
  useEffect(() => {
    let stop = false
    let timer: number | undefined
    ;(async () => {
      try {
        const { code, priv } = await startLink()
        if (stop) return
        setCode(code); setErr('')
        setQr(await QRCode.toDataURL(`${location.origin}/?link=${code}`, { margin: 1, width: 260, color: { dark: '#111b21', light: '#ffffff' } }))
        const tick = async () => {
          if (stop) return
          try {
            const r = await pollLink(code, priv)
            if (!r) { timer = window.setTimeout(tick, 2000); return }
            const keys = await keysFromRaw(r.fin, r.raw)
            const { data } = await downloadBackup(keys).catch(() => ({ data: undefined }))
            localStorage.setItem('medasist.linked', JSON.stringify({ fin: r.fin, raw: r.raw, role: r.role }))
            login.current(r.fin, r.role as Role, keys, data)
          } catch (e) { if ((e as { status?: number }).status === 410) setRound((n) => n + 1); else setErr((e as Error).message) }
        }
        tick()
      } catch (e) { setErr((e as Error).message) }
    })()
    return () => { stop = true; clearTimeout(timer) }
  }, [round])

  return (
    <div className="weblink">
      <h2>Kompüterdə istifadə edin</h2>
      <ol>
        <li>Telefonda tətbiqə daxil olun</li>
        <li>Yuxarıda <b>💻 Web versiya</b> düyməsinə basın</li>
        <li>Bu QR-ı telefonun kamerası ilə oxudun və ya kodu yazın</li>
      </ol>
      {qr ? <img className="qr" src={qr} alt="Qoşulma QR kodu" width={260} height={260} /> : <p className="hint">Kod hazırlanır…</p>}
      {code && <p className="linkcode" aria-label="Qoşulma kodu">{code.slice(0, 4)} {code.slice(4)}</p>}
      {err && <p className="error" role="alert">{err}</p>}
      <p className="hint">Kod 3 dəqiqə etibarlıdır, sonra avtomatik yenilənir. Məlumat telefondan kompüterə şifrəli ötürülür.</p>
    </div>
  )
}
