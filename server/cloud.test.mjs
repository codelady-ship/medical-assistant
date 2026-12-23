// #80 storage failures in the middle of a deletion (in-memory store with injected faults).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map()
let failSwap = 0
let beforeSwap = null // runs once, between the PIN check and the write
vi.mock('./kv.mjs', () => ({
  kvGet: async (k) => structuredClone(store.get(k) ?? null),
  kvSet: async (k, v) => { store.set(k, structuredClone(v)) },
  kvDel: async (k) => { store.delete(k) },
  kvTry: async (k, ttl, max) => { const n = store.get(k) ?? 0; if (n >= max) return 0; store.set(k, n + 1); return n + 1 },
  kvRefund: async (k) => { if (store.get(k) > 0) store.set(k, store.get(k) - 1) },
  kvSwap: async (checks, writes) => {
    if (failSwap > 0) { failSwap--; throw new Error('KV timeout') }
    if (beforeSwap) { const f = beforeSwap; beforeSwap = null; f() }
    for (const [k, p] of checks) { const c = store.get(k); if (p == null ? c : !c || !JSON.stringify(c).startsWith(p)) return false }
    for (const [k, v] of writes) { if (v === null) store.delete(k); else store.set(k, structuredClone(v)) }
    return true
  },
}))
const { cloudRoutes: r } = await import('./cloud.mjs')

const id = 'a'.repeat(64)
const OWNER = '1'.repeat(64)
const OTHER = '2'.repeat(64)
const put = (auth = OWNER, extra = {}) => r['/api/backup/put']({ id, auth, iv: 'iv', blob: 'cipher', ...extra })
const del = (auth = OWNER) => r['/api/backup/delete']({ id, auth })
const log = () => store.get(`deleted:${id}`)?.log
beforeEach(() => { store.clear(); failSwap = 0; beforeSwap = null })

describe('interrupted or left over', () => {
  it('a deletion that fails changes nothing, so the app can say so honestly', async () => {
    await put(); failSwap = 1
    await expect(del()).rejects.toThrow('KV timeout')
    expect((await r['/api/backup/exists']({ id })).exists).toBe(true)
    expect(log()).toBeUndefined()
  })
  it('a hidden leftover copy is never served and goes away with the next save or delete', async () => {
    for (const act of [() => put().catch((e) => expect(e.code).toBe(410)), () => del()]) {
      store.clear(); await put(); const left = store.get(`backup:${id}`); await del(); store.set(`backup:${id}`, left)
      expect((await r['/api/backup/exists']({ id })).exists).toBe(false)
      await expect(r['/api/backup/get']({ id, auth: OWNER })).rejects.toMatchObject({ code: 404 })
      await act()
      expect(store.has(`backup:${id}`)).toBe(false)
      expect(log()).toHaveLength(1)
    }
  })
})

describe('a PIN change between the check and the write (security scans of #87)', () => {
  const NEW = 'f'.repeat(64)
  it('a deletion with the old PIN is checked again and refused; nothing is lost', async () => {
    await put()
    beforeSwap = () => store.set(`backup:${id}`, { ...store.get(`backup:${id}`), verifier: NEW })
    await expect(del()).rejects.toMatchObject({ code: 403 })
    expect(store.has(`deleted:${id}`)).toBe(false)
    expect(store.get(`backup:${id}`).verifier).toBe(NEW)
  })
  it('turning saving back on with the old PIN is refused and does not touch a fresh copy', async () => {
    await put(); await del()
    beforeSwap = () => { store.set(`deleted:${id}`, { log: [] }); store.set(`backup:${id}`, { verifier: NEW, iv: 'i', blob: 'fresh' }) }
    await expect(put(OWNER, { resume: true })).rejects.toMatchObject({ code: 403 })
    expect(store.get(`backup:${id}`).blob).toBe('fresh')
  })
})

