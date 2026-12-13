import { describe, expect, it } from 'vitest'
import { analyzeCry, assessCry, audioHints, EMPTY_CONTEXT, pitchOf, syntheticCry, type CryContext } from './cry'
import { DOCTOR, EMERGENCY, REASON_TITLE, SIGNS, SOURCES, TIPS, UI, WHY } from './cryContent'

const RATE = 16000
const ctx = (p: Partial<CryContext>): CryContext => ({ ...EMPTY_CONTEXT, ...p })

describe('on-device audio features (synthetic signals only)', () => {
  it('finds the fundamental pitch of a harmonic tone', () => {
    const x = syntheticCry(RATE, { pitch: 450, burstSec: 1, pauseSec: 0, seconds: 1 })
    const p = pitchOf(x, 0, 640, RATE)!
    expect(Math.abs(p - 450)).toBeLessThan(25)
  })

  it('silence is "unclear", never a reason', () => {
    const f = analyzeCry(new Float32Array(RATE * 5), RATE)
    expect(f.bursts).toBe(0)
    expect(audioHints(f)).toEqual(['unclear'])
  })

  it('regular short bursts are rhythmic', () => {
    const f = analyzeCry(syntheticCry(RATE, { burstSec: 0.8, pauseSec: 0.5, seconds: 8 }), RATE)
    expect(f.bursts).toBeGreaterThanOrEqual(5)
    expect(f.intervalCv!).toBeLessThan(0.1)
    expect(Math.abs(f.meanPitchHz! - 450)).toBeLessThan(30)
    expect(audioHints(f)).toContain('rhythmic')
  })

  it('a sudden long first cry is flagged as such', () => {
    const f = analyzeCry(syntheticCry(RATE, { burstSec: 4, pauseSec: 1, seconds: 8 }), RATE)
    expect(f.suddenOnset).toBe(true)
    expect(f.firstBurstSec).toBeGreaterThanOrEqual(3.5)
    expect(audioHints(f)).toContain('suddenLong')
    expect(audioHints(f)).not.toContain('rhythmic')
  })

  it('very high pitch is surfaced (as a prompt for the parent, not a score)', () => {
    const f = analyzeCry(syntheticCry(RATE, { pitch: 900 }), RATE)
    expect(f.meanPitchHz!).toBeGreaterThan(750)
    expect(audioHints(f)).toContain('highPitch')
  })

  it('too-short recordings are unclear', () => {
    expect(audioHints(analyzeCry(syntheticCry(RATE, { seconds: 1 }), RATE))).toEqual(['unclear'])
  })
})

describe('assessCry rules', () => {
  it('any emergency sign overrides everything: no reasons, no tips', () => {
    const r = assessCry(ctx({ emergency: ['fever'], lastFeed: 'gt3', signs: ['rooting'] }), ['rhythmic'])
    expect(r).toEqual({ kind: 'emergency', flags: ['fever'] })
  })

  it('long since feed + rooting → hunger first, with the reasons given', () => {
    const r = assessCry(ctx({ lastFeed: 'gt3', signs: ['rooting'] }))
    if (r.kind !== 'reasons') throw new Error()
    expect(r.reasons[0]).toEqual({ reason: 'hunger', why: ['feedGt3', 'rooting'] })
  })

  it('just fed, not burped, legs up → wind first', () => {
    const r = assessCry(ctx({ lastFeed: 'lt1', burped: 'no', signs: ['legsUp'] }))
    if (r.kind !== 'reasons') throw new Error()
    expect(r.reasons[0].reason).toBe('wind')
    expect(r.reasons[0].why).toEqual(['notBurped', 'legsUp', 'justFed'])
    expect(r.reasons.map((x) => x.reason)).not.toContain('hunger')
  })

  it('the audio hint alone can never put a reason on the list', () => {
    const r = assessCry(ctx({}), ['rhythmic', 'suddenLong'])
    if (r.kind !== 'reasons') throw new Error()
    expect(r.reasons).toEqual([{ reason: 'closeness', why: ['always'] }])
    expect(r.audioUsed).toBe(true)
  })

  it('audio cannot lift a weak parent answer (weight 1) onto the list', () => {
    for (const [lastFeed, hint] of [['lt1', 'suddenLong'], ['1to2', 'rhythmic']] as const) {
      const r = assessCry(ctx({ lastFeed }), [hint])
      if (r.kind !== 'reasons') throw new Error()
      expect(r.reasons, `${lastFeed}+${hint}`).toEqual([{ reason: 'closeness', why: ['always'] }])
    }
  })

  it('the audio hint only adds weight to a parent answer', () => {
    const r = assessCry(ctx({ lastFeed: '2to3' }), ['rhythmic'])
    if (r.kind !== 'reasons') throw new Error()
    expect(r.reasons[0]).toEqual({ reason: 'hunger', why: ['feed2to3', 'audioRhythmic'] })
  })

  it('no answers → closeness/general soothing fallback; at most 3 reasons', () => {
    const none = assessCry(ctx({}))
    if (none.kind !== 'reasons') throw new Error()
    expect(none.reasons).toEqual([{ reason: 'closeness', why: ['always'] }])
    const many = assessCry(ctx({ lastFeed: 'gt3', burped: 'no', wetNappy: 'yes', awakeOver1h: 'yes', signs: ['legsUp', 'rooting', 'yawning', 'hotCold', 'calmsHeld'] }))
    if (many.kind !== 'reasons') throw new Error()
    expect(many.reasons).toHaveLength(3)
  })

  it('doctor flags and high pitch are passed through to the result', () => {
    const r = assessCry(ctx({ doctor: ['longCrying'] }), ['highPitch'])
    if (r.kind !== 'reasons') throw new Error()
    expect(r.doctor).toEqual(['longCrying'])
    expect(r.highPitch).toBe(true)
  })

  it('results carry no numbers, percentages or scores', () => {
    const r = assessCry(ctx({ lastFeed: 'gt3', burped: 'no' }))
    const numbers: unknown[] = []
    JSON.stringify(r, (_k, v) => { if (typeof v === 'number') numbers.push(v); return v })
    expect(numbers).toEqual([])
    expect(JSON.stringify(r)).not.toMatch(/score|percent|prob/i)
  })
})

