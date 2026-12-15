// #80 storage failures in the middle of a deletion (in-memory store with injected faults).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map()
let failDel = 0
let failSet = 0
let onSet = null // runs once, just after a write to the given key prefix
vi.mock('./kv.mjs', () => ({
  kvGet: async (k) => structuredClone(store.get(k) ?? null),
  kvSet: async (k, v) => { if (failSet > 0) { failSet--; throw new Error('KV timeout') } store.set(k, structuredClone(v)); if (onSet && k.startsWith(onSet[0])) { const f = onSet[1]; onSet = null; f() } },
  kvIncr: async (k, ttl, by = 1) => { const n = (store.get(k) ?? 0) + by; store.set(k, n); return n },
  kvSetIf: async (k, v, prefix) => {
    const cur = store.get(k)
    if (prefix == null ? cur : !cur || !JSON.stringify(cur).startsWith(prefix)) return false
    if (failSet > 0) { failSet--; throw new Error('KV timeout') }
    store.set(k, structuredClone(v)); return true
  },
  kvDel: async (k) => { if (failDel > 0) { failDel--; throw new Error('KV timeout') } store.delete(k) },
}))
const { cloudRoutes: r } = await import('./cloud.mjs')

const id = 'a'.repeat(64)
const OWNER = '1'.repeat(64)
const OTHER = '2'.repeat(64)
const put = (auth = OWNER, extra = {}) => r['/api/backup/put']({ id, auth, iv: 'iv', blob: 'cipher', ...extra })
const del = (auth = OWNER) => r['/api/backup/delete']({ id, auth })
const log = () => store.get(`deleted:${id}`)?.log
beforeEach(() => { store.clear(); failDel = 0; failSet = 0 })

describe('deletion interrupted between the record and the removal', () => {
  beforeEach(async () => { await put(); failDel = 1; await expect(del()).rejects.toThrow('KV timeout') })

  it('the leftover is never served again', async () => {
    expect(store.has(`backup:${id}`)).toBe(true)
    expect((await r['/api/backup/exists']({ id })).exists).toBe(false)
    await expect(r['/api/backup/get']({ id, auth: OWNER })).rejects.toMatchObject({ code: 404 })
  })
  it('the next automatic save finishes the deletion and is refused', async () => {
    await expect(put()).rejects.toMatchObject({ code: 410 })
    expect(store.has(`backup:${id}`)).toBe(false)
  })
  it('pressing delete again finishes it without a second log entry', async () => {
    await del()
    expect(store.has(`backup:${id}`)).toBe(false)
    expect(log()).toHaveLength(1)
  })
})

describe('a PIN change that overlaps (security re-scan of #87)', () => {
  it('a deletion checked with the old PIN does not put the old PIN back in charge', async () => {
    await put()
    onSet = ['deleted:', () => store.set(`backup:${id}`, { ...store.get(`backup:${id}`), verifier: 'f'.repeat(64) })]
    await expect(del()).rejects.toMatchObject({ code: 409 })
    expect(store.get(`deleted:${id}`)).toEqual({ log: [] })
    expect(store.get(`backup:${id}`).verifier).toBe('f'.repeat(64))
  })
  it('turning saving back on with the old PIN does not either', async () => {
    await put(); await del()
    onSet = ['backup:', () => store.set(`deleted:${id}`, { ...store.get(`deleted:${id}`), verifier: 'f'.repeat(64) })]
    await expect(put(OWNER, { resume: true })).rejects.toMatchObject({ code: 409 })
    expect(store.get(`deleted:${id}`).verifier).toBe('f'.repeat(64))
    expect(store.has(`backup:${id}`)).toBe(false)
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
    failSet = 1
    await expect(put(OWNER, { resume: true })).rejects.toThrow('KV timeout')
    await stillOff()
  })
  it('delete does not confirm the earlier deletion without the PIN', async () => {
    await expect(del(OTHER)).rejects.toMatchObject({ code: 403 })
  })
})
