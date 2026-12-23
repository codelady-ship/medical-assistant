import { Fragment, useEffect, useId, useRef, useState } from 'react'
import type { DialysisReading, Member } from '../types'
import { useI18n } from '../i18n/I18n'
import { isValidFin, normFin, uid } from '../store'
import { num, validate, type Draft } from '../dialysis/entry'
import type { PinResult } from '../pin'
import { allow, cancelDose, liveReadings, dayLog, findPatient, findRepeat, giveDose, hasConsent, localNow, mayConsent, myPatients, patientLog, withdraw, type DoseError, type GivenDose, type NurseData } from './nurse'
import { nurseStats, yearsWorked } from './stats'
import { WorkStats } from './WorkStats'
import { nurseText } from './text'
import { NurseName } from './NurseName'

const useText = () => nurseText(useI18n().lang)
/** Asks for the PIN again; shares the lock of the login screen. */
export type Sign = (pin: string) => Promise<PinResult>
type Change = (f: (d: NurseData) => NurseData) => void
/** The clock on the page: a field nobody edited must not keep the time when the page was opened. */
function useNow() {
  const [now, setNow] = useState(() => localNow())
  useEffect(() => { const id = setInterval(() => setNow(localNow()), 10_000); return () => clearInterval(id) }, [])
  return now
}
const clock = (at: string) => at.replace('T', ' ')

/** Reason + PIN (demo signature, shares the login lock). `onSigned` runs only after a right PIN. */
function SignBox({ sign, onSigned, onKeep }: { sign: Sign; onSigned: (reason: string) => void; onKeep: () => void }) {
  const s = useText()
  const [reason, setReason] = useState('')
  const [pin, setPin] = useState(''); const [state, setState] = useState<'' | 'busy' | 'wrong' | 'locked'>('')
  const alive = useRef(true); const box = useRef<HTMLDivElement>(null); const pinId = useId() // two boxes can be open on one page
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const go = async () => {
    setState('busy')
    const r = await sign(pin).catch((): PinResult => ({ ok: false, left: 0, lockedMs: 0 }))
    if (!alive.current) return // left the page, logged out or closed the box while the PIN was checked
    setPin('')
    if (!r.ok) return setState(r.lockedMs ? 'locked' : 'wrong')
    onSigned(reason)
  }
  // after the render that enables the PIN field again; only if the nurse is still at this signature:
  // keys meant for a dose must never land in another field
  useEffect(() => {
    if (state !== 'wrong' && state !== 'locked') return
    const a = document.activeElement
    if (a === document.body || (a && box.current?.contains(a))) document.getElementById(pinId)?.focus()
  }, [state, pinId])
  const busy = state === 'busy'
  return (
    <div role="group" aria-label={s.signTitle} className="signbox" ref={box}>
      <p className="hint">{s.signHint}</p>
      <label>{s.reason} <input autoFocus disabled={busy} value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} /></label>
      <label>{s.pin} <input id={pinId} disabled={busy} type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={(e) => { setPin(e.target.value.replace(/\D/g, '')); setState('') }} /></label>
      {(state === 'wrong' || state === 'locked') && <p className="error" role="alert">{state === 'locked' ? s.locked : s.wrongPin}</p>}
      <div className="row">
        <button onClick={go} disabled={reason.trim().length < 3 || pin.length !== 4 || busy}>{busy ? s.signing : s.confirmCancel}</button>
        <button disabled={busy} onClick={onKeep}>{s.keep}</button>
      </div>
    </div>
  )
}

/** After signing, the box is gone: take the focus to the status only if the nurse has not moved on to another field. */
const focusIfIdle = (el: HTMLElement | null) => setTimeout(() => { if (document.activeElement === document.body) el?.focus() })

