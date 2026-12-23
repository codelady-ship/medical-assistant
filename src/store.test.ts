// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { activeSub, addPlan, canSee, isValidFin, load, normFin, save, today, type DB } from './store'
import type { Member } from './types'

beforeEach(() => localStorage.clear())

describe('FIN helpers (prototype only — FIN is an identifier, never authentication)', () => {
  it('accepts 7 upper-case letters/digits only', () => {
    expect(isValidFin('7XYZ789')).toBe(true)
    expect(isValidFin('7xyz789')).toBe(false)
    expect(isValidFin('7XYZ78')).toBe(false)
    expect(isValidFin('7XYZ7890')).toBe(false)
    expect(isValidFin('7XY Z78')).toBe(false)
  })
  it('normalises input', () => {
    expect(normFin('  7xyz789 ')).toBe('7XYZ789')
  })
})

it('the demo calendar always has plans ahead of today', () => {
  vi.useFakeTimers({ now: new Date('2027-05-30T10:00:00Z') })
  expect(load().calendar.map((c) => c.date)).toEqual(['2027-06-01', '2027-06-04'])
  // the same browser three weeks later: demo plans move ahead, a plan of the user stays where it was
  const db = load()
  save({ ...db, calendar: [...db.calendar, { ...db.calendar[0], id: 'x1', title: 'Analiz' }] })
  vi.setSystemTime(new Date('2027-06-20T10:00:00Z'))
  expect(load().calendar.map((c) => c.date)).toEqual(['2027-06-22', '2027-06-25', '2027-06-01'])
  vi.useRealTimers()
})

it('uses the date in Baku, not in UTC, between 00:00 and 04:00', () => {
  vi.stubEnv('TZ', 'Asia/Baku'); vi.useFakeTimers({ now: new Date('2026-12-22T21:30:00Z') })
  try {
    expect(today()).toBe('2026-12-23')
    expect(load().calendar.map((c) => c.date)).toEqual(['2026-12-25', '2026-12-28'])
  } finally { vi.useRealTimers(); vi.unstubAllEnvs() }
})

it('a damaged calendar entry without a title never replaces the saved data with the demo', () => {
  const db = load()
  save({ ...db, members: [{ ...db.members[0], name: 'Test' }], calendar: [{ id: 'c1', date: '2020-01-01' } as unknown as DB['calendar'][0]] })
  expect(load().members[0].name).toBe('Test')
})

describe('subscriptions', () => {
  it('adds one month or one year', () => {
    expect(addPlan('2026-01-15', 'monthly')).toBe('2026-02-15')
    expect(addPlan('2026-12-06', 'yearly')).toBe('2027-12-06')
    expect(addPlan('2026-12-15', 'monthly')).toBe('2027-01-15')
  })
  it('ends on the last day when the month is shorter', () => {
    expect(addPlan('2027-01-31', 'monthly')).toBe('2027-02-28')
    expect(addPlan('2028-01-31', 'monthly')).toBe('2028-02-29')
    expect(addPlan('2027-08-31', 'monthly')).toBe('2027-09-30')
    expect(addPlan('2028-02-29', 'yearly')).toBe('2029-02-28')
  })
  it('activeSub only returns an unexpired subscription of that owner', () => {
    vi.useFakeTimers({ now: new Date('2026-12-06T10:00:00Z') })
    const db = { subs: [
      { ownerFin: 'AAAAAA1', plan: 'monthly', start: '2026-10-01', end: '2026-11-01' },
      { ownerFin: 'BBBBBB2', plan: 'yearly', start: '2026-01-01', end: '2027-01-01' },
    ] } as unknown as DB
    expect(activeSub(db, 'AAAAAA1')).toBeUndefined()
    expect(activeSub(db, 'BBBBBB2')?.plan).toBe('yearly')
    expect(activeSub(db, 'CCCCCC3')).toBeUndefined()
    vi.useRealTimers()
  })
})

describe('canSee (prototype visibility rule)', () => {
  const m = { id: 'm', fin: 'MEMBER1', ownerFin: 'OWNER01', contacts: [{ fin: 'FRIEND1' }] } as unknown as Member
  it('owner, the member and listed contacts only', () => {
    expect(canSee(m, 'OWNER01')).toBe(true)
    expect(canSee(m, 'MEMBER1')).toBe(true)
    expect(canSee(m, 'FRIEND1')).toBe(true)
    expect(canSee(m, 'STRANGE')).toBe(false)
    expect(canSee({ ...m, contacts: undefined }, 'FRIEND1')).toBe(false)
  })
})

describe('load / save', () => {
  it('seeds synthetic demo data on first run and persists it', () => {
    const db = load()
    expect(db.members.length).toBeGreaterThan(0)
    expect(localStorage.getItem('medasist.v5')).not.toBeNull()
  })
  it('recovers from corrupt storage', () => {
    const db = load('{not json')
    expect(Array.isArray(db.members)).toBe(true)
  })
  it('fills missing collections from older saves', () => {
    const db = load(JSON.stringify({ members: [] }))
    expect(db.readings).toEqual([])
    expect(db.names).toEqual({})
    expect(db.pros.length).toBeGreaterThan(0)
  })
  it('round-trips through save', () => {
    const db = load()
    db.names = { X: 'Y' }
    save(db)
    expect(load().names).toEqual({ X: 'Y' })
  })
})
