/**
 * Körpə ağlaması köməkçisi (#46) — məntiq.
 *
 * TƏHLÜKƏSİZLİK:
 * - Diaqnoz və skor deyil. Nəticə yalnız "ehtimal olunan səbəb + niyə" və ümumi qulluq tövsiyəsidir.
 * - Ağlama tipini səsdən tanımaq klinik cəhətdən təsdiqlənməyib. Səs yalnız ZƏİF ipucudur (çəki 1),
 *   valideynin cavabları əsasdır (çəki 2–3). Ekranda bu açıq yazılır.
 * - Təcili əlamət seçilərsə, səbəb və tövsiyə qaytarılmır — yalnız 103 / həkim.
 * - Səs cihazda təhlil olunur; bu modul heç bir şəbəkə sorğusu etmir və heç nə saxlamır.
 * - Qaydalar docs/CLINICAL-RULES.md-də "Klinik təsdiq gözləyir" statusundadır.
 */

// ---------------------------------------------------------------- səs xüsusiyyətləri

export interface CryFeatures {
  durationSec: number
  /** Səsli (ağlama olan) kadrların payı, 0–1 */
  voicedRatio: number
  bursts: number
  meanBurstSec: number
  /** Ağlama başlanğıcları arasındakı intervalın dəyişkənliyi (CV); kiçik = ritmik. Az burst varsa null */
  intervalCv: number | null
  /** Orta əsas ton (F0), Hz; tapılmadısa null */
  meanPitchHz: number | null
  firstBurstSec: number
  /** İlk ağlama ilk 3 kadrda (~0.12 san) gücünün 80%-inə çatırmı */
  suddenOnset: boolean
}

export type AudioHint = 'rhythmic' | 'suddenLong' | 'intermittent' | 'highPitch' | 'unclear'

const FRAME_SEC = 0.04
const MIN_PITCH = 200
const MAX_PITCH = 1200

function rms(x: Float32Array, from: number, to: number) {
  let s = 0
  for (let i = from; i < to; i++) s += x[i] * x[i]
  return Math.sqrt(s / Math.max(1, to - from))
}

/** Avtokorrelyasiya ilə əsas ton (F0) — körpə ağlaması üçün 200–1200 Hz aralığında */
export function pitchOf(x: Float32Array, from: number, to: number, sampleRate: number): number | null {
  const minLag = Math.floor(sampleRate / MAX_PITCH)
  const maxLag = Math.min(Math.ceil(sampleRate / MIN_PITCH), to - from - 1)
  let energy = 0
  for (let i = from; i < to; i++) energy += x[i] * x[i]
  if (energy === 0 || maxLag <= minLag) return null
  let best = -1, bestLag = 0
  const corr: number[] = []
  for (let lag = minLag; lag <= maxLag; lag++) {
    let c = 0
    for (let i = from; i < to - lag; i++) c += x[i] * x[i + lag]
    corr.push(c)
    if (c > best) { best = c; bestLag = lag }
  }
  if (best / energy < 0.3) return null
  // Oktava xətası: ən yaxşının ≥90%-i olan İLK lokal maksimum (ən yüksək ton) götürülür
  let k0 = bestLag - minLag
  for (let k = 1; k < corr.length - 1; k++) {
    if (corr[k] >= 0.9 * best && corr[k] >= corr[k - 1] && corr[k] >= corr[k + 1]) { k0 = k; break }
  }
  // Parabolik interpolyasiya — lag-ı tam ədəddən dəqiqləşdirir
  let shift = 0
  if (k0 > 0 && k0 < corr.length - 1) {
    const a = corr[k0 - 1], b = corr[k0], c = corr[k0 + 1]
    const d = a - 2 * b + c
    if (d !== 0) shift = (0.5 * (a - c)) / d
  }
  return sampleRate / (minLag + k0 + shift)
}

