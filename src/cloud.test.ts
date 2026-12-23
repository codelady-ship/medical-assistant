// End-to-end crypto: browser module (src/cloud.ts) against the real prototype server (server/index.mjs)
// over HTTP. Proves the server only ever sees ciphertext and enforces PIN lockout / one-time link codes.
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { approveLink, autoBackup, backupExists, backupId, deleteBackup, deriveKeys, isBackupOff, isNewerCopy, downloadBackup, keysFromRaw, markEdited, openBackup, pollLink, startLink, uploadBackup } from './cloud'
// @ts-expect-error — plain JS module without types
import { handle } from '../server/index.mjs'
// @ts-expect-error — plain JS module without types
import { kvGet } from '../server/kv.mjs'

/** Each device has its own browser storage */
const device = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } }
const use = (d: ReturnType<typeof device>) => vi.stubGlobal('localStorage', d)

let server: http.Server
let loseAnswer = false
let offline = false
const seen: string[] = []

beforeAll(async () => {
  server = http.createServer(handle)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const realFetch = globalThis.fetch
  use(device())
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (offline) throw new TypeError('network')
    seen.push(String(init?.body ?? ''))
    if (url === '/api/backup/get') expect(init?.signal).toBeInstanceOf(AbortSignal) // it holds the lock of all tabs
    const r = await realFetch(base + url, init)
    if (loseAnswer) { loseAnswer = false; throw new TypeError('network') }
    return r
  })
})
afterAll(() => new Promise<void>((r) => server.close(() => r())))

// Synthetic, randomised identifiers so parallel/re-runs never collide (not real FINs: 8 chars).
const fin = () => 'SYN' + Math.floor(Math.random() * 1e5).toString().padStart(5, '0')

// Real PBKDF2 (310 000 rounds) several times per test: 5 s is too tight when the whole suite runs in parallel
vi.setConfig({ testTimeout: 20_000 })

describe('key derivation', () => {
  it('is deterministic for FIN+PIN and differs for another PIN', async () => {
    const f = fin()
    const a = await deriveKeys(f, '1234')
    const b = await deriveKeys(f, '1234')
    const c = await deriveKeys(f, '1235')
    expect(a.auth).toBe(b.auth)
    expect(a.auth).not.toBe(c.auth)
    expect(a.auth).toMatch(/^[0-9a-f]{64}$/)
    expect((await keysFromRaw(f, a.raw)).auth).toBe(a.auth)
  })
  it('backup id is a hash, not the FIN', async () => {
    const f = fin()
    const id = await backupId(f)
    expect(id).toMatch(/^[0-9a-f]{64}$/)
    expect(id).not.toContain(f)
  })
})

describe('encrypted backup', () => {
  it('round-trips and the server never receives plaintext', async () => {
    const f = fin()
    const k = await deriveKeys(f, '4321')
    const secret = { note: 'synthetic-secret-' + f }
    seen.length = 0
    await uploadBackup(k, secret)
    expect(seen.join()).not.toContain('synthetic-secret')
    expect(seen.join()).not.toContain(f)
    expect((await backupExists(f)).exists).toBe(true)
    expect((await downloadBackup<typeof secret>(k)).data).toEqual(secret)
  })

  it('wrong PIN is refused, and 5 failures lock the backup', async () => {
    const f = fin()
    await uploadBackup(await deriveKeys(f, '1111'), { x: 1 })
    const wrong = await deriveKeys(f, '2222')
    for (let i = 1; i <= 4; i++) await expect(downloadBackup(wrong)).rejects.toMatchObject({ status: 403 })
    await expect(downloadBackup(wrong)).rejects.toMatchObject({ status: 403 })
    // now even the right PIN is locked out
    await expect(downloadBackup(await deriveKeys(f, '1111'))).rejects.toMatchObject({ status: 429 })
  })

  it('another PIN cannot overwrite an existing backup', async () => {
    const f = fin()
    await uploadBackup(await deriveKeys(f, '1111'), { v: 1 })
    await expect(uploadBackup(await deriveKeys(f, '9999'), { v: 2 })).rejects.toMatchObject({ status: 403 })
  })
})

