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

export function checkReading(r: DialysisReading, prev?: DialysisReading): Alert[] {
  const L = DEMO_LIMITS
  const out: Alert[] = []

  if (prev) {
    const gain = +(r.weightBefore - prev.weightAfter).toFixed(1)
    if (gain >= L.gainDangerKg)
      out.push({ level: 'danger', text: `Çəki iki dializ arasında ${gain} kq artıb (çox maye yığılıb)` })
    else if (gain >= L.gainWarnKg)
      out.push({ level: 'warn', text: `Çəki ${gain} kq artıb — maye qəbuluna diqqət` })
  }

  for (const [label, sys] of [['əvvəl', r.sysBefore], ['sonra', r.sysAfter]] as const) {
    if (sys >= L.sysHigh) out.push({ level: 'danger', text: `Təzyiq yüksəkdir (${label}: ${sys})` })
    else if (sys > 0 && sys <= L.sysLow) out.push({ level: 'danger', text: `Təzyiq aşağıdır (${label}: ${sys})` })
  }

  if (r.pulse >= L.pulseHigh) out.push({ level: 'warn', text: `Nəbz sürətlidir: ${r.pulse}` })
  else if (r.pulse > 0 && r.pulse <= L.pulseLow) out.push({ level: 'warn', text: `Nəbz yavaşdır: ${r.pulse}` })

  if (r.feelsBad) out.push({ level: 'warn', text: 'Özünü pis hiss edir' })

  return out
}

export function worst(alerts: Alert[]): Level {
  if (alerts.some((a) => a.level === 'danger')) return 'danger'
  if (alerts.some((a) => a.level === 'warn')) return 'warn'
  return 'ok'
}

/** Üzvün son ölçməsi üçün siqnallar */
export function latestAlerts(readings: DialysisReading[]): Alert[] {
  const sorted = [...readings].sort((a, b) => a.date.localeCompare(b.date))
  const last = sorted[sorted.length - 1]
  if (!last) return []
  return checkReading(last, sorted[sorted.length - 2])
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
export function history(readings: DialysisReading[], psych: PsychCheck[]): HistoryEvent[] {
  const asc = [...readings].sort((a, b) => a.date.localeCompare(b.date))
  const ev: HistoryEvent[] = []
  asc.forEach((r, i) => checkReading(r, asc[i - 1]).forEach((a) => ev.push({ date: r.date, kind: 'fiziki', level: a.level, text: a.text })))
  psych.forEach((c) => checkPsych(c).forEach((a) => ev.push({ date: c.date, kind: 'psixoloji', level: a.level, text: a.text })))
  return ev.sort((a, b) => b.date.localeCompare(a.date))
}
