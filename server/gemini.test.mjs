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
    const { ms = 100, status = 200, text = model, block, finishReason } = plan[model] ?? {}
    const entry = { model, aborted: false }
    started.push(entry)
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => resolve({ ok: status === 200, status, text: async () => 'x', json: async () => (block ? { promptFeedback: { blockReason: block } } : { candidates: [{ finishReason, content: { parts: [{ text }] } }] }) }), ms)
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
    expect(await failed).toBe(LITE2)
  })
  it('broken JSON from one model goes to the next', async () => {
    plan[MAIN] = { text: '{"cut' }; plan[SECOND] = { text: '{"ok":1}' }
    const p = ask({ json: true }); await vi.advanceTimersByTimeAsync(300)
    expect(await p).toEqual({ ok: 1 })
  })
  it('the lite model never overtakes a strong one that is still working, even after another strong one failed', async () => {
    plan[MAIN] = { ms: 40_000 }; plan[SECOND] = { ms: 50_000 }; plan[THIRD] = { status: 429 }
    const p = ask(); await vi.advanceTimersByTimeAsync(40_000)
    expect(await p).toBe(MAIN)
    expect(names()).toEqual([MAIN, SECOND, THIRD])
  })
  it('a failing backup does not cancel a healthy slower answer', async () => {
    plan[MAIN] = { ms: 20_000 }; for (const m of [SECOND, THIRD]) plan[m] = { status: 403 }
    const p = ask(); await vi.advanceTimersByTimeAsync(20_000)
    expect(await p).toBe(MAIN)
  })
  it('an unavailable or empty lite model does not break the chat', async () => {
    plan[LITE] = { status: 403 }; plan[LITE2] = { text: ' ' }
    const p = ask({ fast: true }); await vi.advanceTimersByTimeAsync(400)
    expect(await p).toBe(MAIN)
  })
  it('a safety block ends the call: no other model is asked, and the user is pointed to 103', async () => {
    for (const p of [{ block: 'SAFETY' }, { finishReason: 'PROHIBITED_CONTENT', text: '' }, { finishReason: 'SAFETY', text: 'yarımçıq' }]) {
      started = []; plan[LITE] = p
      const r = expect(ask({ fast: true })).rejects.toMatchObject({ code: 422, message: expect.stringContaining('103') })
      await vi.advanceTimersByTimeAsync(500); await r
      expect(names()).toEqual([LITE])
    }
  })
  it('a malformed request is not repeated, but a 400 from a backup does not cancel a running answer', async () => {
    plan[MAIN] = { status: 400 }
    const bad = expect(ask()).rejects.toThrow('Gemini 400'); await vi.advanceTimersByTimeAsync(500); await bad
    expect(names()).toEqual([MAIN])
    started = []; plan[MAIN] = { ms: 40_000 }; plan[SECOND] = { status: 400 }
    const p = ask(); await vi.advanceTimersByTimeAsync(40_000)
    expect(await p).toBe(MAIN); expect(names()).toEqual([MAIN, SECOND])
  })
  it('a 400 from a lite model alone does not end the chat', async () => {
    plan[LITE] = { status: 400 }; plan[LITE2] = { status: 400 }
    const p = ask({ fast: true }); await vi.advanceTimersByTimeAsync(500)
    expect(await p).toBe(MAIN)
  })
  it('each model is tried once; when all fail the last error is reported', async () => {
    for (const m of [LITE, LITE2, MAIN, SECOND, THIRD]) plan[m] = { status: 429 }
    const all = expect(ask()).rejects.toThrow('Gemini 429'); await vi.advanceTimersByTimeAsync(1_000); await all
    expect(names()).toEqual([MAIN, SECOND, THIRD, LITE2])
  })
  it('models that never answer are cut off at 60 s each, so the call always ends', async () => {
    vi.useRealTimers()
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => AbortSignal.abort(new Error('timeout')))
    vi.stubGlobal('fetch', (_u, { signal }) => Promise.reject(signal.reason))
    await expect(ask({ fast: true })).rejects.toThrow('timeout')
    expect(AbortSignal.timeout).toHaveBeenCalledTimes(4)
    expect(AbortSignal.timeout).toHaveBeenCalledWith(60_000)
  })
})
