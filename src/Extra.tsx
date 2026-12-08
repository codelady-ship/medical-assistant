import { useState } from 'react'
import type { DialysisReading, Member, Plan, PsychCheck, Subscription } from './types'
import { checkPsych, gad2, history, phq2, type Limits } from './rules'
import { PRICES, today, uid } from './store'

/* ---------- Psixoloji yoxlama (PHQ-4) ---------- */

const PSY_Q = [
  'İşlərə az maraq və ya onlardan az zövq almaq',
  'Özünü kədərli, ruhsuz və ya ümidsiz hiss etmək',
  'Əsəbilik, narahatlıq və ya gərginlik hissi',
  'Narahatlığı dayandıra və ya idarə edə bilməmək',
]
const PSY_A = ['Heç vaxt', 'Bir neçə gün', 'Günlərin yarısından çoxu', 'Demək olar hər gün']

export function PsychForm({ memberId, onSave }: { memberId: string; onSave: (c: PsychCheck) => void }) {
  const [ans, setAns] = useState<(number | null)[]>([null, null, null, null])
  const [done, setDone] = useState(false)
  const ready = ans.every((a) => a !== null)
  if (done) return <p className="card">✓ Yadda saxlanıldı. Sağ olun.</p>
  return (
    <div className="card">
      <h3>Əhval yoxlaması (2 həftədə bir)</h3>
      <p className="hint">Son 2 həftədə aşağıdakılar sizi nə qədər tez-tez narahat edib?</p>
      {PSY_Q.map((q, qi) => (
        <fieldset key={qi} className="psyq">
          <legend>{qi + 1}. {q}</legend>
          <div className="opts">
            {PSY_A.map((a, ai) => (
              <button key={ai} className={ans[qi] === ai ? 'primary' : ''} aria-pressed={ans[qi] === ai}
                onClick={() => setAns(ans.map((x, i) => (i === qi ? ai : x)))}>{a}</button>
            ))}
          </div>
        </fieldset>
      ))}
      <button className="primary big" disabled={!ready} onClick={() => {
        onSave({ id: uid(), memberId, date: today(), answers: ans as PsychCheck['answers'] })
        setDone(true)
      }}>Yadda saxla</button>
      <p className="hint">PHQ-4 beynəlxalq skrininq sorğusudur, diaqnoz deyil. Azərbaycan dilinə tərcüməsi hələ rəsmi validasiyadan keçməyib.</p>
    </div>
  )
}

/* ---------- Həkim xülasəsi ---------- */

function phq4Label(total: number) {
  if (total <= 2) return 'normal'
  if (total <= 5) return 'yüngül'
  if (total <= 8) return 'orta'
  return 'ağır'
}