describe('deleting the server copy (#80)', () => {
  it('removes the copy; a device that still has the keys cannot silently bring it back', async () => {
    const f = fin()
    const k = await deriveKeys(f, '4321')
    await uploadBackup(k, { v: 1 })
    await deleteBackup(k)
    expect((await backupExists(f)).exists).toBe(false)
    await expect(downloadBackup(k)).rejects.toMatchObject({ status: 404 })
    const e = await uploadBackup(k, { v: 2 }).catch((x) => x)
    expect(isBackupOff(e)).toBe(true)
    expect((await backupExists(f)).exists).toBe(false)
    await deleteBackup(k) // repeating is harmless
  })
  it('keeps only the deletion record on the server: time and PIN check hash, no data', async () => {
    const f = fin()
    const k = await deriveKeys(f, '4321')
    await uploadBackup(k, { v: 1 })
    await deleteBackup(k)
    const id = await backupId(f)
    expect(await kvGet(`deleted:${id}`)).toEqual({ verifier: expect.stringMatching(/^[0-9a-f]{64}$/), log: [{ deletedAt: expect.stringMatching(/^\d{4}-/) }] })
    expect(await kvGet(`backup:${id}`)).toBeNull()
  })
  it('wrong PIN cannot delete and counts towards the same lockout', async () => {
    const f = fin()
    const right = await deriveKeys(f, '1111')
    await uploadBackup(right, { v: 1 })
    const wrong = await deriveKeys(f, '2222')
    for (let i = 0; i < 5; i++) await expect(deleteBackup(wrong)).rejects.toMatchObject({ status: 403 })
    await expect(deleteBackup(right)).rejects.toMatchObject({ status: 429 })
    expect((await backupExists(f)).exists).toBe(true)
  })
  it('saving restarts only on an explicit request, then works normally', async () => {
    const f = fin()
    const k = await deriveKeys(f, '4321')
    await uploadBackup(k, { v: 1 })
    await deleteBackup(k)
    await uploadBackup(k, { v: 2 }, true)
    await uploadBackup(k, { v: 3 })
    expect((await downloadBackup(k)).data).toEqual({ v: 3 })
    // the deletion stays in the log after resuming
    const { log } = await kvGet(`deleted:${await backupId(f)}`)
    expect(log).toEqual([{ deletedAt: expect.any(String), resumedAt: expect.any(String) }])
  })
  it('deleting before the first copy has arrived still blocks the later upload', async () => {
    const f = fin()
    const k = await deriveKeys(f, '4321')
    await deleteBackup(k)
    await expect(uploadBackup(k, { v: 1 })).rejects.toMatchObject({ status: 410 })
  })
  it('uploads racing with the deletion never leave a copy behind', async () => {
    const f = fin()
    const k = await deriveKeys(f, '4321')
    for (let i = 0; i < 5; i++) {
      await uploadBackup(k, { v: 1 }, true)
      await Promise.allSettled([uploadBackup(k, { v: 2 }), deleteBackup(k), uploadBackup(k, { v: 3 })])
      expect((await backupExists(f)).exists).toBe(false)
    }
  })
})

