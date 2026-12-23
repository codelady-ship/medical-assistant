import { useState } from 'react'
import { useI18n } from '../i18n/I18n'
import type { DialysisReading, Member, Pro } from '../types'
import { bookable, isVerifiedPro } from '../directory/directory'
import { CALCULATORS, CRISIS_CONTACTS, METRIC, crisisCheck, TEMPLATES, grant, hasGrant, latest, revoke, visibleNotes, type PsychData, type TemplateKey, type Tier, type Viewer } from './psych'

const TIER_TEXT: Record<Tier, string> = { private: 'Şəxsi (yalnız müəllif)', 'shared-summary': 'Pasiyentlə paylaşılan xülasə', safety: 'Həkim üçün təhlükəsizlik məlumatı' }
const id = () => Math.random().toString(36).slice(2, 10)

/** #12 A156/A157/A160/A162 — psychologist workspace: only patients who granted access are listed. */
export function PsychWorkspace({ fin, pros, members, data, today, onChange, extra }: {
  extra?: (memberId: string) => React.ReactNode
  fin: string; pros: Pro[]; members: Member[]; data: PsychData; today: string; onChange: (d: PsychData) => void
}) {
  const verified = isVerifiedPro(pros, fin)
  const mine = verified ? members.filter((m) => hasGrant(data, m.id, fin, 'psychology')) : []
  const [sel, setSel] = useState<string>('')
  const [tier, setTier] = useState<Tier>('private')
  const [body, setBody] = useState('')
  const [hw, setHw] = useState('')
  const m = mine.find((x) => x.id === sel) ?? mine[0]
  const notes = m ? visibleNotes(data, m.id, { fin, role: 'psychologist', isPatient: false }) ?? [] : []
  return (
    <section className="card" aria-labelledby="pw-h">
      <h2 id="pw-h">Psixoloq iş sahəsi</h2>
      <p className="msub">Yalnız sizə giriş vermiş pasiyentlər görünür. Qeydlər dəyişdirilmir və ümumi tibbi tarixçədə göstərilmir. Psixoloq resept yaza bilməz.</p>
      {!mine.length ? <p role="status">{verified ? 'Hələ heç bir pasiyent sizə giriş verməyib.' : 'Profiliniz təsdiqli deyil — pasiyent məlumatları açılmır.'}</p> : (
        <>
          <label htmlFor="pw-p">Pasiyent</label>
          <select id="pw-p" value={m?.id} onChange={(e) => setSel(e.target.value)}>
            {mine.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <ul aria-label="Psixoloji qeydlər" className="list">
            {notes.map((n) => <li key={n.id}><span className="badge">{TIER_TEXT[n.tier]}</span> {n.body} <small>{n.at}</small></li>)}
          </ul>
          {m && extra?.(m.id)}
          <label htmlFor="pw-tier">Qeydin səviyyəsi</label>
          <select id="pw-tier" value={tier} onChange={(e) => setTier(e.target.value as Tier)}>
            {(Object.keys(TIER_TEXT) as Tier[]).map((t) => <option key={t} value={t}>{TIER_TEXT[t]}</option>)}
          </select>
          <label htmlFor="pw-body">Qeyd</label>
          <textarea id="pw-body" value={body} onChange={(e) => setBody(e.target.value)} />
          {crisisCheck(body) && (
            <div className="alertbox danger" role="alert">
              <b>Böhran protokolu:</b> {crisisCheck(body) === 'violence' ? 'zorakılıq əlaməti' : 'özünə zərər əlaməti'} — təhlükəsizlik planı və yönləndirmə:{' '}
              {CRISIS_CONTACTS.map((c) => <a key={c.number} className="callbtn" href={'tel:' + c.number.replace(' ', '')}>{c.number} {c.az}</a>)}
            </div>
          )}
          <button disabled={!body.trim() || !m} onClick={() => {
            onChange({ ...data, notes: [...data.notes, { id: id(), memberId: m!.id, authorFin: fin, tier, body: body.trim(), at: today }] })
            setBody('')
          }}>Qeydi saxla</button>
          <label htmlFor="pw-hw">Ev tapşırığı</label>
          <input id="pw-hw" value={hw} onChange={(e) => setHw(e.target.value)} />
          <button disabled={hw.trim().length < 2 || !m} onClick={() => {
            onChange({ ...data, homework: [...data.homework, { id: id(), memberId: m!.id, psyFin: fin, title: hw.trim() }] })
            setHw('')
          }}>Tapşırıq ver</button>
          <ul aria-label="Ev tapşırıqları" className="list">
            {data.homework.filter((h) => h.memberId === m?.id && h.psyFin === fin).map((h) => <li key={h.id}>{h.title} — {h.doneAt ? `edildi (${h.doneAt})` : 'gözləyir'}</li>)}
          </ul>
        </>
      )}
    </section>
  )
}

/** #12 patient side: who may see psychological data (explicit grants), shared notes and homework. */
export function PsychPatientCard({ member, viewer, pros, data, today, onChange, onDataNote }: {
  member: Member; viewer: Viewer; pros: Pro[]; data: PsychData; today: string; onChange: (d: PsychData) => void; onDataNote?: () => void
}) {
  const { t, tx, lang } = useI18n()
  const [fin, setFin] = useState('')
  const [err, setErr] = useState('')
  const notes = visibleNotes(data, member.id, viewer)
  if (!viewer.isPatient && !isVerifiedPro(pros, viewer.fin)) return null // a suspended specialist keeps no access from an old permission
  if (notes === null) return null   // family members, admins, researchers: nothing, not even that it exists
  const grants = data.grants.filter((g) => g.memberId === member.id)
  const add = (scope: 'psychology' | 'safety' | 'medicines') => {
    const p = pros.find((x) => x.fin === fin.trim().toUpperCase() && bookable(x))
    if (!p) return setErr('Bu FİN ilə təsdiqli mütəxəssis tapılmadı')
    try {
      onChange(grant(data, member.id, p.fin, p.kind === 'psixoloq' ? 'psychologist' : 'doctor', scope, today))
      setErr(''); setFin('')
    } catch (e) { setErr((e as Error).message) }
  }
  return (
    <section className="card" aria-labelledby="pp-h">
      <h3 id="pp-h">{tx('Psixoloji dəstək (məxfi)')}</h3>
      {viewer.isPatient && (
        <>
          <p className="msub">{tx('Psixoloji qeydləri yalnız siz icazə verdiyiniz psixoloq görür. Verilən dərmanların siyahısını psixoloqun görməsi üçün hər iki icazə lazımdır: giriş və dərmanlar. Həkim yalnız ayrıca icazə ilə və yalnız təhlükəsizlik məlumatını görür. Ailə üzvləri görmür.')}</p>
          <label htmlFor="pp-fin">{tx('Mütəxəssisin FİN kodu')}</label>
          <input id="pp-fin" value={fin} onChange={(e) => setFin(e.target.value)} />
          <div className="row">
            <button onClick={() => add('psychology')}>{tx('Psixoloqa giriş ver')}</button>
            <button onClick={() => add('medicines')}>{tx('Psixoloqa verilən dərmanları göstər')}</button>
            <button onClick={() => add('safety')}>{tx('Həkimə təhlükəsizlik məlumatı ver')}</button>
          </div>
          {err && <p className="error" role="alert">{tx(err)}</p>}
          <ul aria-label={tx('Verilmiş icazələr')} className="list">
            {grants.map((g) => (
              <li key={g.granteeFin + g.scope}>{pros.find((p) => p.fin === g.granteeFin)?.name ?? g.granteeFin} — {tx({ psychology: 'psixoloji qeydlər', medicines: 'verilən dərmanlar', safety: 'təhlükəsizlik məlumatı' }[g.scope])}
                <button onClick={() => onChange(revoke(data, member.id, g.granteeFin, g.scope))}>{lang === 'en' ? 'Withdraw permission' : 'Ləğv et'}</button></li>
            ))}
          </ul>
          {onDataNote && <p><button id="dn-link-psych" className="linkbtn note" onClick={onDataNote}>{t('dataNote.link')}</button></p>}
        </>
      )}
      <ul aria-label={tx('Paylaşılan psixoloji qeydlər')} className="list">
        {notes.map((n) => <li key={n.id}><span className="badge">{tx(TIER_TEXT[n.tier])}</span> {n.body}</li>)}
      </ul>
      {viewer.isPatient && (
        <ul aria-label={tx('Ev tapşırıqlarım')} className="list">
          {data.homework.filter((h) => h.memberId === member.id).map((h) => (
            <li key={h.id}>{h.title} {h.doneAt ? `— ${tx('edildi ({date})', { date: h.doneAt })}` : <button onClick={() =>
              onChange({ ...data, homework: data.homework.map((x) => (x.id === h.id ? { ...x, doneAt: today } : x)) })}>{tx('Edildi')}</button>}</li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** #12 B203–B205 chronic tracking: what is tracked + latest values; no thresholds, no risk scores. */
export function ChronicCard({ member, readings, data, canEdit, onChange }: {
  member: Member; readings: DialysisReading[]; data: PsychData; canEdit: boolean; onChange: (d: PsychData) => void
}) {
  const { tx } = useI18n()
  const enrolled = data.chronic.filter((c) => c.memberId === member.id).map((c) => c.template)
  return (
    <section className="card" aria-labelledby="ch-h">
      <h3 id="ch-h">{tx('Xroniki xəstəlik izləmə')}</h3>
      {canEdit && (
        <div className="chips" role="group" aria-label={tx('Şablonlar')}>
          {(Object.keys(TEMPLATES) as TemplateKey[]).filter((k) => !enrolled.includes(k)).map((k) => (
            <button key={k} className="chipbtn" onClick={() => onChange({ ...data, chronic: [...data.chronic, { memberId: member.id, template: k }] })}>+ {tx(TEMPLATES[k].az)}</button>
          ))}
        </div>
      )}
      {enrolled.map((k) => (
        <div key={k} className="tablewrap" tabIndex={0} role="group" aria-label={tx(TEMPLATES[k].az)}><table aria-label={tx(TEMPLATES[k].az)}>
          <caption>{tx(TEMPLATES[k].az)}</caption>
          <thead><tr><th>{tx('Göstərici')}</th><th>{tx('Son dəyər')}</th><th>{tx('Tarix')}</th></tr></thead>
          <tbody>{TEMPLATES[k].metrics.map((mk) => {
            const l = latest(readings, member.id, mk)
            return <tr key={mk}><td>{tx(METRIC[mk].az)}</td><td>{l ? `${l.value} ${tx(METRIC[mk].unit)}` : tx('məlumat yoxdur')}</td><td>{l?.date ?? '—'}</td></tr>
          })}</tbody>
        </table></div>
      ))}
      <p className="hint" role="note">{tx('Risk kalkulyatorları ({list}) söndürülüb: bu populyasiya üçün validasiya və model reyestrində (#19) təsdiq yoxdur. Hədləri həkim təyin edir.', { list: CALCULATORS.join(', ') })}</p>
    </section>
  )
}
