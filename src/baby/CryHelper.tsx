import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../i18n/I18n'
import { analyzeCry, assessCry, audioHints, EMPTY_CONTEXT, syntheticCry, type AudioHint, type CryContext, type CryResult, type DoctorFlag, type Emergency, type Sign } from './cry'
import { AGE_OPTS, type CryVideo, DOCTOR, EMERGENCY, FEED_OPTS, REASON_TITLE, SIGNS, SOURCES, TIPS, UI, WHY, YN } from './cryContent'

const MAX_SEC = 10

/** Körpə ağlaması köməkçisi (#46). Səs yalnız cihazda təhlil olunur; heç bir şəbəkə sorğusu yoxdur. */
export function CryHelper({ onBack }: { onBack: () => void }) {
  const { lang } = useI18n()
  const tr = (l: { az: string; en: string }, vars: Record<string, string | number> = {}) =>
    l[lang].replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''))

  const [ctx, setCtx] = useState<CryContext>(EMPTY_CONTEXT)
  const [hints, setHints] = useState<AudioHint[]>([])
  /** Səsin mənbəyi/vəziyyəti — testlər üçün də görünür (data-audio) */
  const [audio, setAudio] = useState<'decoded' | 'failed' | 'synthetic' | ''>('')
  const [rec, setRec] = useState<{ left: number } | null>(null)
  /** 'asking': mikrofon icazəsi gözlənilir (suallar işləyir); 'analysing': səs təhlil olunur */
  const [phase, setPhase] = useState<'' | 'asking' | 'analysing'>('')
  const [micMsg, setMicMsg] = useState('')
  const [result, setResult] = useState<CryResult | null>(null)
  const stopRef = useRef<() => void>(() => {})
  const resultRef = useRef<HTMLDivElement>(null)
  /** Hər yeni yazı / "yenidən başla" / ekrandan çıxış nəsli artırır; köhnə yazının gec gələn nəticəsi atılır */
  const gen = useRef(0)

  useEffect(() => () => { gen.current++; stopRef.current() }, [])
  useEffect(() => { if (result) resultRef.current?.focus() }, [result])

  const runAnalysis = (samples: Float32Array, rate: number) => setHints(audioHints(analyzeCry(samples, rate)))

  const record = async () => {
    if (rec || phase) return
    setMicMsg('')
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setMicMsg(tr(UI.micMissing)); return }
    const my = ++gen.current
    setPhase('asking')
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    } catch { if (my === gen.current) { setMicMsg(tr(UI.micDenied)); setPhase('') } return }
    const release = () => stream.getTracks().forEach((t) => t.stop())
    // İcazə gələnə qədər istifadəçi ekrandan çıxıb və ya yenidən başlayıbsa — mikrofonu dərhal bağla
    if (my !== gen.current) { release(); return }
    const chunks: Blob[] = []
    let mr: MediaRecorder
    let timer = 0
    try {
      mr = new MediaRecorder(stream)
      mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
      mr.onstop = async () => {
        release()
        if (my === gen.current) setPhase('analysing')
        try {
          const ac = new AudioContext()
          const buf = await ac.decodeAudioData(await new Blob(chunks).arrayBuffer())
          const h = audioHints(analyzeCry(buf.getChannelData(0), buf.sampleRate))
          await ac.close()
          if (my === gen.current) { setHints(h); setAudio('decoded') }
        } catch { if (my === gen.current) { setHints(['unclear']); setAudio('failed') } }
        chunks.length = 0 // səs yaddaşda saxlanmır
        if (my === gen.current) setPhase('')
      }
      mr.start()
    } catch { release(); if (my === gen.current) { setMicMsg(tr(UI.micMissing)); setPhase('') } return }
    const end = () => { clearInterval(timer); stopRef.current = () => {}; if (mr.state !== 'inactive') mr.stop(); else release(); setRec(null) }
    stopRef.current = end
    let left = MAX_SEC
    setPhase('')
    setRec({ left })
    timer = window.setInterval(() => { left -= 1; if (left <= 0) end(); else setRec({ left }) }, 1000)
  }

  const demo = () => { const rate = 16000; runAnalysis(syntheticCry(rate), rate); setAudio('synthetic') }

  const toggle = <K extends 'signs' | 'emergency' | 'doctor'>(key: K, v: CryContext[K][number]) =>
    setCtx((c) => {
      const list = c[key] as string[]
      return { ...c, [key]: list.includes(v) ? list.filter((x) => x !== v) : [...list, v] }
    })

  const reset = () => { gen.current++; stopRef.current(); setPhase(''); setRec(null); setCtx(EMPTY_CONTEXT); setHints([]); setAudio(''); setResult(null); setMicMsg('') }
  const working = !!rec || phase !== ''
  /** Nəticə: icazə gözlənilərkən də işləyir — gözlənilən yazı ləğv olunur (gec gələn axın dərhal bağlanır) */
  const show = () => { if (phase === 'asking') { gen.current++; setPhase('') } setResult(assessCry(ctx, hints)) }

  return (
    <section className="cry">
      <button className="big" onClick={onBack}>{tr(UI.back)}</button>
      <h2>👶 {tr(UI.title)}</h2>
      <p>{tr(UI.lead)}</p>
      <p className="hint" role="note">{tr(UI.notDiagnosis)}</p>

      {!result && (
        <>
          <div className="card">
            <h3>{tr(UI.step1)}</h3>
            <p className="hint">{tr(UI.privacy)}</p>
            <div className="row">
              {rec
                ? <button className="primary big" onClick={() => stopRef.current()}>{tr(UI.stop)}</button>
                : <button className="primary big" onClick={record} disabled={phase !== ''}>{tr(UI.record)}</button>}
              <button className="big" onClick={demo} disabled={working}>{tr(UI.demo)}</button>
            </div>
            <p aria-live="polite">{rec ? tr(UI.recording, { n: rec.left }) : micMsg}</p>
            <div className="cryheard-live" aria-live="polite">
              {hints.length > 0 && (
                <div className="cryheard" data-audio={audio}>
                  <b>{tr(UI.heard)}:</b> {hints.map((h) => tr(UI.hint[h])).join('; ')}
                </div>
              )}
            </div>
          </div>

          <fieldset className="card section-danger">
            <legend><h3>{tr(UI.step2)}</h3></legend>
            {(Object.keys(EMERGENCY) as Emergency[]).map((k) => (
              <label key={k} className="crycheck">
                <input type="checkbox" checked={ctx.emergency.includes(k)} onChange={() => toggle('emergency', k)} />{tr(EMERGENCY[k])}
              </label>
            ))}
            {ctx.emergency.length > 0 && (
              <div className="alertbox danger" role="alert">
                <h3>{tr(UI.emergencyTitle)}</h3>
                <p>{tr(UI.emergencyNow)}</p>
                <a className="primary big" href="tel:103">{tr(UI.call)}</a>
              </div>
            )}
          </fieldset>

          <div className="card">
            <h3>{tr(UI.step3)}</h3>
            <Radio name="age" label={tr(UI.age)} opts={AGE_OPTS} value={ctx.age} onPick={(v) => setCtx({ ...ctx, age: v })} tr={tr} />
            <Radio name="lastFeed" label={tr(UI.lastFeed)} opts={FEED_OPTS} value={ctx.lastFeed} onPick={(v) => setCtx({ ...ctx, lastFeed: v })} tr={tr} />
            <Radio name="burped" label={tr(UI.burped)} opts={YN} value={ctx.burped} onPick={(v) => setCtx({ ...ctx, burped: v })} tr={tr} />
            <Radio name="wetNappy" label={tr(UI.wetNappy)} opts={YN} value={ctx.wetNappy} onPick={(v) => setCtx({ ...ctx, wetNappy: v })} tr={tr} />
            <Radio name="awakeOver1h" label={tr(UI.awake)} opts={YN} value={ctx.awakeOver1h} onPick={(v) => setCtx({ ...ctx, awakeOver1h: v })} tr={tr} />
            <fieldset className="cryq">
              <legend>{tr(UI.signs)}</legend>
              {(Object.keys(SIGNS) as Sign[]).map((k) => (
                <label key={k} className="crycheck">
                  <input type="checkbox" checked={ctx.signs.includes(k)} onChange={() => toggle('signs', k)} />{tr(SIGNS[k])}
                </label>
              ))}
            </fieldset>
            <fieldset className="cryq">
              <legend>{tr(UI.doctorQ)}</legend>
              {(Object.keys(DOCTOR) as DoctorFlag[]).map((k) => (
                <label key={k} className="crycheck">
                  <input type="checkbox" checked={ctx.doctor.includes(k)} onChange={() => toggle('doctor', k)} />{tr(DOCTOR[k])}
                </label>
              ))}
            </fieldset>
            <button className="primary big" onClick={show} disabled={!!rec || phase === 'analysing'}>{tr(UI.show)}</button>
          </div>
        </>
      )}

      {result && (
        <div ref={resultRef} tabIndex={-1} className="cryresult">
          {result.kind === 'emergency' ? (
            <div className="alertbox danger" role="alert">
              <h3>{tr(UI.emergencyTitle)}</h3>
              <p>{tr(UI.emergencyText)}</p>
              <ul>{result.flags.map((f) => <li key={f}>{tr(EMERGENCY[f])}</li>)}</ul>
              <a className="primary big" href="tel:103">{tr(UI.call)}</a>
            </div>
          ) : (
            <>
              {result.doctor.length > 0 && (
                <div className="alertbox warn" role="status">
                  <h3>{tr(UI.doctorTitle)}</h3>
                  <ul>{result.doctor.map((d) => <li key={d}>{tr(DOCTOR[d])}</li>)}</ul>
                </div>
              )}
              {result.highPitch && <p className="alertbox warn">{tr(UI.highPitchNote)}</p>}
              <h3>{tr(UI.resultTitle)}</h3>
              {result.audioUsed && <p className="hint">{tr(UI.audioUsed)}</p>}
              <ol className="cryreasons">
                {result.reasons.map(({ reason, why }) => {
                  const tip = TIPS[reason]
                  return (
                    <li key={reason} className="card">
                      <h4>{tr(REASON_TITLE[reason])}</h4>
                      <p><b>{tr(UI.why)}:</b></p>
                      <ul>{why.map((w) => <li key={w}>{tr(WHY[w])}</li>)}</ul>
                      <p><b>{tr(UI.tryThis)}:</b></p>
                      <ul>{tip.tips.map((t, i) => <li key={i}>{tr(t)}</li>)}</ul>
                      {tip.video && <ClickVideo v={tip.video} lang={lang} tr={tr} />}
                    </li>
                  )
                })}
              </ol>
              {ctx.age !== 'gt6m' && <p className="hint">{tr(UI.colic)}</p>}
            </>
          )}
          <p className="alertbox warn">{tr(UI.neverShake)}</p>
          <button className="big" onClick={reset}>{tr(UI.again)}</button>
        </div>
      )}

      <h3>{tr(UI.sources)}</h3>
      <ul className="sources">
        {SOURCES.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{tr(s.name)}</a></li>)}
      </ul>
      <p className="hint">{tr(UI.pending)}</p>
    </section>
  )
}