describe('two devices with the same FIN and PIN', () => {
  const none = () => { throw new Error('must not replace data') }
  it('a device that was closed takes the newer copy and sends nothing; one with its own changes keeps them and is told', async () => {
    const k = await deriveKeys(fin(), '4321'), phone = device(), computer = device()
    use(phone); await uploadBackup(k, { v: 1 })
    let mine: unknown = null
    use(computer); expect(await openBackup(k, (d) => { mine = d; return true }, true)).toMatchObject({ state: 'taken' })
    use(phone); markEdited(); await autoBackup(k, () => ({ v: 2 }))
    // reopened without an edit
    use(computer); seen.length = 0
    expect(await openBackup(k, (d) => { mine = d; return true })).toMatchObject({ state: 'taken' })
    expect(mine).toEqual({ v: 2 })
    await autoBackup(k, none)
    expect(seen).toHaveLength(1) // only the download
    // both changed
    use(phone); markEdited(); await autoBackup(k, () => ({ v: 3 }))
    use(computer); markEdited()
    expect(await autoBackup(k, () => ({ v: 'old' })).catch(isNewerCopy)).toBe(true)
    expect(await openBackup(k, none)).toEqual({ state: 'newer' })
    expect((await downloadBackup(k)).data).toEqual({ v: 3 })
    await openBackup(k, (d) => { mine = d; return true }, true) // the person chose the server copy
    markEdited(); await autoBackup(k, () => ({ v: 4 }))
    expect((await downloadBackup(k)).data).toEqual({ v: 4 })
  })
  it('a lost answer is not another device: the next save and the next opening go on', async () => {
    const k = await deriveKeys(fin(), '4321')
    use(device()); await uploadBackup(k, { v: 1 })
    markEdited(); loseAnswer = true
    await expect(autoBackup(k, () => ({ v: 2 }))).rejects.toThrow('Serverlə əlaqə yoxdur')
    await autoBackup(k, () => ({ v: 3 }))
    markEdited(); loseAnswer = true
    await expect(autoBackup(k, () => ({ v: 4 }))).rejects.toThrow('Serverlə əlaqə yoxdur')
    expect(await openBackup(k, none)).toMatchObject({ state: 'same' })
    expect((await downloadBackup(k)).data).toEqual({ v: 4 })
  })
  it('a lost answer followed by failed saves is still our own copy, on the next save and on opening', async () => {
    const k = await deriveKeys(fin(), '4321')
    use(device()); await uploadBackup(k, { v: 1 })
    const lostThenOffline = async (v: number) => {
      markEdited(); loseAnswer = true
      await expect(autoBackup(k, () => ({ v }))).rejects.toThrow()
      offline = true
      for (let i = 1; i < 4; i++) { markEdited(); await expect(autoBackup(k, () => ({ v: v + i }))).rejects.toThrow() }
      offline = false
    }
    await lostThenOffline(2)
    await autoBackup(k, () => ({ v: 5 }))
    await lostThenOffline(6)
    expect(await openBackup(k, none)).toMatchObject({ state: 'same', unsent: true })
    await autoBackup(k, () => ({ v: 9 }))
    expect((await downloadBackup(k)).data).toEqual({ v: 9 })
  })
  it('data that turns out damaged during a save is not sent over a known copy', async () => {
    const k = await deriveKeys(fin(), '4321')
    use(device()); await uploadBackup(k, { v: 'real' }); markEdited()
    const reseed = () => { localStorage.removeItem('medasist.sync'); return { v: 'demo' } } // what load() does
    expect(await autoBackup(k, reseed).catch(isNewerCopy)).toBe(true)
    expect((await downloadBackup(k)).data).toEqual({ v: 'real' })
  })
  it('saves started together do not refuse each other, and a change made during a save is sent', async () => {
    const k = await deriveKeys(fin(), '4321')
    use(device())
    await Promise.all([1, 2, 3].map((v) => uploadBackup(k, { v })))
    let v = 4
    markEdited(); await autoBackup(k, () => { const now = v; v = 5; markEdited(); return { v: now } })
    await autoBackup(k, () => ({ v }))
    expect((await downloadBackup(k)).data).toEqual({ v: 5 })
  })
  it('taking a copy for one FIN makes the browser forget what other FINs had saved', async () => {
    const a = await deriveKeys(fin(), '4321'), b = await deriveKeys(fin(), '4321')
    use(device()); await uploadBackup(b, { of: 'b' })
    use(device()); await uploadBackup(a, { of: 'a' })
    await openBackup(b, () => true, true)
    expect(await autoBackup(a, () => ({ of: 'b' })).catch(isNewerCopy)).toBe(true)
  })
})

describe('web-version linking (ECDH)', () => {
  it('transfers keys end-to-end once; the code cannot be reused', async () => {
    const f = fin()
    const keys = await deriveKeys(f, '5555')
    const { code, priv } = await startLink()
    expect(code).toMatch(/^\d{8}$/)
    expect(await pollLink(code, priv)).toBeNull()
    seen.length = 0
    await approveLink(code, keys, 'family')
    expect(seen.join()).not.toContain(keys.raw)
    const got = await pollLink(code, priv)
    expect(got).toEqual({ fin: f, raw: keys.raw, role: 'family' })
    await expect(pollLink(code, priv)).rejects.toMatchObject({ status: 410 })
    await expect(approveLink(code, keys, 'family')).rejects.toMatchObject({ status: 404 })
  })
})
