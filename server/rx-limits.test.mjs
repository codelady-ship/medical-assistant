// Input limits of /api/rx/check: nothing is dropped silently. Gemini and the drug check itself are mocked.
import http from 'node:http'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'

const checkRx = vi.fn()
vi.mock('./gemini.mjs', () => ({ gemini: vi.fn(), hasKey: () => true, modelName: () => 'mock' }))
vi.mock('./rx.mjs', () => ({ checkRx: (...a) => checkRx(...a) }))
const { handle } = await import('./index.mjs')

let server, url
beforeAll(async () => { server = http.createServer(handle); await new Promise((r) => server.listen(0, '127.0.0.1', r)); url = `http://127.0.0.1:${server.address().port}/api/rx/check` })
afterAll(() => new Promise((r) => server.close(r)))
beforeEach(() => { checkRx.mockReset().mockResolvedValue({ results: [] }) })
const post = (body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const drugs = (n) => Array.from({ length: n }, (_, i) => 'D' + i)

it('more than 10 drugs or an overlong name is refused, not cut', async () => {
  expect((await post({ drugs: drugs(10) })).status).toBe(200)
  expect((await post({ drugs: drugs(11) })).status).toBe(400)
  expect((await post({ drugs: ['x'.repeat(101)] })).status).toBe(400)
  expect(checkRx).toHaveBeenCalledTimes(1)
})

it('a history or medicine list that had to be cut is reported to the check', async () => {
  const sent = async (patient) => { await post({ drugs: ['D'], patient }); return checkRx.mock.lastCall[0].patient }
  expect((await sent({ history: [{ date: '2025', text: 'demo' }], currentMeds: ['A'] })).cut).toBe(false)
  expect(await sent({})).toMatchObject({ cut: false, history: [], currentMeds: [] })
  const long = await sent({ history: [{ date: 'd'.repeat(99), text: 't'.repeat(301), organ: 'o'.repeat(99) }] })
  expect(long.cut).toBe(true); expect(long.history[0]).toEqual({ date: 'd'.repeat(20), text: 't'.repeat(300), organ: 'o'.repeat(60) })
  expect((await sent({ history: Array(101).fill({ text: 'x' }) })).cut).toBe(true)
  expect((await sent({ currentMeds: ['m'.repeat(101)] })).cut).toBe(true)
  expect((await sent({ currentMeds: drugs(31) })).cut).toBe(true)
})
