// #80 storage failures in the middle of a deletion (in-memory store with injected faults).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map()
let failDel = 0
vi.mock('./kv.mjs', () => ({
  kvGet: async (k) => structuredClone(store.get(k) ?? null),
  kvSet: async (k, v) => { store.set(k, structuredClone(v)) },
  kvDel: async (k) => { if (failDel > 0) { failDel--; throw new Error('KV timeout') } store.delete(k) },
}))
const { cloudRoutes: r } = await import('./cloud.mjs')

const id = 'a'.repeat(64)
const put = (auth = 'x', extra = {}) => r['/api/backup/put']({ id, auth, iv: 'iv', blob: `cipher-${auth}`, ...extra })
const del = (auth = 'x') => r['/api/backup/delete']({ id, auth })
const log = () => store.get(`deleted:${id}`)?.log
beforeEach(() => { store.clear(); failDel = 0 })

describe('deletion interrupted between the record and the removal', () => {
  beforeEach(async () => { await put(); failDel = 1; await expect(del()).rejects.toThrow('KV timeout') })

  it('the leftover is never served again', async () => {
    expect(store.has(`backup:${id}`)).toBe(true)
    expect((await r['/api/backup/exists']({ id })).exists).toBe(false)
    await expect(r['/api/backup/get']({ id, auth: 'x' })).rejects.toMatchObject({ code: 404 })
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

describe('deletion log', () => {
  it('survives resume and repeated deletions, newest 20 kept, no auth hash or data in it', async () => {
    for (let i = 0; i < 22; i++) { await put('x', { resume: true }); await del() }
    expect(log()).toHaveLength(20)
    expect(log().slice(0, -1).every((e) => e.deletedAt && e.resumedAt)).toBe(true)
    expect(Object.keys(log().at(-1))).toEqual(['deletedAt'])
  })
  it('resume by someone who only knows the id gets no old data and leaves the log', async () => {
    await put('owner'); await del('owner')
    await put('stranger', { resume: true })
    expect(store.get(`backup:${id}`).blob).toBe('cipher-stranger')
    expect(log()).toHaveLength(1)
    await expect(del('owner')).rejects.toMatchObject({ code: 403 })
  })
  it('only the boolean true resumes', async () => {
    await put(); await del()
    await expect(put('x', { resume: 'true' })).rejects.toMatchObject({ code: 410 })
  })
})