export function analyzeCry(samples: Float32Array, sampleRate: number): CryFeatures {
  const frame = Math.max(1, Math.round(FRAME_SEC * sampleRate))
  const n = Math.floor(samples.length / frame)
  const levels: number[] = []
  for (let f = 0; f < n; f++) levels.push(rms(samples, f * frame, (f + 1) * frame))
  const peak = Math.max(0, ...levels)
  const threshold = Math.max(0.01, peak * 0.2)
  const voiced = levels.map((l) => l > threshold)

  // Ağlama parçaları (burst): ardıcıl səsli kadrlar; ≤2 kadrlıq (~80 ms) fasilələr birləşdirilir
  const runs: { start: number; end: number }[] = []
  for (let f = 0; f < n; f++) {
    if (!voiced[f]) continue
    const last = runs[runs.length - 1]
    if (last && f - last.end <= 2) last.end = f + 1
    else runs.push({ start: f, end: f + 1 })
  }
  const bursts = runs.filter((r) => (r.end - r.start) * FRAME_SEC >= 0.2)

  const pitches: number[] = []
  for (let f = 0; f < n; f++) if (voiced[f]) {
    const p = pitchOf(samples, f * frame, (f + 1) * frame, sampleRate)
    if (p) pitches.push(p)
  }
  const sorted = [...pitches].sort((a, b) => a - b)
  const meanPitchHz = sorted.length ? sorted[Math.floor(sorted.length / 2)] : null

  const starts = bursts.map((b) => b.start * FRAME_SEC)
  const intervals = starts.slice(1).map((s, i) => s - starts[i])
  let intervalCv: number | null = null
  if (intervals.length >= 2) {
    const m = intervals.reduce((a, b) => a + b, 0) / intervals.length
    const sd = Math.sqrt(intervals.reduce((a, b) => a + (b - m) ** 2, 0) / intervals.length)
    intervalCv = m > 0 ? sd / m : null
  }

  const first = bursts[0]
  let suddenOnset = false
  if (first) {
    const top = Math.max(...levels.slice(first.start, first.end))
    suddenOnset = levels.slice(first.start, first.start + 3).some((l) => l >= 0.8 * top)
  }

  const voicedCount = voiced.filter(Boolean).length
  return {
    durationSec: samples.length / sampleRate,
    voicedRatio: n ? voicedCount / n : 0,
    bursts: bursts.length,
    meanBurstSec: bursts.length ? bursts.reduce((a, b) => a + (b.end - b.start), 0) * FRAME_SEC / bursts.length : 0,
    intervalCv,
    meanPitchHz,
    firstBurstSec: first ? (first.end - first.start) * FRAME_SEC : 0,
    suddenOnset,
  }
}

/** Səsdən çıxan zəif ipucları. Heç biri tək başına nəticə vermir. */
export function audioHints(f: CryFeatures): AudioHint[] {
  if (f.bursts === 0 || f.voicedRatio < 0.1 || f.durationSec < 2) return ['unclear']
  const hints: AudioHint[] = []
  if (f.bursts >= 3 && f.meanBurstSec >= 0.4 && f.meanBurstSec <= 1.6 && f.intervalCv !== null && f.intervalCv < 0.35) hints.push('rhythmic')
  if (f.suddenOnset && f.firstBurstSec >= 2) hints.push('suddenLong')
  if (!hints.length && f.voicedRatio < 0.45) hints.push('intermittent')
  if (f.meanPitchHz !== null && f.meanPitchHz > 750) hints.push('highPitch')
  return hints
}

/** Sintetik "ağlama" siqnalı — demo düyməsi və testlər üçün (real körpə səsi deyil). */
export function syntheticCry(sampleRate: number, opts: { pitch?: number; burstSec?: number; pauseSec?: number; seconds?: number; amp?: number } = {}) {
  const { pitch = 450, burstSec = 0.8, pauseSec = 0.5, seconds = 8, amp = 0.5 } = opts
  const out = new Float32Array(Math.round(seconds * sampleRate))
  const period = burstSec + pauseSec
  let phase = 0 // faza inteqrallanır ki, vibrato zamanla tonu sürüşdürməsin
  for (let i = 0; i < out.length; i++) {
    const t = i / sampleRate
    const f0 = pitch * (1 + 0.03 * Math.sin(2 * Math.PI * 5 * t))
    phase += (2 * Math.PI * f0) / sampleRate
    if (t % period >= burstSec) continue
    out[i] = amp * (Math.sin(phase) + 0.4 * Math.sin(2 * phase) + 0.2 * Math.sin(3 * phase)) / 1.6
  }
  return out
}

// ---------------------------------------------------------------- kontekst və qaydalar

export type Age = 'lt3m' | '3to6m' | 'gt6m'
export type LastFeed = 'lt1' | '1to2' | '2to3' | 'gt3' | 'unknown'
export type YesNo = 'yes' | 'no' | 'unknown'
export type Sign = 'legsUp' | 'rooting' | 'yawning' | 'hotCold' | 'calmsHeld'
export type Emergency = 'fever' | 'cold' | 'weakCry' | 'breathing' | 'floppy' | 'seizure' | 'blue' | 'greenVomit' | 'rash' | 'mottled' | 'fontanelle' | 'stiffNeck' | 'notFeeding' | 'noWetNappy' | 'bloodPoo' | 'headInjury'
export type DoctorFlag = 'longCrying' | 'feverOlder' | 'fewNappies' | 'vomitsFeeds'