describe('an old device and newer data', () => {
  const at = () => store.get(`backup:${id}`).savedAt
  const other = (savedAt, iv) => { store.set(`backup:${id}`, { verifier: store.get(`backup:${id}`).verifier, iv, blob: 'newer', savedAt }) }
  it('refuses an upload that does not know the current copy, and accepts one that does', async () => {
    const { savedAt } = await put(OWNER, { savedAt: null }) // first copy: nothing to know
    other('2030-01-01T00:00:00.000Z', 'iv2')
    for (const known of [savedAt, null]) await expect(put(OWNER, { savedAt: known })).rejects.toMatchObject({ code: 409 })
    expect(store.get(`backup:${id}`).blob).toBe('newer')
    await put(OWNER, { savedAt: at(), blob: 'mine' })
    expect(store.get(`backup:${id}`).blob).toBe('mine')
  })
  it('checks and writes in one step: a copy that arrives in between is not overwritten', async () => {
    const { savedAt } = await put()
    beforeSwap = () => other('2030-01-01T00:00:00.000Z', 'iv2')
    await expect(put(OWNER, { savedAt })).rejects.toMatchObject({ code: 409 })
    expect(store.get(`backup:${id}`).blob).toBe('newer')
  })
  it('a page opened before this rule sends no savedAt and is not locked out', async () => {
    await put(); await put(OWNER, { blob: 'old page' })
    expect(store.get(`backup:${id}`).blob).toBe('old page')
  })
  it('an upload whose answer was lost is recognised by its iv, not taken for another device', async () => {
    await put(OWNER, { savedAt: null, iv: 'lost' })
    await put(OWNER, { savedAt: null, sent: 'lost', iv: 'next', blob: 'next' })
    expect(store.get(`backup:${id}`).blob).toBe('next')
  })
  it('any of several unanswered uploads is recognised', async () => {
    await put(OWNER, { savedAt: null, iv: 'a' })
    await put(OWNER, { savedAt: null, sent: ['a', 'b'], iv: 'c', blob: 'mine' })
    expect(store.get(`backup:${id}`).blob).toBe('mine')
    await expect(put(OWNER, { savedAt: null, sent: ['a', 'b'] })).rejects.toMatchObject({ code: 409 })
    await expect(put(OWNER, { savedAt: null, sent: { a: 1 } })).rejects.toMatchObject({ code: 409 })
  })
  it('the wrong PIN learns nothing about versions; malformed savedAt is refused', async () => {
    await put()
    await expect(put(OTHER, { savedAt: null })).rejects.toMatchObject({ code: 403 })
    await expect(put(OWNER, { savedAt: { a: 1 } })).rejects.toMatchObject({ code: 400 })
  })
  it('after a deletion: 410 as before, and resume works whatever the device remembers', async () => {
    const { savedAt } = await put(); await del()
    await expect(put(OWNER, { savedAt })).rejects.toMatchObject({ code: 410 })
    await put(OWNER, { savedAt, resume: true })
    // another device already turned saving on: resume does not overwrite its copy
    other('2030-01-01T00:00:00.000Z', 'iv2')
    await expect(put(OWNER, { savedAt, resume: true })).rejects.toMatchObject({ code: 409 })
  })
})

describe('deletion log', () => {
  it('survives resume and repeated deletions, newest 20 kept; the PIN check hash goes away on resume', async () => {
    for (let i = 0; i < 22; i++) { await put(OWNER, { resume: true }); await del() }
    expect(log()).toHaveLength(20)
    expect(log().slice(0, -1).every((e) => e.deletedAt && e.resumedAt)).toBe(true)
    expect(Object.keys(log().at(-1))).toEqual(['deletedAt'])
    await put(OWNER, { resume: true })
    expect(Object.keys(store.get(`deleted:${id}`))).toEqual(['log'])
  })
  it('only the boolean true resumes', async () => {
    await put(); await del()
    await expect(put(OWNER, { resume: 'true' })).rejects.toMatchObject({ code: 410 })
  })
})

describe('someone who only knows the FIN cannot undo a deletion (security scan of #80)', () => {
  beforeEach(async () => { await put(); await del() })
  const stillOff = async () => {
    await expect(put()).rejects.toMatchObject({ code: 410 })
    expect(store.has(`backup:${id}`)).toBe(false)
    expect(log()).toEqual([{ deletedAt: expect.any(String) }])
  }
  it('resume with another PIN is refused, changes nothing and counts towards the lockout', async () => {
    await expect(put(OTHER, { resume: true })).rejects.toMatchObject({ code: 403 })
    await stillOff()
    for (let i = 0; i < 4; i++) await expect(put(OTHER, { resume: true })).rejects.toMatchObject({ code: 403 })
    await expect(put(OTHER, { resume: true })).rejects.toMatchObject({ code: 429 })
  })
  it('malformed auth or iv is refused before anything is written', async () => {
    for (const auth of [{ toString: 1, valueOf: 1 }, ['1'], 'short', undefined]) {
      await expect(put(auth ?? null, { resume: true })).rejects.toMatchObject({ code: 400 })
      await expect(r['/api/backup/delete']({ id, auth })).rejects.toMatchObject({ code: 400 })
    }
    await expect(put(OWNER, { resume: true, iv: { a: 1 } })).rejects.toMatchObject({ code: 400 })
    await stillOff()
  })
  it('a resume that fails while writing leaves saving off', async () => {
    failSwap = 1
    await expect(put(OWNER, { resume: true })).rejects.toThrow('KV timeout')
    await stillOff()
  })
  it('delete does not confirm the earlier deletion without the PIN', async () => {
    await expect(del(OTHER)).rejects.toMatchObject({ code: 403 })
  })
})
