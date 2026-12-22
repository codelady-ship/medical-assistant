import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { checkReading, DEMO_LIMITS } from '../rules'
import { inner, INNER_KEYS, typed } from './inner'

const AZ = /[əğıöüşçƏĞİÖÜŞÇ]/

describe('inner screens in English', () => {
  it('every entry is translated, with the same placeholders and no Azerbaijani letters', () => {
    for (const k of INNER_KEYS) {
      const en = inner('en', k)
      expect(en.trim(), k).not.toBe('')
      expect(en, k).not.toMatch(AZ)
      expect((en.match(/\{\w+\}/g) ?? []).sort(), k).toEqual((k.match(/\{\w+\}/g) ?? []).sort())
    }
  })

  it('Azerbaijani mode returns the text unchanged, with its values filled in', () => {
    for (const k of INNER_KEYS) expect(inner('az', k)).toBe(k)
    expect(inner('az', 'Son vəziyyət: {level}', { level: 'Diqqət' })).toBe('Son vəziyyət: Diqqət')
  })

  // Safety texts: every alert the rules can produce, with its number unchanged and "high"/"low" never swapped.
  const base = { id: 'a', memberId: 'm', date: '2026-01-02', weightBefore: 60, weightAfter: 59, sysBefore: 130, diaBefore: 80, sysAfter: 125, diaAfter: 75, pulse: 75, feelsBad: false, note: '' }
  const L = DEMO_LIMITS
  const cases: [string, object, RegExp][] = [
    ['high before', { sysBefore: L.sysHigh + 3 }, new RegExp(`^Blood pressure is high \\(before: ${L.sysHigh + 3}\\)$`)],
    ['high after', { sysAfter: L.sysHigh + 4 }, new RegExp(`^Blood pressure is high \\(after: ${L.sysHigh + 4}\\)$`)],
    ['low before', { sysBefore: L.sysLow - 1 }, new RegExp(`^Blood pressure is low \\(before: ${L.sysLow - 1}\\)$`)],
    ['low after', { sysAfter: L.sysLow - 2 }, new RegExp(`^Blood pressure is low \\(after: ${L.sysLow - 2}\\)$`)],
    ['fast pulse', { pulse: L.pulseHigh + 1 }, new RegExp(`^Pulse is fast: ${L.pulseHigh + 1}$`)],
    ['slow pulse', { pulse: L.pulseLow - 1 }, new RegExp(`^Pulse is slow: ${L.pulseLow - 1}$`)],
    ['feels unwell', { feelsBad: true }, /^Feels unwell$/],
    ['big gain', { weightBefore: 70 }, /^Weight rose by 11(\.0)? kg between two dialysis sessions \(too much fluid has built up\)$/],
  ]
  it.each(cases)('alert: %s', (_, change, want) => {
    const alerts = checkReading({ ...base, ...change }, { ...base, id: 'p', date: '2026-01-01' }, L)
    expect(alerts.map((a) => inner('en', a.text)).some((t) => want.test(t)), JSON.stringify(alerts)).toBe(true)
    for (const a of alerts) if (a.explain) expect(inner('en', a.explain)).not.toMatch(AZ)
  })

  it('decimal values, which the form accepts, are translated too', () => {
    for (const change of [{ sysBefore: 190.5 }, { sysAfter: 80.5 }, { pulse: 130.5 }, { pulse: 30.5 }]) {
      const alerts = checkReading({ ...base, ...change }, null as never, L)
      expect(alerts.length).toBeGreaterThan(0)
      for (const a of alerts) { expect(inner('en', a.text)).not.toMatch(AZ); expect(inner('en', a.text)).toContain(String(Object.values(change)[0])) }
    }
  })

  it('server message with a number', () => expect(inner('en', 'PIN səhvdir (qalan cəhd: 3)')).toBe('Wrong PIN (attempts left: 3)'))

  it('every message the PDF reader can get from the server is translated; the emergency number stays', () => {
    // read from the server code, so a changed message there fails here
    const code = readFileSync('server/index.mjs', 'utf8').split("url === '/api/tts'")
    const later = code[1].slice(code[1].indexOf('const handler =')) + readFileSync('server/gemini.mjs', 'utf8').match(/new Error\('AI bu[^']*'\)/)![0]
    const found = [...later.matchAll(/'([^'\n]*[əğıöüşçƏĞİÖÜŞÇ][^'\n]*)'/g)].map((m) => m[1]).filter((m) => /[.)]$/.test(m))
    expect(found.length).toBeGreaterThanOrEqual(5)
    for (const m of found) expect(inner('en', m), m).not.toMatch(AZ)
    const limit = /error: `(Çox sorğu[^`]*)`/.exec(code[0])![1].replace(/\$\{[^}]*\}/, '2')
    expect(inner('en', limit)).toBe('Too many requests were sent. Try again in 2 min. If it is an emergency, call 103 at once.')
  })

  it('text typed by people is shown as typed, except the usual relations and demo entries', () => {
    expect(typed('en', 'oğlu')).toBe('son'); expect(typed('az', 'oğlu')).toBe('oğlu')
    for (const own of ['özü', 'Son', 'Qeyd', '{at}', 'constructor']) expect(typed('en', own)).toBe(own)
  })

  it('every weight-gain level is translated', () => {
    for (let w = 59; w < 75; w += 0.5) for (const a of checkReading({ ...base, weightBefore: w }, { ...base, id: 'p', date: '2026-01-01' }, L)) expect(inner('en', a.text), a.text).not.toMatch(AZ)
  })

  it('a stored notice with several alerts is translated whole or not at all', () => {
    expect(inner('en', 'Təzyiq aşağıdır (sonra: 85); Nəbz sürətlidir: 120')).toBe('Blood pressure is low (after: 85); Pulse is fast: 120')
    expect(inner('en', 'Təzyiq aşağıdır (sonra: 85); naməlum mətn')).toBe('Təzyiq aşağıdır (sonra: 85); naməlum mətn')
  })
})