type L = { az: string; en: string }
function Radio<T extends string>({ name, label, opts, value, onPick, tr }: { name: string; label: string; opts: { v: T; l: L }[]; value: T; onPick: (v: T) => void; tr: (l: L) => string }) {
  return (
    <fieldset className="cryq">
      <legend>{label}</legend>
      <div className="chips">
        {opts.map((o) => (
          <label key={o.v} className={'chipbtn' + (value === o.v ? ' on' : '')}>
            <input type="radio" name={name} checked={value === o.v} onChange={() => onPick(o.v)} /> {tr(o.l)}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** Video yalnız düyməni basanda yüklənir — əvvəlcədən YouTube-a heç bir sorğu getmir */
function ClickVideo({ v, lang, tr }: { v: CryVideo; lang: 'az' | 'en'; tr: (l: L) => string }) {
  const [on, setOn] = useState(false)
  return (
    <figure className="video">
      {on ? (
        <div className="frame">
          <iframe src={`https://www.youtube-nocookie.com/embed/${v.id}?hl=${lang}&cc_load_policy=1&cc_lang_pref=${lang}&rel=0`}
            title={tr(v.title)} allowFullScreen allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" />
        </div>
      ) : (
        <button className="big" onClick={() => setOn(true)}>{tr(UI.loadVideo)}</button>
      )}
      <figcaption><b>{tr(UI.video)}:</b> {tr(v.title)} · <span className="msub">{v.channel}</span>{!on && <><br /><span className="msub">{tr(UI.videoPrivacy)}</span></>}</figcaption>
    </figure>
  )
}