export interface CryContext {
  age: Age
  lastFeed: LastFeed
  burped: YesNo
  wetNappy: YesNo
  awakeOver1h: YesNo
  signs: Sign[]
  emergency: Emergency[]
  doctor: DoctorFlag[]
}

export type Reason = 'hunger' | 'wind' | 'tired' | 'discomfort' | 'closeness'

/** "Niyə" sətirləri — UI-də tərcümə olunan açarlar */
export type Why =
  | 'feedGt3' | 'feed2to3' | 'feed1to2' | 'rooting' | 'audioRhythmic'
  | 'notBurped' | 'legsUp' | 'justFed' | 'audioSudden'
  | 'awakeLong' | 'yawning' | 'audioIntermittent'
  | 'wetNappy' | 'hotCold'
  | 'calmsHeld' | 'always'

export interface ReasonResult { reason: Reason; why: Why[] }

export type CryResult =
  | { kind: 'emergency'; flags: Emergency[] }
  | { kind: 'reasons'; reasons: ReasonResult[]; doctor: DoctorFlag[]; highPitch: boolean; audioUsed: boolean }

const W: Record<Why, number> = {
  feedGt3: 3, feed2to3: 2, feed1to2: 1, rooting: 2, audioRhythmic: 1,
  notBurped: 2, legsUp: 2, justFed: 1, audioSudden: 1,
  awakeLong: 2, yawning: 2, audioIntermittent: 1,
  wetNappy: 3, hotCold: 2,
  calmsHeld: 3, always: 1,
}

/**
 * Ehtimal olunan səbəblər, sıra ilə (rəqəm/faiz göstərilmir — skor deyil, yalnız sıralama və izah).
 * Təcili əlamət varsa, yalnız 'emergency' qaytarılır.
 */
export function assessCry(ctx: CryContext, hints: AudioHint[] = []): CryResult {
  if (ctx.emergency.length) return { kind: 'emergency', flags: ctx.emergency }

  const has = (s: Sign) => ctx.signs.includes(s)
  const why: Record<Reason, Why[]> = { hunger: [], wind: [], tired: [], discomfort: [], closeness: [] }

  if (ctx.lastFeed === 'gt3') why.hunger.push('feedGt3')
  else if (ctx.lastFeed === '2to3') why.hunger.push('feed2to3')
  else if (ctx.lastFeed === '1to2') why.hunger.push('feed1to2')
  if (has('rooting')) why.hunger.push('rooting')
  if (hints.includes('rhythmic')) why.hunger.push('audioRhythmic')

  if (ctx.burped === 'no') why.wind.push('notBurped')
  if (has('legsUp')) why.wind.push('legsUp')
  if (ctx.lastFeed === 'lt1') why.wind.push('justFed')
  if (hints.includes('suddenLong')) why.wind.push('audioSudden')

  if (ctx.awakeOver1h === 'yes') why.tired.push('awakeLong')
  if (has('yawning')) why.tired.push('yawning')
  if (hints.includes('intermittent')) why.tired.push('audioIntermittent')

  if (ctx.wetNappy === 'yes') why.discomfort.push('wetNappy')
  if (has('hotCold')) why.discomfort.push('hotCold')
  if (hints.includes('suddenLong')) why.discomfort.push('audioSudden')

  if (has('calmsHeld')) why.closeness.push('calmsHeld')

  const weight = (ws: Why[]) => ws.reduce((a, w) => a + W[w], 0)
  // Səs ipucu bir səbəbi siyahıya sala bilməz: valideyn cavablarının öz çəkisi ≥2 olmalıdır; səs yalnız sıranı dəyişə bilər
  const parentWeight = (ws: Why[]) => weight(ws.filter((w) => !w.startsWith('audio')))
  const ranked = (Object.keys(why) as Reason[])
    .filter((r) => parentWeight(why[r]) >= 2)
    .sort((a, b) => weight(why[b]) - weight(why[a]))
    .slice(0, 3)
    .map((reason) => ({ reason, why: why[reason] }))

  // Heç nə uyğun gəlmədisə — yaxınlıq və ümumi sakitləşdirmə (həmişə təhlükəsiz)
  if (!ranked.length) ranked.push({ reason: 'closeness', why: ['always'] })

  return {
    kind: 'reasons',
    reasons: ranked,
    doctor: ctx.doctor,
    highPitch: hints.includes('highPitch'),
    audioUsed: hints.length > 0 && !hints.includes('unclear'),
  }
}

export const EMPTY_CONTEXT: CryContext = {
  age: 'lt3m', lastFeed: 'unknown', burped: 'unknown', wetNappy: 'unknown', awakeOver1h: 'unknown',
  signs: [], emergency: [], doctor: [],
}
