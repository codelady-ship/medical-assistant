// Model chain: a slow or failing model must not keep the user waiting. fetch is mocked; nothing leaves the machine.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

let gemini
let started
let plan
beforeAll(async () => {
  vi.stubEnv('GEMINI_API_KEY', 'test-only'); vi.stubEnv('GEMINI_MODEL', '')
  vi.resetModules()
  ;({ gemini } = await import('./gemini.mjs'))
})
beforeEach(() => {
  vi.useFakeTimers(); vi.spyOn(console, 'warn').mockImplementation(() => {})
  started = []; plan = {}
  vi.stubGlobal('fetch', (url, { signal }) => {
    const model = /models\/([^:]+):/.exec(url)[1]
    const { ms = 100, status = 200, text = model } = plan[model] ?? {}
    const entry = { model, aborted: false }
    started.push(entry)
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => resolve({ ok: status === 200, status, text: async () => 'x', json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) }), ms)
      signal.addEventListener('abort', () => { entry.aborted = true; clearTimeout(t); reject(new Error('aborted')) })
    })
  })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

const ask = (o = {}) => gemini({ system: 's', messages: [{ role: 'user', text: 'x' }], ...o })
const names = () => started.map((s) => s.model)
const LITE = 'gemini-3.5-flash-lite', LITE2 = 'gemini-flash-lite-latest', MAIN = 'gemini-flash-latest', SECOND = 'gemini-3.8-flash', THIRD = 'gemini-3.5-flash'

describe('gemini model chain', () => {
  it('a quick first model is the only request', async () => {
    const p = ask({ fast: true }); await vi.advanceTimersByTimeAsync(100)
    expect(await p).toBe(LITE)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(names()).toEqual([LITE])
  })
  it('chat: a hanging model is overtaken after 6 s and its request is cancelled', async () => {
    plan[LITE] = { ms: 59_000 }
    const p = ask({ fast: true }); await vi.advanceTimersByTimeAsync(6_100)
    expect(await p).toBe(LITE2)
    expect(started[0].aborted).toBe(true)
  })
  it('a slow first model still wins if it answers before the second', async () => {
    plan[LITE] = { ms: 7_000 }; plan[LITE2] = { ms: 5_000 }
    const p = ask({ fast: true }); await vi.advanceTimersByTimeAsync(7_000)
    expect(await p).toBe(LITE)
  })
  it('an overloaded model hands over at once', async () => {
    plan[MAIN] = { status: 503 }
    const p = ask(); await vi.advanceTimersByTimeAsync(200)
    expect(await p).toBe(SECOND)
  })
  it('drug and evidence work: slowness never brings in the lite model, only errors do', async () => {
    for (const m of [MAIN, SECOND, THIRD]) plan[m] = { ms: 55_000 }
    const slow = ask(); await vi.advanceTimersByTimeAsync(54_000)
    expect(names()).toEqual([MAIN, SECOND, THIRD])
    await vi.advanceTimersByTimeAsync(1_000); expect(await slow).toBe(MAIN)

    started = []; for (const m of [MAIN, SECOND, THIRD]) plan[m] = { status: 429 }
    const failed = ask(); await vi.advanceTimersByTimeAsync(500)
    expect(await failed).toBe(LITE)
  })
  it('broken JSON from one model goes to the next', async () => {
    plan[MAIN] = { text: '{"cut' }; plan[SECOND] = { text: '{"ok":1}' }
    const p = ask({ json: true }); await vi.advanceTimersByTimeAsync(300)
    expect(await p).toEqual({ ok: 1 })
  })
  it('a bad request is not retried; when every model fails the last error is reported', async () => {
    plan[MAIN] = { status: 400 }
    const bad = expect(ask()).rejects.toThrow('Gemini 400'); await vi.advanceTimersByTimeAsync(100); await bad
    expect(names()).toEqual([MAIN])
    for (const m of [LITE, LITE2, MAIN, SECOND, THIRD]) plan[m] = { status: 429 }
    const all = expect(ask()).rejects.toThrow('Gemini 429'); await vi.advanceTimersByTimeAsync(1_000); await all
  })
})
