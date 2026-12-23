import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { hasUnsentData, isValidFin, normFin } from './store'
import { useI18n } from './i18n/I18n'
import { backupExists, deriveKeys, downloadBackup, keysFromRaw, pollLink, replaceCopy, startLink, type CloudKeys } from './cloud'
import { ForgotPin } from './recovery/ForgotPin'
import { recoveryEnabled } from './recovery/recovery'
import { checkPin, loadPins, rememberPin } from './pin'

export type Role = 'family' | 'doctor' | 'psychologist' | 'admin' | 'researcher' | 'pharmacist' | 'nurse'
const ROLES: { r: Role; t: string; i: string }[] = [
  { r: 'family', t: 'Ailə / pasiyent', i: '👨‍👩‍👧' }, { r: 'doctor', t: 'Həkim', i: '🩺' }, { r: 'psychologist', t: 'Psixoloq', i: '🧠' },
  { r: 'admin', t: 'Admin (demo)', i: '⚙️' }, { r: 'researcher', t: 'Tədqiqatçı (demo)', i: '📊' },
  { r: 'pharmacist', t: 'Aptekçi (demo)', i: '💊' }, { r: 'nurse', t: 'Tibb bacısı (demo)', i: '🩹' },
]
const LEN = 4

/** A server copy that replaces the data of this browser */
export interface Restored { data: unknown; savedAt: string }
type Login = (fin: string, role: Role, keys: CloudKeys, restored?: Restored) => void