/** Medicines given. `me` = a nurse who may cancel own entries; without it the list is read-only. */
function Log({ items, data, me, sign, nameOf, onChange }: { sign?: Sign; items: GivenDose[]; data: NurseData; me?: string; nameOf?: (id: string) => string; onChange?: Change }) {
  const s = useText()
  const [open, setOpen] = useState(''); const [msg, setMsg] = useState('')
  const status = useRef<HTMLParagraphElement>(null)
  const keep = (id: string) => { setOpen(''); setTimeout(() => document.getElementById('del-' + id)?.focus()) }
  const signed = (id: string, reason: string) => {
    if (!me) return
    onChange?.((cur) => cancelDose(cur, me, id, reason, localNow(), 'DEMO-PIN') ?? cur)
    setOpen(''); setMsg(s.deleted); focusIfIdle(status.current)
  }
  return (<>
    {me && <p role="status" tabIndex={-1} ref={status}>{msg}</p>}
    <ul className="doselog">
      {items.map((g) => (
        <li key={g.id} className={g.cancelled ? 'off' : undefined}>
          <p><b>{g.drug}</b>, {g.dose}{nameOf ? <> → <b>{nameOf(g.memberId)}</b></> : null}</p>
          <p className="msub">{clock(g.at)} · {s.by}: <NurseName name={g.nurseName ?? data.names[g.nurseFin]} fin={g.nurseFin} own={me === g.nurseFin} />{g.note ? ` · ${g.note}` : ''}</p>
          {g.cancelled && <p className="badge warn">{s.cancelled}: {g.cancelled.reason} · {clock(g.cancelled.at)} · {s.signed}</p>}
          {me === g.nurseFin && !g.cancelled && sign && (open === g.id
            ? <SignBox sign={sign} onSigned={(reason) => signed(g.id, reason)} onKeep={() => keep(g.id)} />
            : <button id={'del-' + g.id} aria-label={`${s.cancel}: ${g.drug}, ${clock(g.at)}`} onClick={() => { setOpen(g.id); setMsg('') }}>{s.cancel}</button>)}
        </li>
      ))}
    </ul>
  </>)
}

/** #103 dialysis sessions of one patient. The nurse who entered a session can cancel it (a typo); it stays, struck through. */
function Sessions({ rows, me, sign, onCancel }: { rows: DialysisReading[]; me: string; sign: Sign; onCancel: (id: string, reason: string) => void }) {
  const s = useText()
  const [open, setOpen] = useState(''); const [msg, setMsg] = useState('')
  const status = useRef<HTMLParagraphElement>(null)
  const label = (r: DialysisReading) => `${s.cancelSession}: ${r.date}, ${r.weightBefore} / ${r.weightAfter}`
  return (<>
    <p role="status" tabIndex={-1} ref={status}>{msg}</p>
    <div className="tablewrap" tabIndex={0} role="region" aria-label={s.dialysis}>
      <table>
        <thead><tr><th>{s.when}</th><th>{s.weight}</th><th>{s.bpBefore}</th><th>{s.bpAfter}</th><th>{s.pulse}</th><th>{s.source}</th><th><span className="sr-only">{s.cancelSession}</span></th></tr></thead>
        <tbody>{rows.map((r) => (<Fragment key={r.id}>
          <tr className={r.cancelled ? 'off' : undefined}>
            <td>{r.date}</td><td>{r.weightBefore} / {r.weightAfter}</td><td>{r.sysBefore}/{r.diaBefore}</td><td>{r.sysAfter}/{r.diaAfter}</td><td>{r.pulse}</td><td>{r.by ? s.nurse : s[r.source ?? 'PATIENT']}</td>
            <td>{r.cancelled ? <span className="badge warn">{s.cancelled}: {r.cancelled.reason} · {clock(r.cancelled.at)} · {s.signed}</span>
              : r.by === me && open !== r.id && <button id={'cs-' + r.id} aria-label={label(r)} onClick={() => { setOpen(r.id); setMsg('') }}>{s.cancel}</button>}</td>
          </tr>
          {open === r.id && <tr><td colSpan={7}>
            <SignBox sign={sign} onKeep={() => { setOpen(''); setTimeout(() => document.getElementById('cs-' + r.id)?.focus()) }}
              onSigned={(reason) => { onCancel(r.id, reason); setOpen(''); setMsg(s.sessionCancelled); focusIfIdle(status.current) }} />
          </td></tr>}
        </Fragment>))}</tbody>
      </table>
    </div>
  </>)
}