describe('content: AZ/EN complete, safe, official', () => {
  const all = [UI, EMERGENCY, DOCTOR, REASON_TITLE, SIGNS, WHY].flatMap((o) => Object.values(o))
    .flatMap((v) => ('az' in v ? [v] : Object.values(v as Record<string, { az: string; en: string }>)))
  it('every string has non-empty AZ and EN', () => {
    for (const v of all) { expect(v.az.trim()).not.toBe(''); expect(v.en.trim()).not.toBe('') }
    for (const t of Object.values(TIPS)) for (const x of t.tips) { expect(x.az).not.toBe(''); expect(x.en).not.toBe('') }
  })
  it('states it is not a diagnosis, that audio is unvalidated, and warns never to shake', () => {
    expect(UI.notDiagnosis.az).toMatch(/diaqnoz deyil/)
    expect(UI.notDiagnosis.en).toMatch(/not a diagnosis/)
    expect(UI.notDiagnosis.en).toMatch(/not scientifically validated/)
    expect(UI.neverShake.en).toMatch(/Never shake/)
    expect(UI.emergencyTitle.az).toMatch(/103/)
  })
  it('the audio-only hint never calls a cry "weak" (that word belongs to the 103 sign)', () => {
    expect(UI.hint.intermittent.az).not.toMatch(/zəif/)
    expect(UI.hint.intermittent.en).not.toMatch(/weak/)
    expect(WHY.audioIntermittent.en.replace('(weak hint)', '')).not.toMatch(/weak/)
    expect(WHY.audioIntermittent.az.replace('(zəif ipucu)', '')).not.toMatch(/zəif/)
    expect(UI.highPitchNote.az).toMatch(/103/)
    expect(UI.highPitchNote.en).toMatch(/103/)
  })
  it('urgent list covers the NHS serious-illness signs for babies', () => {
    for (const k of ['fever', 'cold', 'weakCry', 'breathing', 'floppy', 'seizure', 'blue', 'mottled', 'fontanelle', 'stiffNeck', 'rash', 'greenVomit', 'bloodPoo', 'noWetNappy', 'notFeeding', 'headInjury']) expect(EMERGENCY).toHaveProperty(k)
  })
  it('no medicine dosing or prescribing in tips', () => {
    const text = JSON.stringify(TIPS)
    expect(text).not.toMatch(/\bmg\b|\bml\b|dose|doza|simethicone|paracetamol|ibuprofen/i)
  })
  it('videos are from official channels; sources are https on official domains', () => {
    for (const t of Object.values(TIPS)) if (t.video) {
      expect(t.video.id).toMatch(/^[\w-]{11}$/)
      expect(['NHS', 'UNICEF', 'Lullaby Trust']).toContain(t.video.channel)
    }
    for (const s of SOURCES) expect(s.url).toMatch(/^https:\/\/www\.(nhs\.uk|unicef\.org)\//)
  })
})
