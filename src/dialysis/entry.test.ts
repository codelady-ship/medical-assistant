import { describe, expect, it } from 'vitest'
import { num, readChat, validate } from './entry'

const ok = { weightBefore: 64, weightAfter: 62, sysBefore: 145, diaBefore: 88, sysAfter: 128, diaAfter: 79, pulse: 76 }

describe('dialysis entry validation (mirrors the API)', () => {
  it('accepts a complete entry; measured fluid is optional', () => {
    expect(validate(ok, '2026-12-01', '2026-12-07')).toEqual([])
  })
  it('requires the core fields', () => {
    expect(validate({ ...ok, pulse: undefined }, '2026-12-01', '2026-12-07')).toEqual([{ field: 'pulse', code: 'required' }])
  })
  it('rejects impossible values, systolic not above diastolic and future dates', () => {
    expect(validate({ ...ok, weightBefore: 640 }, '2026-12-01', '2026-12-07')).toContainEqual({ field: 'weightBefore', code: 'range' })
    expect(validate({ ...ok, sysAfter: 70, diaAfter: 80 }, '2026-12-01', '2026-12-07')).toContainEqual({ field: 'sysAfter', code: 'bp' })
    expect(validate({ ...ok, ufLiters: 25 }, '2026-12-01', '2026-12-07')).toContainEqual({ field: 'ufLiters', code: 'range' })
    expect(validate(ok, '2026-12-08', '2026-12-07')).toContainEqual({ code: 'future' })
  })
  it('parses decimal commas and empty input', () => {
    expect(num('64,2')).toBe(64.2)
    expect(num(' ')).toBeUndefined()
    expect(Number.isNaN(num('abc'))).toBe(true)
  })
})

describe('chat text reader (rule-based, preview before saving)', () => {
  it('reads an Azerbaijani message', () => {
    expect(readChat('Çəki əvvəl 64,2 kq, sonra 62; təzyiq əvvəl 145/88, sonra 128/79; nəbz 76; maye 2,1 litr. Özümü pis hiss edirəm'))
      .toEqual({ weightBefore: 64.2, weightAfter: 62, sysBefore: 145, diaBefore: 88, sysAfter: 128, diaAfter: 79, pulse: 76, ufLiters: 2.1, feelsBad: true })
  })
  it('reads an English message and millilitres', () => {
    expect(readChat('weight before 70 after 68.5, bp 150/90 after 130/80, pulse 80, fluid 1900 ml'))
      .toEqual({ weightBefore: 70, weightAfter: 68.5, sysBefore: 150, diaBefore: 90, sysAfter: 130, diaAfter: 80, pulse: 80, ufLiters: 1.9 })
  })
  it('returns only what it recognised (never guesses)', () => {
    expect(readChat('nəbz 90')).toEqual({ pulse: 90 })
    expect(readChat('bu gün yaxşıyam')).toEqual({})
    // weight without "after" is not split into two values
    expect(readChat('çəki 64')).toEqual({})
  })
})