/** Bank tətbiqi kimi giriş: rol → FİN → PIN. Yenidən yükləyəndə köhnə PIN ilə serverdən bərpa. Kompüterdə "Web versiya" (QR). */
export function PinLogin({ onLogin }: { onLogin: Login }) {
  const { t, tx, lang } = useI18n()
  const [tab, setTab] = useState<'phone' | 'web'>('phone')
  const [role, setRole] = useState<Role>('family')
  const [fin, setFin] = useState('')
  const [step, setStep] = useState<'fin' | 'pin' | 'new' | 'confirm' | 'restore' | 'forgot' | 'server' | 'which'>('fin')
  const [canReset, setCanReset] = useState(false) // #80: serverdə e-poçtla PIN bərpası qoşulub
  const [pin, setPin] = useState('')
  const [first, setFirst] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState('')
  const [cloud, setCloud] = useState<string | null>(null) // serverdə nüsxənin tarixi
  const [found, setFound] = useState<{ pin: string; keys: CloudKeys; copy: Restored } | null>(null) // serverdəki PIN ilə açılan nüsxə, seçim gözləyir

  const cancelWhich = () => { setFound(null); setStep(loadPins()[fin] ? 'pin' : 'fin') }

  const next = async () => {
    const f = normFin(fin)
    if (!isValidFin(f)) return setErr('FİN kod 7 simvol olmalıdır (hərf və rəqəm). Məsələn: 7XYZ789')
    setFin(f); setErr(''); setPin(''); setCloud(null)
    recoveryEnabled().then(setCanReset)
    setStep(loadPins()[f] ? 'pin' : 'new')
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
      try { await rememberPin(fin, p) } catch { setBusy(''); setErr(t('save.pinFull')); setPin(''); setStep('new'); return }
      return onLogin(fin, role, await deriveKeys(fin, p))
    }
    if (step === 'restore' || step === 'server') {
      setBusy('Serverdən məlumatlar gətirilir…')
      try {
        const keys = await deriveKeys(fin, p)
        const copy = await downloadBackup(keys)
        // this browser has its own PIN, or data (perhaps of another FIN) that is on no server: nothing is replaced until the person chooses
        if (step === 'server' || hasUnsentData()) { setFound({ pin: p, keys, copy }); setPin(''); setStep('which'); return }
        await rememberPin(fin, p)
        return onLogin(fin, role, keys, copy)
      } catch (e) { setErr((e as Error).message === 'The operation failed for an operation-specific reason' ? 'PIN səhvdir' : (e as Error).message); setPin('') } finally { setBusy('') }
      return
    }
    const r = await checkPin(fin, p)
    if (r.ok) { setBusy('Açar hazırlanır…'); return onLogin(fin, role, await deriveKeys(fin, p)) }
    setPin('')
    setErr(r.lockedMs ? `Çox səhv cəhd. ${Math.ceil(r.lockedMs / 60_000)} dəq sonra yenidən yoxlayın.` : `Səhv PIN. Qalan cəhd: ${r.left}`)
  }

  // #40: the keypad replaces the FIN field, so the focus moves to its title; digits can also be typed on a keyboard
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (step === 'pin' || step === 'new' || step === 'confirm' || step === 'restore' || step === 'server') head.current?.focus({ preventScroll: true }) }, [step])
  const typed = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return
    if (/^[0-9]$/.test(e.key)) press(e.key)
    else if (e.key === 'Backspace' && !busy) setPin(pin.slice(0, -1))
  }

  const title = { pin: 'PIN-kodu daxil edin', new: 'Yeni 4 rəqəmli PIN yaradın', confirm: 'PIN-i təkrarlayın', restore: 'Köhnə PIN-i daxil edin', server: t('pin.serverTitle'), fin: '', forgot: '', which: '' }[step]

  return (
    <section className="card narrow bank">
      <div className="segment" role="tablist" aria-label={t('login.where')}>
        <button role="tab" aria-selected={tab === 'phone'} className={tab === 'phone' ? 'on' : ''} onClick={() => setTab('phone')}>{t('login.phone')}</button>
        <button role="tab" aria-selected={tab === 'web'} className={tab === 'web' ? 'on' : ''} onClick={() => setTab('web')}>{t('login.web')}</button>
      </div>
      {tab === 'web' ? <WebLink onLogin={onLogin} /> : step === 'forgot' ? (
        <ForgotPin fin={fin} local={!!loadPins()[fin] || hasUnsentData()} onBack={() => { setStep('fin'); setPin(''); setErr('') }} onDone={async (p, keys, savedAt, data) => {
          await rememberPin(fin, p)
          if (savedAt && !data) replaceCopy(fin, savedAt)
          onLogin(fin, role, keys, savedAt && data ? { data, savedAt } : undefined)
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
          {err && <p className="error" role="alert">{tx(err)}</p>}
          <button className="primary big" onClick={next}>{t('login.continue')}</button>
          <p className="hint">{tx(role === 'doctor' ? 'Dövlət və özəl klinika həkimləri. Pasiyentin məlumatını FİN kodu ilə açırsınız.' : role === 'psychologist' ? 'Pasiyent paylaşdığı seansları FİN kodu ilə görürsünüz.' : role === 'nurse' ? 'Demo tibb bacısı FİN 4NRS004. Yalnız sizə icazə vermiş xəstəni görürsünüz.' : role === 'pharmacist' ? 'Demo aptek FİN 1APT001. Resepti yalnız pasiyentin QR kodu ilə açırsınız.' : 'Demo: ailə FİN 7XYZ789, xəstə FİN 5ABC123')}</p>
        </>
      ) : step === 'which' && found ? (
        <Which savedAt={found.copy.savedAt} hint={t('pin.whichHint')} onKeep={cancelWhich}
          onTake={async () => { await rememberPin(fin, found.pin); onLogin(fin, role, found.keys, found.copy) }} />
      ) : (
        <div onKeyDown={typed}>
          <button className="linkbtn" onClick={() => { setStep('fin'); setPin(''); setErr('') }}>← {fin}</button>
          <h2 ref={head} tabIndex={-1}>{tx(title)}</h2>
          {step === 'new' && cloud && (
            <div className="restorebox">
              <p>{tx('☁️ Bu FİN üçün serverdə məlumatlarınız var ({date}).', { date: new Date(cloud).toLocaleString(lang === 'en' ? 'en-GB' : 'az-AZ') })}</p>
              <button className="primary big" onClick={() => { setStep('restore'); setPin(''); setErr('') }}>{tx('Məlumatları geri gətir')}</button>
            </div>
          )}
          <div className="dots" role="img" aria-label={tx('{n} / {all} rəqəm', { n: pin.length, all: LEN })}>{Array.from({ length: LEN }, (_, i) => <span key={i} className={i < pin.length ? 'on' : ''} />)}</div>
          {busy && <p className="hint" role="status">{tx(busy)}</p>}
          {err && <p className="error" role="alert">{tx(err)}</p>}
          <div className="keypad">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, i) => k === ''
              ? <span key={i} />
              : <button key={i} aria-label={k === '⌫' ? tx('Sil') : k} onClick={() => (k === '⌫' ? setPin(pin.slice(0, -1)) : press(k))}>{k}</button>)}
          </div>
          {step === 'restore' && <p className="hint">{tx('Məlumatlar köhnə PIN ilə şifrələnib — PIN bərpasını qoşmamısınızsa, onsuz açmaq mümkün deyil.')}</p>}
          {step === 'server' && <p className="hint">{t('pin.serverHint')}</p>}
          {step === 'pin' && cloud && <button className="linkbtn note" disabled={!!busy} onClick={() => { setStep('server'); setPin(''); setErr('') }}>{t('pin.server')}</button>}
          {step !== 'confirm' && (canReset ? <button className="linkbtn note" onClick={() => { setStep('forgot'); setPin(''); setErr('') }}>{t('rec.forgot')}</button>
            : step !== 'new' && <p className="hint">{t('rec.notYet')}</p>)}
        </div>
      )}
    </section>
  )
}