function GiveForm({ member, me, data, onChange }: { member: Member; me: string; data: NurseData; onChange: Change }) {
  const s = useText()
  const [drug, setDrug] = useState(''); const [dose, setDose] = useState(''); const [note, setNote] = useState('')
  const now = useNow(); const [own, setOwn] = useState<string | null>(null); const at = own ?? now // own = the nurse chose the time
  const [err, setErr] = useState<DoseError | ''>(''); const [ok, setOk] = useState(false)
  const text: Record<DoseError, string> = { 'no-access': s.eAccess, drug: s.eDrug, dose: s.eDose, time: s.eTime, future: s.eFuture, repeat: s.eRepeat }
  const earlier = err === 'repeat' ? findRepeat(data, { memberId: member.id, drug, at }) : undefined
  const edit = (set: (v: string) => void) => (e: { target: { value: string } }) => { set(e.target.value); setErr(''); setOk(false) }
  const save = (confirmed: boolean) => {
    const t = localNow(); const x = { memberId: member.id, drug, dose, note, at: own ?? t }; const id = uid()
    const r = giveDose(data, me, x, id, t, confirmed)
    if (typeof r === 'string') { setOk(false); return setErr(r) }
    onChange((cur) => { const n = giveDose(cur, me, x, id, t, true); return typeof n === 'string' ? cur : n })
    setErr(''); setOk(true); setDrug(''); setDose(''); setNote(''); setOwn(null)
  }
  return (
    <section className="card">
      <h3>{s.give}</h3>
      <p className="hint">{s.record}</p>
      <label>{s.drug} <input list="nurse-meds" value={drug} maxLength={100} onChange={edit(setDrug)} /></label>
      <datalist id="nurse-meds">{(member.meds ?? []).map((m) => <option key={m} value={m} />)}</datalist>
      <label>{s.dose} <input value={dose} maxLength={60} placeholder={s.doseHint} onChange={edit(setDose)} /></label>
      <label>{s.at} <input type="datetime-local" value={at} onChange={edit(setOwn)} /></label>
      <label>{s.note} <input value={note} maxLength={200} onChange={edit(setNote)} /></label>
      {err && err !== 'repeat' && <p className="error" role="alert">{text[err]}</p>}
      <p role="status">{ok ? s.saved : ''}</p>
      <button className="primary big" onClick={() => save(false)}>{s.save}</button>
      {err === 'repeat' && (
        <div className="alertbox warn" role="alert">
          <p>{s.eRepeat} {earlier && <b>{clock(earlier.at)}, {earlier.dose}, <NurseName name={earlier.nurseName ?? data.names[earlier.nurseFin]} fin={earlier.nurseFin} own={earlier.nurseFin === me} /></b>}</p>
          <p>{s.eRepeatAsk}</p>
          <button onClick={() => save(true)}>{s.again}</button>
        </div>
      )}
    </section>
  )
}

const EMPTY = { weightBefore: '', weightAfter: '', sysBefore: '', diaBefore: '', sysAfter: '', diaAfter: '', pulse: '', ufLiters: '' }

function SessionForm({ me, member, onAdd }: { me: string; member: Member; onAdd: (r: DialysisReading) => boolean }) {
  const s = useText()
  const [form, setForm] = useState(EMPTY); const now = useNow(); const [own, setOwn] = useState<string | null>(null); const date = own ?? now.slice(0, 10); const [bad, setBad] = useState(false)
  const [err, setErr] = useState(''); const [done, setDone] = useState(false); const [danger, setDanger] = useState(false) // the danger message stays until the next saved session
  const fields: [keyof typeof EMPTY, string][] = [['weightBefore', s.wBefore], ['weightAfter', s.wAfter], ['sysBefore', s.sysB], ['diaBefore', s.diaB], ['sysAfter', s.sysA], ['diaAfter', s.diaA], ['pulse', s.pulse], ['ufLiters', s.uf]]
  const save = () => {
    const d = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, num(v)])) as Draft
    const p = validate(d, date, localNow().slice(0, 10))[0]
    setDone(false)
    if (!date || p) return setErr(!date ? s.eTime : { required: s.eRequired, range: s.eRange, bp: s.eBp, future: s.eFutureDate, number: s.eNumber }[p.code])
    const isDanger = onAdd({ ...(d as DialysisReading), id: uid(), memberId: member.id, date, feelsBad: bad, note: '', by: me, source: 'CENTRE', verification: 'UNVERIFIED' })
    setErr(''); setForm(EMPTY); setBad(false); setOwn(null); setDone(true); setDanger(isDanger)
  }
  return (
    <details className="card">
      <summary><b>{s.add}</b></summary>
      <label>{s.when} <input type="date" value={date} onChange={(e) => setOwn(e.target.value)} /></label>
      <div className="nursegrid">
        {fields.map(([k, label]) => <label key={k}>{label} <input inputMode="decimal" value={form[k]} onChange={(e) => { setForm({ ...form, [k]: e.target.value }); setErr(''); setDone(false) }} /></label>)}
      </div>
      <label className="check"><input type="checkbox" checked={bad} onChange={(e) => setBad(e.target.checked)} /> {s.bad}</label>
      {err && <p className="error" role="alert">{err}</p>}
      {danger && <div className="alertbox danger" role="alert"><p>{s.danger}</p></div>}
      <p role="status">{done ? s.sessionSaved : ''}</p>
      <button className="primary big" onClick={save}>{s.saveSession}</button>
    </details>
  )
}