export function DoctorSummary({ member, readings, psych, limits }: { member: Member; readings: DialysisReading[]; psych: PsychCheck[]; limits?: { L: Limits; source: string } }) {
  const asc = [...readings].sort((a, b) => a.date.localeCompare(b.date))
  const last = asc[asc.length - 1]
  const prev = asc[asc.length - 2]
  const lastPsy = [...psych].sort((a, b) => a.date.localeCompare(b.date)).pop()
  const events = history(readings, psych, limits?.L, limits?.source)
  const age = member.birthYear ? new Date().getFullYear() - member.birthYear : null

  return (
    <div className="card summary">
      <h3>Həkim xülasəsi</h3>
      <p><b>{member.name}</b>{age ? `, ${age} yaş` : ''} · Diaqnoz: dializ (böyrək çatışmazlığı)</p>

      <h4>Hazırkı vəziyyət</h4>
      <div className="grid">
        <div className="stat">
          <span className="statlabel">Fiziki (son dializ{last ? `: ${last.date}` : ''})</span>
          {last ? (
            <ul>
              <li>Təzyiq: {last.sysBefore}/{last.diaBefore} → {last.sysAfter}/{last.diaAfter}</li>
              <li>Çəki: {last.weightBefore} → {last.weightAfter} kq
                {prev && ` (iki dializ arası +${(last.weightBefore - prev.weightAfter).toFixed(1)} kq)`}</li>
              <li>Nəbz: {last.pulse} · Ölçülmüş maye çəkilməsi: {last.ufLiters === undefined ? 'qeyd olunmayıb' : `${last.ufLiters} L`}</li>
              <li>Özünü hiss etmə: {last.feelsBad ? 'pis' : 'normal'}</li>
            </ul>
          ) : <p>Ölçmə yoxdur</p>}
        </div>
        <div className="stat">
          <span className="statlabel">Psixoloji{lastPsy ? ` (${lastPsy.date})` : ''}</span>
          {lastPsy ? (
            <ul>
              <li>PHQ-4 ümumi: {phq2(lastPsy) + gad2(lastPsy)}/12 — {phq4Label(phq2(lastPsy) + gad2(lastPsy))}</li>
              <li>Depressiya (PHQ-2): {phq2(lastPsy)}/6</li>
              <li>Narahatlıq (GAD-2): {gad2(lastPsy)}/6</li>
              {checkPsych(lastPsy).length > 0 && <li><b>Mütəxəssis qiymətləndirməsi tövsiyə olunur</b></li>}
            </ul>
          ) : <p>Sorğu doldurulmayıb</p>}
        </div>
      </div>

      <h4>İndiyədək olan problemlər ({events.length})</h4>
      {events.length === 0 ? <p>Qeydə alınmış problem yoxdur.</p> : (
        <ol className="timeline">
          {events.map((e, i) => (
            <li key={i} className={e.level}>
              <span className="tdate">{e.date}</span>
              <span className={'badge ' + e.level}>{e.kind}</span>
              <span>{e.text}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="hint">Siqnallar demo hədlərlə hesablanır; klinik qərar həkimindir.</p>
    </div>
  )
}

/* ---------- Abunə ---------- */

const PLAN_INFO: Record<Plan, { title: string; period: string; note: string }> = {
  monthly: { title: 'Aylıq ailə abunəsi', period: 'ay', note: 'İstədiyiniz vaxt dayandırın' },
  yearly: { title: 'İllik ailə abunəsi', period: 'il', note: '2 ay pulsuz — aylıqdan sərfəli' },
}

export function Plans({ sub, onChoose, onBack, price = (p) => PRICES[p] }: { sub?: Subscription; onChoose: (p: Plan) => void; onBack: () => void; price?: (p: Plan) => number | null }) {
  return (
    <section>
      <button className="big" onClick={onBack}>← Geri</button>
      <h2>Ailə abunəsi</h2>
      {sub && (
        <div className="alertbox ok">
          <h3>Aktiv: {PLAN_INFO[sub.plan].title}</h3>
          <p>Bitmə tarixi: <b>{sub.end}</b></p>
        </div>
      )}
      <p>Bir abunə ailənin <b>bütün üzvlərini</b> əhatə edir: izləmə, xəbərdarlıqlar, həkimlə paylaşma, dəstək və təlimlər.</p>
      <div className="topics">
        {(Object.keys(PLAN_INFO) as Plan[]).map((p) => (
          <div key={p} className="card plan">
            <h3>{PLAN_INFO[p].title}</h3>
            <p className="price">{price(p) !== null ? `${price(p)} ₼ / ${PLAN_INFO[p].period}` : 'Qiymət təyin edilməyib'}</p>
            <p className="hint">{PLAN_INFO[p].note}</p>
            <button className="primary big" onClick={() => onChoose(p)}>
              {sub?.plan === p ? 'Uzat' : 'Seç'}
            </button>
          </div>
        ))}
      </div>
      <p className="hint">Demo: ödəniş hələ qoşulmayıb, "Seç" dərhal aktivləşdirir.</p>
    </section>
  )
}
