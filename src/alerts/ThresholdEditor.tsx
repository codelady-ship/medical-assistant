import { useState } from 'react'
import type { Limits } from '../rules'
import type { LimitSet, Member, Notice } from '../types'
import { CancelledMark } from '../Alarm'
import { activeLimits, approveLimits, draftLimits, validateLimits, versionsOf, type LimitProblem } from './limits'

const FIELDS: { k: keyof Limits; label: string; unit: string }[] = [
  { k: 'sysHigh', label: 'Yuxarı təzyiq — yüksək həddi', unit: 'mmHg' },
  { k: 'sysLow', label: 'Yuxarı təzyiq — aşağı həddi', unit: 'mmHg' },
  { k: 'pulseHigh', label: 'Nəbz — yüksək həddi', unit: '/dəq' },
  { k: 'pulseLow', label: 'Nəbz — aşağı həddi', unit: '/dəq' },
  { k: 'gainWarnKg', label: 'Dializlər arası çəki artımı — diqqət', unit: 'kq' },
  { k: 'gainDangerKg', label: 'Dializlər arası çəki artımı — təcili', unit: 'kq' },
]
const PROBLEM: Record<LimitProblem, string> = {
  range: 'Dəyərlərdən biri mümkün aralıqdan kənardır — yazılışı yoxlayın',
  order: 'Aşağı hədd yüksək həddən kiçik olmalıdır',
  note: 'Səbəbi / mənbəni yazın',
}
const APPROVE: Record<string, string> = {
  'same-clinician': 'Layihəni yazan həkim özü təsdiqləyə bilməz — başqa həkim təsdiqləməlidir',
  'not-draft': 'Bu versiya artıq təsdiqlənib', 'not-found': 'Versiya tapılmadı',
}

const texts = (L: Limits) => Object.fromEntries(FIELDS.map((f) => [f.k, String(L[f.k])])) as Record<keyof Limits, string>

/**
 * #8 A095/B155 — doctor sets patient-specific limits; a second clinician approves (four-eyes).
 * The app never proposes a value: the form starts from the current limits, the doctor decides.
 */
export function ThresholdEditor({ member, sets, me, today, onChange }: {
  member: Member; sets: LimitSet[]; me: string; today: string; onChange: (next: LimitSet[]) => void
}) {
  const { L, source, active } = activeLimits(sets, member.id)
  const [v, setV] = useState(() => texts(L))
  // Other limits became active: the form starts from them again, so the next draft cannot bring the old values back
  const [from, setFrom] = useState(active?.id)
  if (from !== active?.id) { setFrom(active?.id); setV(texts(L)) }
  const [note, setNote] = useState('')
  const [err, setErr] = useState<string[]>([])
  const versions = versionsOf(sets, member.id)
  const draft = versions.find((s) => s.status === 'draft')

  const save = () => {
    const values = Object.fromEntries(FIELDS.map((f) => [f.k, Number(v[f.k].replace(',', '.'))])) as Limits
    const p = validateLimits(values, note)
    setErr(p.map((x) => PROBLEM[x]))
    if (p.length) return
    onChange(draftLimits(sets, member.id, values, note, me, today, crypto.randomUUID()))
    setNote('')
  }
  const approve = (id: string) => {
    const r = approveLimits(sets, id, me, today)
    if (typeof r === 'string') return setErr([APPROVE[r]])
    setErr([]); onChange(r)
  }

  return (
    <div className="card thresholds">
      <h3>Pasiyentə xas hədlər</h3>
      <p>İndi işləyən: <b>{source}</b>{active ? ` · təsdiq: ${active.approvedBy}, ${active.approvedAt}` : ' — həkim hədləri təyin edilməyib, demo hədlər göstərilir'}</p>
      {draft && (
        <div className="alertbox warn" role="status">
          <p>Təsdiq gözləyən layihə: v{draft.version} ({draft.draftBy}, {draft.draftAt}) — {draft.note}</p>
          <p className="hint">{FIELDS.map((f) => `${f.label}: ${draft.values[f.k]} ${f.unit}`).join(' · ')}</p>
          <button className="primary" onClick={() => approve(draft.id)}>Layihəni təsdiqlə (v{draft.version})</button>
        </div>
      )}
      <fieldset>
        <legend>Yeni versiya layihəsi</legend>
        {FIELDS.map((f) => (
          <label key={f.k}>{f.label} ({f.unit})
            <input inputMode="decimal" value={v[f.k]} onChange={(e) => setV({ ...v, [f.k]: e.target.value })} />
          </label>
        ))}
        <label>Səbəb / mənbə <input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></label>
        {err.length > 0 && <div role="alert"><ul className="errors">{err.map((e) => <li key={e}>{e}</li>)}</ul></div>}
        <button className="primary" onClick={save}>Layihəni saxla</button>
        <p className="hint">Sistem hədd təklif etmir. Layihə başqa həkim təsdiqləyənə qədər işləmir; hər versiya saxlanılır.</p>
      </fieldset>
      {versions.length > 0 && (
        <details>
          <summary>Versiyalar ({versions.length})</summary>
          <ul>{versions.map((s) => <li key={s.id}>v{s.version} · {s.status} · {s.draftBy} {s.draftAt}{s.approvedBy ? ` → ${s.approvedBy} ${s.approvedAt}` : ''} — {s.note}</li>)}</ul>
        </details>
      )}
    </div>
  )
}

/** #8 B144/B154 — doctor view of this patient's alerts with acknowledgement. */
export function DoctorAlerts({ notices, me, onAck }: { notices: Notice[]; me: string; onAck: (id: string) => void }) {
  if (!notices.length) return null
  return (
    <div className="card doctoralerts">
      <h3>Xəbərdarlıqlar</h3>
      <ul>
        {[...notices].sort((a, b) => b.date.localeCompare(a.date)).map((n) => (
          <li key={n.id}>
            <span className={'badge ' + n.level}>{n.level === 'danger' ? 'Təcili' : 'Diqqət'}</span> {n.date} — {n.text} <CancelledMark n={n} />
            {n.readBy.includes(me) ? <span className="hint"> · qəbul etdiniz</span> : <button onClick={() => onAck(n.id)}>Qəbul etdim</button>}
          </li>
        ))}
      </ul>
      <p className="hint">Xəbərdarlıqdır, diaqnoz deyil; qərar həkimindir.</p>
    </div>
  )
}
