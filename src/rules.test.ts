import { describe, expect, it } from 'vitest'
import { checkPsych, checkReading, DEMO_LIMITS, history, latestAlerts, UNDATED, worst } from './rules'
import type { DialysisReading, PsychCheck } from './types'

const reading = (over: Partial<DialysisReading> = {}): DialysisReading => ({
  id: 'r', memberId: 'm', date: '2026-12-01', weightBefore: 62, weightAfter: 60,
  sysBefore: 130, diaBefore: 80, sysAfter: 125, diaAfter: 78, pulse: 75, feelsBad: false, ...over,
} as DialysisReading)
const psych = (answers: [number, number, number, number], date = '2026-12-01'): PsychCheck => ({ id: 'p', memberId: 'm', date, answers })

describe('checkReading (prototype DEMO limits — not clinician-approved)', () => {
  it('normal values produce no signal', () => {
    expect(checkReading(reading(), reading({ weightAfter: 60 }))).toEqual([])
  })

  it('weight gain between sessions: warn at the warn limit, danger at the danger limit', () => {
    const prev = reading({ weightAfter: 60 })
    expect(checkReading(reading({ weightBefore: 60 + DEMO_LIMITS.gainWarnKg - 0.1 }), prev)).toEqual([])
    expect(checkReading(reading({ weightBefore: 60 + DEMO_LIMITS.gainWarnKg }), prev)[0].level).toBe('warn')
    expect(checkReading(reading({ weightBefore: 60 + DEMO_LIMITS.gainDangerKg }), prev)[0].level).toBe('danger')
  })

  it('does not compute weight gain without a previous session', () => {
    expect(checkReading(reading({ weightBefore: 90 }))).toEqual([])
  })

  it('blood pressure high/low before and after', () => {
    const hi = checkReading(reading({ sysBefore: DEMO_LIMITS.sysHigh }))
    expect(hi).toHaveLength(1)
    expect(hi[0]).toMatchObject({ level: 'danger' })
    expect(hi[0].text).toContain('yüksək')
    const lo = checkReading(reading({ sysAfter: DEMO_LIMITS.sysLow }))
    expect(lo[0].text).toContain('aşağı')
    expect(checkReading(reading({ sysAfter: DEMO_LIMITS.sysLow + 1 }))).toEqual([])
  })

  it('zero means "not entered", not hypotension', () => {
    expect(checkReading(reading({ sysBefore: 0, sysAfter: 0, pulse: 0 }))).toEqual([])
  })

  it('pulse fast/slow and feeling unwell are warnings', () => {
    expect(checkReading(reading({ pulse: DEMO_LIMITS.pulseHigh }))[0].level).toBe('warn')
    expect(checkReading(reading({ pulse: DEMO_LIMITS.pulseLow }))[0].level).toBe('warn')
    expect(checkReading(reading({ feelsBad: true } as Partial<DialysisReading>))[0].text).toContain('pis')
  })

  it('every physiological signal carries an explanation and a research question', () => {
    const all = checkReading(reading({ sysBefore: 200, pulse: 130 }), reading({ weightAfter: 50 }))
    expect(all.length).toBe(3)
    for (const a of all) { expect(a.explain).toBeTruthy(); expect(a.research).toBeTruthy() }
  })
})

describe('worst / latestAlerts / history', () => {
  it('worst picks the highest level', () => {
    expect(worst([])).toBe('ok')
    expect(worst([{ level: 'warn', text: '' }])).toBe('warn')
    expect(worst([{ level: 'warn', text: '' }, { level: 'danger', text: '' }])).toBe('danger')
  })

  it('latestAlerts compares the newest reading with the one before, regardless of input order', () => {
    const a = reading({ id: 'a', date: '2026-12-01', weightAfter: 60 })
    const b = reading({ id: 'b', date: '2026-12-03', weightBefore: 64 })
    expect(latestAlerts([b, a])[0].level).toBe('danger')
    expect(latestAlerts([])).toEqual([])
  })

  it('a session typed again is compared with the earlier date, not with its first version', () => {
    const list = [reading({ id: 'a', date: '2026-12-01', weightAfter: 60 }), reading({ id: 'b', date: '2026-12-03', weightBefore: 62, weightAfter: 58.4 }), reading({ id: 'c', date: '2026-12-03', weightBefore: 62, weightAfter: 60 })]
    expect(latestAlerts(list)).toEqual([])
    expect(history(list, [])).toEqual([])
    // the last one entered is the latest
    expect(latestAlerts([...list, reading({ id: 'd', date: '2026-12-03', weightBefore: 64 })])[0].level).toBe('danger')
    expect(latestAlerts([...list, reading({ id: 'e', date: '2026-12-05', weightBefore: 63.5 })])).toMatchObject([{ level: 'danger' }]) // 63.5 - 60, the retyped weight
  })

  it.each(['', '0026-12-20', 'abc'])('a dangerous session saved with the date "%s" is never hidden behind "Normal"', (date) => {
    const bad = reading({ id: 'x', date, sysBefore: 200, diaBefore: 110 }); const ok = reading({ id: 'a', date: '2026-12-01' })
    for (const list of [[bad], [bad, ok], [ok, bad]]) {
      expect(worst(latestAlerts(list))).toBe('danger')
      expect(latestAlerts(list).map((a) => a.text)).toEqual([UNDATED, 'Təzyiq yüksəkdir (əvvəl: 200)'])
      expect(history(list, [])).toMatchObject([{ level: 'danger' }])
    }
    expect(latestAlerts([{ ...bad, sysBefore: 130 }, ok])).toEqual([])
    // its weight is never used as the previous session
    expect(latestAlerts([{ ...bad, sysBefore: 130, weightAfter: 50 }, ok])).toEqual([])
  })

  it('history merges physical and psychological events newest first', () => {
    const ev = history(
      [reading({ date: '2026-11-01', sysBefore: 190 }), reading({ date: '2026-11-03' })],
      [psych([2, 2, 0, 0], '2026-11-02')],
    )
    expect(ev.map((e) => e.date)).toEqual(['2026-11-02', '2026-11-01'])
    expect(ev.map((e) => e.kind)).toEqual(['psixoloji', 'fiziki'])
  })
})

describe('checkPsych (PHQ-2 / GAD-2 screening, not diagnosis)', () => {
  it('cut-off 3 for each scale', () => {
    expect(checkPsych(psych([1, 1, 1, 1]))).toEqual([])
    const both = checkPsych(psych([2, 1, 3, 0]))
    expect(both).toHaveLength(2)
    expect(both.every((a) => a.level === 'warn')).toBe(true)
    expect(both[0].text).toContain('qiymətləndirmə')
  })
})