/** The server copy would replace the data of this browser: the person decides */
function Which({ savedAt, hint, onTake, onKeep }: { savedAt: string; hint: string; onTake: () => void; onKeep: () => void }) {
  const { t, lang } = useI18n()
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => { head.current?.focus({ preventScroll: true }) }, [])
  return (
    <>
      <h2 ref={head} tabIndex={-1}>{t('rec.which')}</h2>
      {hasUnsentData() && <p className="alertbox warn">{t('pin.unsent')}</p>}
      <p>{hint}</p>
      <button className="primary big" onClick={onTake}>{t('rec.useServer')} ({new Date(savedAt).toLocaleString(lang === 'en' ? 'en-GB' : 'az-AZ')})</button>
      <button className="big" onClick={onKeep}>{t('pin.keep')}</button>
    </>
  )
}

/** Kompüter: QR və kod göstərir, telefon təsdiqləyəndə avtomatik daxil olur (WhatsApp Web kimi) */
function WebLink({ onLogin }: { onLogin: Login }) {
  const { t, tx } = useI18n()
  const [code, setCode] = useState('')
  const [qr, setQr] = useState('')
  const [err, setErr] = useState('')
  const [round, setRound] = useState(0)
  const [retry, setRetry] = useState<(() => void) | null>(null)
  const [choice, setChoice] = useState<{ savedAt: string; take: () => void } | null>(null) // data that is on no server would be replaced
  const login = useRef(onLogin)
  login.current = onLogin
  useEffect(() => {
    let stop = false
    let timer: number | undefined
    // The code works once, so the retry uses the keys already received. Only "no copy on the server" (404) goes on without data:
    // after any other error the data of this browser would be mistaken for the person's own and saved over it.
    const finish = async (r: { fin: string; raw: string; role: string }) => {
      setRetry(null); setErr('')
      try {
        const keys = await keysFromRaw(r.fin, r.raw)
        const copy = await downloadBackup(keys).catch((e) => { if (e.status === 404) return undefined; throw e })
        if (stop) return
        const enter = () => {
          localStorage.setItem('medasist.linked', JSON.stringify({ fin: r.fin, raw: r.raw, role: r.role }))
          login.current(r.fin, r.role as Role, keys, copy)
        }
        if (copy && hasUnsentData()) setChoice({ savedAt: copy.savedAt, take: enter }); else enter()
      } catch (e) {
        if (stop) return
        const refused = (e as { status?: number }).status === 403 // the PIN was changed meanwhile: these keys will never work, a new code is needed
        setErr(refused ? (e as Error).message : t('link.failed'))
        setRetry(() => () => { if (refused) { setRetry(null); setRound((n) => n + 1) } else finish(r) })
      }
    }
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
            await finish(r)
          } catch (e) { if ((e as { status?: number }).status === 410) setRound((n) => n + 1); else setErr((e as Error).message) }
        }
        tick()
      } catch (e) { setErr((e as Error).message) }
    })()
    return () => { stop = true; clearTimeout(timer) }
  }, [round]) // a language change must not start a new code

  if (choice) return <Which savedAt={choice.savedAt} hint={t('link.whichHint')} onTake={choice.take} onKeep={() => { setChoice(null); setRound((n) => n + 1) }} />
  return (
    <div className="weblink">
      <h2>{tx('Kompüterdə istifadə edin')}</h2>
      <ol>
        <li>{tx('Telefonda tətbiqə daxil olun')}</li>
        <li>{tx('Yuxarıda 💻 Web düyməsinə basın')}</li>
        <li>{tx('Bu QR-ı telefonun kamerası ilə oxudun və ya kodu yazın')}</li>
      </ol>
      {qr ? <img className="qr" src={qr} alt={tx('Qoşulma QR kodu')} width={260} height={260} /> : <p className="hint">{tx('Kod hazırlanır…')}</p>}
      {code && <p className="linkcode" aria-label={tx('Qoşulma kodu')}>{code.slice(0, 4)} {code.slice(4)}</p>}
      {err && <p className="error" role="alert">{tx(err)}</p>}
      {retry && <button className="primary big" onClick={retry}>{t('link.retry')}</button>}
      <p className="hint">{tx('Kod 3 dəqiqə etibarlıdır, sonra avtomatik yenilənir. Məlumat telefondan kompüterə şifrəli ötürülür.')}</p>
    </div>
  )
}
