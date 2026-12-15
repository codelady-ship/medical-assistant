// #80 PIN recovery: the real browser crypto against the real prototype server. Mails go to a temp folder.
import http from 'node:http'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { backupExists, backupId, deleteBackup, deriveKeys, downloadBackup, post, uploadBackup, type CloudKeys } from '../cloud'
import { confirmContact, recoveryContact, removeContact, setNewPin, startContact, startReset, verifyReset } from './recovery'
// @ts-expect-error — plain JS module without types
import { handle } from '../../server/index.mjs'
// @ts-expect-error — plain JS module without types
import { kvGet, kvIncr } from '../../server/kv.mjs'

const dir = mkdtempSync(path.join(tmpdir(), 'medasist-outbox-'))
const KEY = 'test-only-synthetic-recovery-key-0123456789'
let server: http.Server
beforeAll(async () => {
  server = http.createServer(handle)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const real = globalThis.fetch
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => real(url.startsWith('/') ? base + url : url, init))
  on()
})
vi.setConfig({ testTimeout: 30_000 }) // several PBKDF2 derivations per test
const on = () => { vi.stubEnv('RECOVERY_KEY', KEY); vi.stubEnv('RECOVERY_OUTBOX', dir); vi.stubEnv('VERCEL', ''); vi.stubEnv('RESEND_API_KEY', '') }
afterEach(on)
afterAll(async () => { rmSync(dir, { recursive: true, force: true }); vi.unstubAllEnvs(); await new Promise<void>((r) => server.close(() => r())) })

const fin = () => 'SYN' + Math.random().toString(36).slice(2, 9).toUpperCase()
const MAIL = 'demo@example.test'
const mail = async (f: string) => JSON.parse(readFileSync(path.join(dir, `${await backupId(f)}.json`), 'utf8')) as { to: string; text: string }
const codeOf = async (f: string) => /\d{6}/.exec((await mail(f)).text)![0]
const wrong = (c: string) => String((Number(c) + 1) % 1e6).padStart(6, '0')
async function enrolled(data: unknown = { v: 1 }): Promise<{ f: string; k: CloudKeys }> {
  const f = fin(), k = await deriveKeys(f, '1111')
  await uploadBackup(k, data)
  await startContact(k, ` ${MAIL.toUpperCase()} `)
  await confirmContact(k, await codeOf(f))
  return { f, k }
}

describe('reset', () => {
  it('brings the data back under a new PIN; the old PIN stops; recovery keeps working', async () => {
    const { f, k } = await enrolled({ note: 'synthetic' })
    await startReset(f)
    const m = await mail(f)
    expect(m.to).toBe(MAIL)
    expect(m.text).not.toContain(f)
    const r = await setNewPin(await verifyReset(f, await codeOf(f)), '2222')
    expect(r.data).toEqual({ note: 'synthetic' })
    const fresh = await deriveKeys(f, '2222')
    expect((await downloadBackup(fresh)).data).toEqual({ note: 'synthetic' })
    await expect(uploadBackup(k, { v: 'old device' })).rejects.toMatchObject({ status: 403 })
    await uploadBackup(fresh, { v: 3 }) // an ordinary save keeps recovery on
    await startReset(f)
    expect((await setNewPin(await verifyReset(f, await codeOf(f)), '3333')).data).toEqual({ v: 3 })
  })
  it('works after the copy was deleted: the new PIN can turn saving back on', async () => {
    const { f, k } = await enrolled()
    await deleteBackup(k)
    await startReset(f)
    const found = await verifyReset(f, await codeOf(f))
    expect(found.off).toBe(true)
    const r = await setNewPin(found, '2222')
    expect(r.data).toBeUndefined()
    await expect(uploadBackup(r.keys, { v: 2 })).rejects.toMatchObject({ status: 410 }) // still off until asked
    await uploadBackup(r.keys, { v: 2 }, true)
    expect((await backupExists(f)).exists).toBe(true)
    expect(await recoveryContact(r.keys)).toBe('d•••@example.test')
  })
  it('a lock from wrong PINs does not block the owner who has the code', async () => {
    const { f } = await enrolled()
    const bad = await deriveKeys(f, '9999')
    for (let i = 0; i < 5; i++) await downloadBackup(bad).catch(() => {})
    await startReset(f)
    expect((await setNewPin(await verifyReset(f, await codeOf(f)), '2222')).data).toEqual({ v: 1 })
  })
})

