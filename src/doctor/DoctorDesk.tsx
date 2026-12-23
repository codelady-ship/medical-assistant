import { localNow } from '../nurse/nurse'
import { useState } from 'react'
import type { DialysisReading, Member, Notice } from '../types'
import { NOTE_TYPES, addNote, dashboard, editNote, type ClinicalNote, type NoteError } from './doctor'

/** #9 A111/B157 — "My patients": unacknowledged alerts, last session, missing data. */
export function MyPatients({ members, ids, readings, notices, fin, today, onOpen }: {
  members: Member[]; ids: string[]; readings: DialysisReading[]; notices: Notice[]; fin: string; today: string; onOpen: (id: string) => void
}) {
  const rows = dashboard(members, ids, readings, notices, fin, today)
  return (
    <section className="card mypatients">
      <h2>Mənim pasiyentlərim</h2>
      {rows.length === 0 ? <p>Hələ pasiyent yoxdur. FİN ilə tapdığınız pasiyent burada görünəcək.</p> : (
        <ul className="list">
          {rows.map(({ member, last, missing, openAlerts }) => (
            <li key={member.id}>
              <button className="memberrow" onClick={() => onOpen(member.id)}>
                <span className="mname">{member.name}</span>
                <span className="msub">Son seans: {last ?? '—'}{missing ? ' · məlumat çatışmır (4+ gün)' : ''}</span>
                {openAlerts > 0 ? <span className="badge danger">{openAlerts} xəbərdarlıq</span> : <span className="badge ok">Yeni xəbərdarlıq yoxdur</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="hint">"Məlumat çatışmır" — keyfiyyət işarəsidir, klinik qiymətləndirmə deyil.</p>
    </section>
  )
}

const ERR: Record<NoteError, string> = {
  empty: 'Qeyd boş ola bilməz', 'too-long': 'Qeyd çox uzundur (4000 simvol)', 'not-author': 'Yalnız müəllif dəyişə bilər',
  stale: 'Qeyd başqa yerdə dəyişib — səhifəni yeniləyin', 'not-found': 'Qeyd tapılmadı',
}

/** #9 B153/A127 — clinician notes; only the author edits. */
export function ClinicalNotes({ memberId, notes, me, onChange }: { memberId: string; notes: ClinicalNote[]; me: string; onChange: (n: ClinicalNote[]) => void }) {
  const [text, setText] = useState('')
  const [type, setType] = useState<ClinicalNote['type']>('izləmə')
  const [err, setErr] = useState('')
  const [editing, setEditing] = useState<{ id: string; version: number; text: string } | null>(null)
  const mine = notes.filter((n) => n.memberId === memberId).sort((a, b) => b.at.localeCompare(a.at))
  const save = () => {
    const r = addNote(notes, { id: crypto.randomUUID(), memberId, by: me, type, text, at: new Date().toISOString() })
    if (typeof r === 'string') return setErr(ERR[r])
    setErr(''); setText(''); onChange(r)
  }
  const saveEdit = () => {
    if (!editing) return
    const r = editNote(notes, editing.id, me, editing.version, editing.text)
    if (typeof r === 'string') return setErr(ERR[r])
    setErr(''); setEditing(null); onChange(r)
  }
  return (
    <div className="card clinicalnotes">
      <h3>Klinik qeydlər</h3>
      {mine.length === 0 && <p>Qeyd yoxdur.</p>}
      <ul>
        {mine.map((n) => (
          <li key={n.id}>
            <b>{localNow(new Date(n.at)).slice(0, 10)}</b> · {n.type} · {n.by}{n.version > 0 ? ` · düzəliş v${n.version}` : ''}
            {editing?.id === n.id ? (
              <>
                <label>Qeydi düzəlt <textarea value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })} /></label>
                <button className="primary" onClick={saveEdit}>Yadda saxla</button>
                <button onClick={() => setEditing(null)}>Ləğv et</button>
              </>
            ) : (
              <>
                <p>{n.text}</p>
                {n.by === me && <button onClick={() => setEditing({ id: n.id, version: n.version, text: n.text })}>Düzəlt</button>}
              </>
            )}
          </li>
        ))}
      </ul>
      <label>Növ <select value={type} onChange={(e) => setType(e.target.value as ClinicalNote['type'])}>{NOTE_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
      <label>Yeni qeyd <textarea value={text} maxLength={4000} onChange={(e) => setText(e.target.value)} /></label>
      {err && <p className="error" role="alert">{err}</p>}
      <button className="primary" onClick={save}>Qeydi əlavə et</button>
    </div>
  )
}
