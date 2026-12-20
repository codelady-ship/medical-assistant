import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { checkPin, loadPins, rememberPin } from './pin'

beforeEach(() => {
  const m = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) })
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T10:00:00Z') })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

it('locks after five wrong PINs, also for the right one, and opens after five minutes', async () => {
  await rememberPin('AAA0001', '2580')
  for (let left = 4; left > 0; left--) expect(await checkPin('AAA0001', '0000')).toEqual({ ok: false, left, lockedMs: 0 })
  expect(await checkPin('AAA0001', '0000')).toEqual({ ok: false, left: 0, lockedMs: 300_000 })
  expect((await checkPin('AAA0001', '2580')).ok).toBe(false)
  vi.setSystemTime(new Date('2026-12-20T10:05:01Z'))
  expect(await checkPin('AAA0001', '2580')).toEqual({ ok: true })
  expect(loadPins().AAA0001.fails).toBe(0)
})
it('checks that run at the same time cannot clear the lock', async () => {
  await rememberPin('AAA0001', '2580')
  await Promise.all(Array.from({ length: 8 }, () => checkPin('AAA0001', '0000')))
  expect(loadPins().AAA0001.lockUntil).toBeGreaterThan(Date.now())
  expect((await checkPin('AAA0001', '2580')).ok).toBe(false)
})
it('a linked computer without a PIN record has the same limit and gets no PIN record', async () => {
  const verify = async (p: string) => p === '2580'
  expect(await checkPin('AAA0001', '2580', verify)).toEqual({ ok: true })
  expect((await checkPin('AAA0001', '2580')).ok).toBe(false) // nothing to check against = refused
  for (let i = 0; i < 4; i++) await checkPin('AAA0001', '0000', verify)
  expect((await checkPin('AAA0001', '2580', verify)).ok).toBe(false)
  expect(loadPins()).toEqual({})
})
