import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../i18n/I18n'
import { analyzeCry, assessCry, audioHints, EMPTY_CONTEXT, syntheticCry, type AudioHint, type CryContext, type CryResult, type DoctorFlag, type Emergency, type Sign } from './cry'
import { AGE_OPTS, DOCTOR, EMERGENCY, FEED_OPTS, REASON_TITLE, SIGNS, SOURCES, TIPS, UI, WHY, YN } from './cryContent'

const MAX_SEC = 10

/** Körpə ağlaması köməkçisi (#46). Səs yalnız cihazda təhlil olunur; heç bir şəbəkə sorğusu yoxdur. */
export function CryHelper({ onBack }: { onBack: () => void }) {
  const { lang } = useI18n()
  const tr = (l: { az: string; en: string }, vars: Record<string, string | number> = {}) =>
    l[lang].replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''))

  const [ctx, setCtx] = useState<CryContext>(EMPTY_CONTEXT)
  const [hints, setHints] = useState<AudioHint[]>([])
  const [rec, setRec] = useState<{ left: number } | null>(null)
  const [micMsg, setMicMsg] = useState('')
  const [result, setResult] = useState<CryResult | null>(null)
  const stopRef = useRef<() => void>(() => {})
  const resultRef = useRef<HTMLDivElement>(null)

  useEffect(() => () => stopRef.current(), [])
  useEffect(() => { if (result) resultRef.current?.focus() }, [result])

  const runAnalysis = (samples: Float32Array, rate: number) => setHints(audioHints(analyzeCry(samples, rate)))

  const record = async () => {
    setMicMsg('')
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setMicMsg(tr(UI.micMissing)); return }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    } catch { setMicMsg(tr(UI.micDenied)); return }
    const chunks: Blob[] = []
    const mr = new MediaRecorder(stream)
    mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
    let timer = 0
    const end = () => { clearInterval(timer); if (mr.state !== 'inactive') mr.stop(); stream.getTracks().forEach((t) => t.stop()); setRec(null) }
    stopRef.current = end
    mr.onstop = async () => {
      try {
        const ac = new AudioContext()
        const buf = await ac.decodeAudioData(await new Blob(chunks).arrayBuffer())
        runAnalysis(buf.getChannelData(0), buf.sampleRate)
        await ac.close()
      } catch { setHints(['unclear']) }
      chunks.length = 0 // səs yaddaşda saxlanmır
    }
    mr.start()
    let left = MAX_SEC
    setRec({ left })
    timer = window.setInterval(() => { left -= 1; if (left <= 0) end(); else setRec({ left }) }, 1000)
  }

  const demo = () => { const rate = 16000; runAnalysis(syntheticCry(rate), rate) }

  const toggle = <K extends 'signs' | 'emergency' | 'doctor'>(key: K, v: CryContext[K][number]) =>
    setCtx((c) => {
      const list = c[key] as string[]
      return { ...c, [key]: list.includes(v) ? list.filter((x) => x !== v) : [...list, v] }
    })

  const reset = () => { setCtx(EMPTY_CONTEXT); setHints([]); setResult(null); setMicMsg('') }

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
                : <button className="primary big" onClick={record}>{tr(UI.record)}</button>}
              <button className="big" onClick={demo} disabled={!!rec}>{tr(UI.demo)}</button>
            </div>
            <p aria-live="polite">{rec ? tr(UI.recording, { n: rec.left }) : micMsg}</p>
            {hints.length > 0 && (
              <div className="cryheard" aria-live="polite">
                <b>{tr(UI.heard)}:</b> {hints.map((h) => tr(UI.hint[h])).join('; ')}
              </div>
            )}
          </div>

          <div className="card section-danger">
            <h3>{tr(UI.step2)}</h3>
            {(Object.keys(EMERGENCY) as Emergency[]).map((k) => (
              <label key={k} className="crycheck">
                <input type="checkbox" checked={ctx.emergency.includes(k)} onChange={() => toggle('emergency', k)} />{tr(EMERGENCY[k])}
              </label>
            ))}
          </div>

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
            <button className="primary big" onClick={() => setResult(assessCry(ctx, hints))}>{tr(UI.show)}</button>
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
              {(result.doctor.length > 0 || result.highPitch) && (
                <div className="alertbox warn" role="status">
                  <h3>{tr(UI.doctorTitle)}</h3>
                  <ul>
                    {result.doctor.map((d) => <li key={d}>{tr(DOCTOR[d])}</li>)}
                    {result.highPitch && <li>{tr(UI.highPitchNote)}</li>}
                  </ul>
                </div>
              )}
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
                      {tip.video && (
                        <figure className="video">
                          <div className="frame">
                            <iframe src={`https://www.youtube-nocookie.com/embed/${tip.video.id}?hl=${lang}&cc_load_policy=1&cc_lang_pref=${lang}&rel=0`}
                              title={tr(tip.video.title)} loading="lazy" allowFullScreen allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" />
                          </div>
                          <figcaption><b>{tr(UI.video)}:</b> {tr(tip.video.title)} · <span className="msub">{tip.video.channel}</span></figcaption>
                        </figure>
                      )}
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