/** Nurse's home: find by FIN, patients who allowed access, today's medicines, and one patient's record. */
export function NurseDesk({ extra, sign, fin, members, readings, data, onChange, onAddReading, onCancelReading }: {
  extra?: (memberId: string) => React.ReactNode; sign: Sign; fin: string; members: Member[]; readings: DialysisReading[]; data: NurseData; onChange: Change; onAddReading: (r: DialysisReading) => boolean
  onCancelReading: (id: string, reason: string) => void
}) {
  const s = useText(); const { tx } = useI18n()
  const [query, setQuery] = useState(''); const [miss, setMiss] = useState(false); const [id, setId] = useState('')
  const now = useNow(); const [ownDay, setDay] = useState<string | null>(null); const day = ownDay ?? now.slice(0, 10)
  const head = useRef<HTMLHeadingElement>(null); const moved = useRef(false)
  useEffect(() => { if (moved.current) head.current?.focus() }, [id])
  const [name, setName] = useState(data.names[fin] ?? ''); const [named, setNamed] = useState<'' | 'ok' | 'bad'>('')
  const [since, setSince] = useState(String(data.since[fin] ?? ''))
  const saveProfile = () => {
    const y = Number(since)
    if (since && yearsWorked(y, new Date().getFullYear()) === null) return setNamed('bad')
    const years = { ...data.since }
    if (since) years[fin] = y; else delete years[fin]
    onChange((cur) => ({ ...cur, names: { ...cur.names, [fin]: name.trim() }, since: years })); setNamed('ok')
  }
  const of = (m: Member) => readings.filter((r) => r.memberId === m.id).sort((a, b) => b.date.localeCompare(a.date))
  const open = (m?: Member) => { setMiss(!m); setId(m?.id ?? ''); if (m) { moved.current = true; setQuery(''); window.scrollTo(0, 0) } }
  const search = () => open(findPatient(data, members, fin, normFin(query)))
  const patient = members.find((m) => m.id === id && hasConsent(data, m.id, fin))
  const list = myPatients(data, members, fin)
  const log = dayLog(data, fin, day); const valid = log.filter((g) => !g.cancelled)

  if (patient) return (
    <section className="nursedesk">
      <button onClick={() => setId('')}>← {s.back}</button>
      <h2 ref={head} tabIndex={-1}>{patient.name}</h2>
      <p className="msub">{tx('FİN')} {patient.fin}{patient.birthYear ? ` · ${s.born}: ${patient.birthYear}` : ''}</p>
      <p><b>{s.meds}:</b> {patient.meds?.length ? patient.meds.join(', ') : s.noMeds}</p>
      <GiveForm member={patient} me={fin} data={data} onChange={onChange} />
      <section className="card"><h3>{s.log}</h3>
        {patientLog(data, patient.id).length ? <Log items={patientLog(data, patient.id)} data={data} me={fin} sign={sign} onChange={onChange} /> : <p>{s.logEmpty}</p>}
      </section>
      {extra?.(patient.id)}
      <SessionForm me={fin} member={patient} onAdd={onAddReading} />
      <h3>{s.dialysis}</h3>
      <Sessions rows={of(patient)} me={fin} sign={sign} onCancel={onCancelReading} />
    </section>
  )
  return (
    <section className="nursedesk">
      <h2 ref={head} tabIndex={-1}>{s.title}</h2>
      <p className="hint">{s.demo}</p>
      <section className="card">
        <h3>{s.find}</h3>
        <label>{s.fin} <input value={query} maxLength={7} autoComplete="off" onChange={(e) => { setQuery(e.target.value.toUpperCase()); setMiss(false) }} onKeyDown={(e) => e.key === 'Enter' && search()} /></label>
        {miss && <p className="error" role="alert">{s.notFound}</p>}
        <button className="primary big" onClick={search}>{s.open}</button>
      </section>
      <section className="card">
        <h3>{s.mine}</h3>
        {!list.length ? <p>{s.none}</p> : <div className="list">{list.map((m) => (
          <button key={m.id} className="memberrow" onClick={() => open(m)}><span className="mname">{m.name}</span><span className="msub">{s.last}: {liveReadings(of(m))[0]?.date ?? s.noDialysis}</span></button>
        ))}</div>}
      </section>
      <section className="card daylog">
        <h3>{s.today}</h3>
        <label>{s.day} <input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label>
        <p>{s.count}: <b>{new Set(valid.map((g) => g.memberId)).size}</b> · {s.doses}: <b>{valid.length}</b></p>
        {day && log.length ? <Log items={log} data={data} me={fin} sign={sign} nameOf={(mid) => members.find((m) => m.id === mid)?.name ?? ''} onChange={onChange} /> : <p>{s.nobody}</p>}
      </section>
      <section className="card">
        <label>{s.yourName} <input value={name} maxLength={60} onChange={(e) => { setName(e.target.value); setNamed('') }} /></label>
        <p className="hint">{s.nameHint}</p>
        <label>{s.since} <input inputMode="numeric" maxLength={4} value={since} onChange={(e) => { setSince(e.target.value.replace(/\D/g, '')); setNamed('') }} /></label>
        {named === 'bad' && <p className="error" role="alert">{s.badYear}</p>}
        <p role="status">{named === 'ok' ? s.nameSaved : ''}</p>
        <button onClick={saveProfile}>{s.saveName}</button>
        <WorkStats nurse since={data.since[fin]} stats={nurseStats(data, readings, fin)} />
      </section>
    </section>
  )
}

