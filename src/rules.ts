import { isSessionDate, latest, previousSession } from './dialysis/quick'
import type { HistoryEvent, PsychCheck } from './types'
import type { Alert, DialysisReading, Level } from './types'

/**
 * DEMO hədləri. Real istifadədə bu hədləri HƏKİM hər xəstə üçün ayrıca təyin etməlidir.
 * Sistem diaqnoz qoymur — yalnız "həkimə baxdırın" siqnalı verir.
 */
export const DEMO_LIMITS = {
  gainWarnKg: 2.5, // iki dializ arası çəki artımı
  gainDangerKg: 3.5,
  sysHigh: 180,
  sysLow: 90,
  pulseHigh: 120,
  pulseLow: 50,
}

/** Hər siqnal: nə baş verir + bu səviyyədə qalsa nəyə səbəb ola bilər + elmi araşdırma sualı (Elmi analiz ekranına) */
const EXPLAIN = {
  gain: {
    explain: 'İki dializ arasında çox maye yığılması ürəyə əlavə yük salır: təzyiq qalxa, ayaqlarda və ağciyərdə ödem, nəfəs darlığı yarana bilər. Uzun müddət belə qalması ürək-damar ağırlaşmaları riskini artırır.',
    research: 'Hemodializ xəstəsində iki dializ arası çəki artımı (interdialytic weight gain) yüksəkdir. Bu hansı ağırlaşmalara və risklərə səbəb ola bilər?',
  },
  high: {
    explain: 'Dializ xəstəsində uzun müddət yüksək təzyiq insult, ürək çatışmazlığı və ürək əzələsinin qalınlaşması riskini artırır.',
    research: 'Hemodializ xəstəsində yüksək arterial təzyiq (sistolik 180 və yuxarı). Hansı ağırlaşmalar və riskləri var?',
  },
  low: {
    explain: 'Dializ zamanı və ya sonra təzyiqin düşməsi baş gicəllənmə, huşunu itirmə, yıxılma və ürəyə, beynə qan axınının azalmasına səbəb ola bilər.',
    research: 'Hemodializ zamanı hipotenziya (intradialytic hypotension). Hansı nəticələrə və risklərə səbəb olur?',
  },
  pulse: {
    explain: 'Nəbzin çox sürətli və ya çox yavaş olması ürək ritmi pozğunluğunun əlaməti ola bilər; dializ xəstələrində bu, kalium kimi duzların dəyişməsi ilə əlaqəli ola bilər. EKQ və analiz lazım ola bilər.',
    research: 'Hemodializ xəstəsində taxikardiya və ya bradikardiya. Mümkün səbəblər və risklər nələrdir?',
  },
} as const

export type Limits = { [K in keyof typeof DEMO_LIMITS]: number }

/**
 * L: the patient's clinician-approved limits (#8), or the labelled DEMO limits when none exist.
 * Every alert carries where its limit came from (B143).
 */
export function checkReading(r: DialysisReading, prev?: DialysisReading, L: Limits = DEMO_LIMITS, source = 'DEMO hədd'): Alert[] {
  const out: Alert[] = []

  if (prev) {
    const gain = +(r.weightBefore - prev.weightAfter).toFixed(1)
    if (gain >= L.gainDangerKg)
      out.push({ level: 'danger', text: `Çəki iki dializ arasında ${gain} kq artıb (çox maye yığılıb)`, ...EXPLAIN.gain })
    else if (gain >= L.gainWarnKg)
      out.push({ level: 'warn', text: `Çəki ${gain} kq artıb — maye qəbuluna diqqət`, ...EXPLAIN.gain })
  }

  for (const [label, sys] of [['əvvəl', r.sysBefore], ['sonra', r.sysAfter]] as const) {
    if (sys >= L.sysHigh) out.push({ level: 'danger', text: `Təzyiq yüksəkdir (${label}: ${sys})`, ...EXPLAIN.high })
    else if (sys > 0 && sys <= L.sysLow) out.push({ level: 'danger', text: `Təzyiq aşağıdır (${label}: ${sys})`, ...EXPLAIN.low })
  }

  if (r.pulse >= L.pulseHigh) out.push({ level: 'warn', text: `Nəbz sürətlidir: ${r.pulse}`, ...EXPLAIN.pulse })
  else if (r.pulse > 0 && r.pulse <= L.pulseLow) out.push({ level: 'warn', text: `Nəbz yavaşdır: ${r.pulse}`, ...EXPLAIN.pulse })

  if (r.feelsBad) out.push({ level: 'warn', text: 'Özünü pis hiss edir' })

  return out.map((a) => ({ ...a, source }))
}

export function worst(alerts: Alert[]): Level {
  if (alerts.some((a) => a.level === 'danger')) return 'danger'
  if (alerts.some((a) => a.level === 'warn')) return 'warn'
  return 'ok'
}

export const UNDATED = 'Tarixi yazılmamış seansda siqnal var — bu, son seans ola bilər'

/** Üzvün son ölçməsi üçün siqnallar */
export function latestAlerts(readings: DialysisReading[], L?: Limits, source?: string): Alert[] {
  const last = latest(readings)
  if (!last) return []
  // A saved session without a real date may be the newest one, so its alerts are always shown, never hidden behind "Normal"
  const undated = readings.filter((r) => !isSessionDate(r.date)).flatMap((r) => checkReading(r, undefined, L, source))
  const note: Alert[] = undated.length ? [{ level: worst(undated), text: UNDATED }] : []
  return [...note, ...undated, ...(isSessionDate(last.date) ? checkReading(last, previousSession(readings, last), L, source) : [])]
}


export const phq2 = (c: PsychCheck) => c.answers[0] + c.answers[1]
export const gad2 = (c: PsychCheck) => c.answers[2] + c.answers[3]

/** PHQ-2 ≥ 3 və ya GAD-2 ≥ 3 — mütəxəssis qiymətləndirməsi tövsiyə olunur (beynəlxalq kəsim nöqtəsi). */
export function checkPsych(c: PsychCheck): Alert[] {
  const out: Alert[] = []
  if (phq2(c) >= 3) out.push({ level: 'warn', text: `Depressiya əlamətləri (PHQ-2: ${phq2(c)}/6) — psixoloq/həkim qiymətləndirməsi` })
  if (gad2(c) >= 3) out.push({ level: 'warn', text: `Narahatlıq əlamətləri (GAD-2: ${gad2(c)}/6) — psixoloq/həkim qiymətləndirməsi` })
  return out
}

/** Həkim üçün: indiyədək olan bütün problemlər, tarixi ilə (yenidən köhnəyə) */
export function history(readings: DialysisReading[], psych: PsychCheck[], L?: Limits, source?: string): HistoryEvent[] {
  const ev: HistoryEvent[] = []
  readings.forEach((r) => checkReading(r, previousSession(readings, r), L, source).forEach((a) => ev.push({ date: r.date, kind: 'fiziki', level: a.level, text: a.text })))
  psych.forEach((c) => checkPsych(c).forEach((a) => ev.push({ date: c.date, kind: 'psixoloji', level: a.level, text: a.text })))
  return ev.sort((a, b) => b.date.localeCompare(a.date))
}