describe('someone who only knows the FIN', () => {
  it('gets the same answer whether recovery is on, off or the FIN is unknown, and no address', async () => {
    const { f } = await enrolled()
    const plain = fin()
    await uploadBackup(await deriveKeys(plain, '1111'), {})
    for (const x of [f, plain, fin()]) expect(await startReset(x)).toEqual({ sent: true })
    for (const x of [f, plain, fin()]) await expect(verifyReset(x, 'abc')).rejects.toMatchObject({ status: 403 })
  })
  it('five wrong codes burn the code, also when sent in parallel', async () => {
    const { f } = await enrolled()
    await startReset(f)
    const code = await codeOf(f)
    const r = await Promise.allSettled(Array.from({ length: 8 }, () => verifyReset(f, wrong(code))))
    expect(r.every((x) => x.status === 'rejected')).toBe(true)
    await expect(verifyReset(f, code)).rejects.toMatchObject({ status: 403 })
  })
  it('a correct code works once, also in parallel', async () => {
    const { f } = await enrolled()
    await startReset(f)
    const code = await codeOf(f)
    const r = await Promise.allSettled([1, 2, 3].map(() => verifyReset(f, code)))
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1)
  })
  it('at most 3 codes an hour are sent; the answer does not change', async () => {
    const { f } = await enrolled()
    for (let i = 0; i < 3; i++) await startReset(f)
    const third = await codeOf(f)
    expect(await startReset(f)).toEqual({ sent: true })
    expect(await codeOf(f)).toBe(third)
  })
  it('cannot set or read the address, or change the PIN', async () => {
    const { f } = await enrolled()
    const bad = await deriveKeys(f, '9999')
    await expect(recoveryContact(bad)).rejects.toMatchObject({ status: 403 })
    await expect(startContact(bad, MAIL)).rejects.toMatchObject({ status: 403 })
    await expect(confirmContact(bad, '123456')).rejects.toMatchObject({ status: 403 })
    await expect(removeContact(bad)).rejects.toMatchObject({ status: 403 })
    await expect(post('/api/recovery/rekey', { id: await backupId(f), auth: bad.auth, raw: bad.raw, iv: 'x', blob: 'x' })).rejects.toMatchObject({ status: 403 })
  })
})

describe('turning recovery on and off', () => {
  it('stores the address and key encrypted only; off removes both and the reset stops', async () => {
    const { f, k } = await enrolled()
    const rec = JSON.stringify(await kvGet(`backup:${await backupId(f)}`))
    expect(rec).not.toContain(MAIL)
    expect(rec).not.toContain(k.raw)
    await startReset(f)
    const code = await codeOf(f)
    await removeContact(k)
    expect(await recoveryContact(k)).toBeNull()
    expect(await kvGet(`backup:${await backupId(f)}`)).not.toHaveProperty('recovery')
    await expect(verifyReset(f, code)).rejects.toMatchObject({ status: 403 })
  })
  it('needs the right code and a valid address; a reset code is not accepted here', async () => {
    const f = fin(), k = await deriveKeys(f, '1111')
    await expect(startContact(k, MAIL)).rejects.toMatchObject({ status: 404 })
    await uploadBackup(k, {})
    for (const bad of ['', 'a@b', 'a b@example.test', 'a@example.test,b@example.test', 'a@example.test\nBcc: b@example.test']) await expect(startContact(k, bad), bad).rejects.toMatchObject({ status: 400 })
    await startContact(k, MAIL)
    const code = await codeOf(f)
    await expect(confirmContact(k, wrong(code))).rejects.toMatchObject({ status: 403 })
    await expect(verifyReset(f, code)).rejects.toMatchObject({ status: 403 })
    expect(await confirmContact(k, code)).toBe('d•••@example.test')
  })
  it('is completely off without the key or the e-mail provider, and the local outbox never works on Vercel', async () => {
    const { f, k } = await enrolled()
    const expectOff = async () => {
      expect(await post('/api/recovery/status', {})).toEqual({ enabled: false })
      await expect(startReset(f)).rejects.toMatchObject({ status: 503 })
      await expect(verifyReset(f, '123456')).rejects.toMatchObject({ status: 503 })
      await expect(recoveryContact(k)).rejects.toMatchObject({ status: 503 })
    }
    vi.stubEnv('RECOVERY_KEY', 'short'); await expectOff(); on()
    vi.stubEnv('VERCEL', '1'); await expectOff()
  })
})

it('kvIncr counts every parallel call once', async () => {
  const key = 'test-incr:' + fin()
  const n = await Promise.all(Array.from({ length: 10 }, () => kvIncr(key, 60)))
  expect([...n].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
})