/** Read-only list for a psychologist the patient has allowed. */
export function GivenList({ memberId, data }: { memberId: string; data: NurseData }) {
  const s = useText(); const { lang } = useI18n(); const items = patientLog(data, memberId)
  return <div lang={lang} className="nursecard"><h3>{s.log}</h3>{items.length ? <Log items={items} data={data} /> : <p>{s.logEmpty}</p>}</div>
}

/** On the patient's page: medicines given, and (patient or account owner only) which nurses may see and write. */
export function NurseCard({ member, fin, data, onChange }: { member: Member; fin: string; data: NurseData; onChange: Change }) {
  const s = useText(); const { tx } = useI18n()
  const [nurse, setNurse] = useState(''); const [bad, setBad] = useState(false)
  const items = patientLog(data, member.id); const given = data.consents.filter((c) => c.memberId === member.id)
  const add = () => {
    const f = normFin(nurse)
    if (!isValidFin(f) || f === member.fin) return setBad(true)
    onChange((cur) => allow(cur, member, fin, f, localNow().slice(0, 10))); setNurse('')
  }
  return (
    <section className="card nursecard">
      <h3>{s.log}</h3>
      {items.length ? <Log items={items} data={data} /> : <p>{s.logEmpty}</p>}
      {mayConsent(member, fin) && <>
        <h3>{s.allowTitle}</h3>
        <p className="hint">{s.allowHint}</p>
        {given.length ? <ul aria-label={s.allowed}>{given.map((c) => (
          <li key={c.nurseFin} className="row"><span><NurseName name={data.names[c.nurseFin]} fin={c.nurseFin} /> · {tx('FİN')} {c.nurseFin} · {c.at}</span>
            <button onClick={() => onChange((cur) => withdraw(cur, member, fin, c.nurseFin))}>{s.withdraw}</button></li>
        ))}</ul> : <p>{s.nobodyAllowed}</p>}
        <label>{s.nurseFin} <input value={nurse} maxLength={7} autoComplete="off" onChange={(e) => { setNurse(e.target.value.toUpperCase()); setBad(false) }} /></label>
        {bad && <p className="error" role="alert">{s.badFin}</p>}
        <button className="primary" onClick={add}>{s.allow}</button>
      </>}
    </section>
  )
}
