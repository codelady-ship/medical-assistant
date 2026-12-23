// #80 PIN recovery: the real browser crypto against the real prototype server. Mails go to a temp folder.
import http from 'node:http'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { backupExists, backupId, deleteBackup, deriveKeys, downloadBackup, post, replaceCopy, uploadBackup, type CloudKeys } from '../cloud'
import { confirmContact, recoveryContact as contact, removeContact, setNewPin, startContact, startRemove, startReset, verifyReset } from './recovery'
// @ts-expect-error — plain JS module without types
import { handle } from '../../server/index.mjs'
// @ts-expect-error — plain JS module without types
import { kvGet, kvIncr } from '../../server/kv.mjs'

const dir = mkdtempSync(path.join(tmpdir(), 'medasist-outbox-'))
const KEY = 'test-only-synthetic-recovery-key-0123456789'
let server: http.Server
beforeAll(async () => {
  const m = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) })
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

const recoveryContact = async (k: CloudKeys) => (await contact(k)).email
async function turnOff(f: string, k: CloudKeys) { await startRemove(k); await removeContact(k, { code: await codeOf(f) }) }
const fin = () => 'SYN' + Math.random().toString(36).slice(2, 9).toUpperCase()
// a new address per enrolment: the per-recipient limit is tested separately
let MAIL = ''
const newMail = () => { MAIL = `d${Math.random().toString(36).slice(2, 10)}@example.test` }
newMail()
const mail = async (f: string) => JSON.parse(readFileSync(path.join(dir, `${await backupId(f)}.json`), 'utf8')) as { to: string; text: string }
const codeOf = async (f: string) => /\d{6}/.exec((await mail(f)).text)![0]
const wrong = (c: string) => String((Number(c) + 1) % 1e6).padStart(6, '0')
async function enrolled(data: unknown = { v: 1 }): Promise<{ f: string; k: CloudKeys }> {
  newMail()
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
    replaceCopy(f, r.savedAt!) // what the sign-in does: this device now knows the re-encrypted copy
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
  it('at most 3 codes an hour, with the same answer for every FIN', async () => {
    const { f } = await enrolled()
    for (let i = 0; i < 3; i++) await startReset(f)
    const third = await codeOf(f)
    await expect(startReset(f)).rejects.toMatchObject({ status: 429 })
    expect(await codeOf(f)).toBe(third)
    const unknown = fin() // the same limit for a FIN without recovery
    for (let i = 0; i < 3; i++) await startReset(unknown)
    await expect(startReset(unknown)).rejects.toMatchObject({ status: 429 })
  })
  it('cannot set or read the address, or change the PIN', async () => {
    const { f } = await enrolled()
    const bad = await deriveKeys(f, '9999')
    await expect(recoveryContact(bad)).rejects.toMatchObject({ status: 403 })
    await expect(startContact(bad, MAIL)).rejects.toMatchObject({ status: 403 })
    await expect(confirmContact(bad, '123456')).rejects.toMatchObject({ status: 403 })
    await expect(removeContact(bad, { later: true })).rejects.toMatchObject({ status: 403 })
    await expect(post('/api/recovery/rekey', { id: await backupId(f), auth: bad.auth, raw: bad.raw, iv: 'x', blob: 'x' })).rejects.toMatchObject({ status: 403 })
  })
})

describe('changes that overlap with saves', () => {
  it('a save during turning on or off neither loses nor restores recovery', async () => {
    const { f, k } = await enrolled()
    await startRemove(k)
    const off = await codeOf(f)
    await Promise.all([removeContact(k, { code: off }), uploadBackup(k, { v: 2 }), uploadBackup(k, { v: 3 })])
    expect(await recoveryContact(k)).toBeNull()
    newMail()
    await startContact(k, MAIL)
    const code = await codeOf(f)
    await Promise.all([confirmContact(k, code), uploadBackup(k, { v: 4 })])
    expect(await recoveryContact(k)).toContain('@example.test')
    expect((await downloadBackup(k)).data).toEqual({ v: 4 })
  })
  it('an old device saving during the PIN change cannot bring the old PIN back', async () => {
    const { f, k } = await enrolled()
    await startReset(f)
    const found = await verifyReset(f, await codeOf(f))
    const [r] = await Promise.all([setNewPin(found, '2222'), ...[1, 2, 3].map((v) => uploadBackup(k, { v }).catch(() => {}))])
    await downloadBackup(r.keys)
    await expect(uploadBackup(k, { v: 9 })).rejects.toMatchObject({ status: 403 })
  })
  it('the owner is told by e-mail and the time is recorded', async () => {
    const { f } = await enrolled()
    await startReset(f)
    await setNewPin(await verifyReset(f, await codeOf(f)), '2222')
    expect((await mail(f)).text).toMatch(/PIN was changed/)
    expect((await kvGet(`recovery:${await backupId(f)}`)).log).toEqual([{ resetAt: expect.any(String) }])
  })
})

it('five wrong PINs sent by someone else do not stop a reset that has the code', async () => {
  const { f } = await enrolled()
  await startReset(f)
  const found = await verifyReset(f, await codeOf(f))
  const bad = await deriveKeys(f, '9999')
  for (let i = 0; i < 5; i++) await downloadBackup(bad).catch(() => {})
  await expect(downloadBackup(found.keys)).rejects.toMatchObject({ status: 429 })
  expect((await setNewPin(found, '2222')).data).toEqual({ v: 1 })
})

it('the saved copy is given out during a reset only with the ticket', async () => {
  const { f, k } = await enrolled()
  await startReset(f)
  await verifyReset(f, await codeOf(f))
  for (const token of [undefined, 'a'.repeat(48), k.auth]) await expect(post('/api/recovery/copy', { id: await backupId(f), token })).rejects.toMatchObject({ status: 403 })
})

it('deletes and resumes with the old PIN during a PIN change never leave the old PIN in charge', async () => {
  for (let i = 0; i < 4; i++) {
    const { f, k } = await enrolled()
    if (i % 2) await deleteBackup(k)
    await startReset(f)
    const found = await verifyReset(f, await codeOf(f))
    const [r] = await Promise.allSettled([setNewPin(found, '2222'), deleteBackup(k), deleteBackup(k), uploadBackup(k, { v: 2 }, true), uploadBackup(k, { v: 3 })])
    const right = await deriveKeys(f, '2222')
    // either the change went through and only the new PIN works, or it was refused and the old one still does
    if (r.status === 'fulfilled') {
      expect(await recoveryContact(right)).toContain('@example.test')
      await expect(recoveryContact(k)).rejects.toMatchObject({ status: 403 })
    } else expect(await recoveryContact(k)).toContain('@example.test')
  }
})

it('a turn-off sent while recovery is being turned on cannot remove the new record', async () => {
  for (let i = 0; i < 3; i++) {
    newMail()
    const f = fin(), k = await deriveKeys(f, '1111')
    await uploadBackup(k, {})
    await startContact(k, MAIL)
    const code = await codeOf(f)
    const off = () => removeContact(k, { code: '' }).catch(() => {})
    await Promise.all([off(), off(), confirmContact(k, code), off(), off()])
    expect(await recoveryContact(k)).toContain('@example.test')
  }
})

it('one address cannot be flooded through many accounts', async () => {
  newMail()
  const r = []
  for (let i = 0; i < 4; i++) {
    const k = await deriveKeys(fin(), '1111')
    await uploadBackup(k, {})
    r.push(await startContact(k, MAIL.replace('@', `+${i}@`)).then(() => 200, (e) => e.status))
  }
  expect(r).toEqual([200, 200, 200, 429])
})

describe('someone who has the old PIN or a linked computer (security scan of #87)', () => {
  it('cannot change the PIN without the e-mailed code', async () => {
    const { f, k } = await enrolled()
    const mine = await deriveKeys(f, '6666')
    for (const token of [undefined, '', 'a'.repeat(48), { a: 1 }]) await expect(post('/api/recovery/rekey', { id: await backupId(f), auth: k.auth, raw: mine.raw, iv: 'x', blob: 'x', token })).rejects.toMatchObject({ status: 403 })
    expect((await downloadBackup(k)).data).toEqual({ v: 1 })
  })
  it('cannot swap the address; turning off needs the code from the old address', async () => {
    const { f, k } = await enrolled()
    const old = MAIL
    await expect(startContact(k, 'attacker@example.test')).rejects.toMatchObject({ status: 409 })
    await expect(removeContact(k, { code: '000000' })).rejects.toMatchObject({ status: 403 })
    await startRemove(k)
    expect((await mail(f)).to).toBe(old)
    expect(await recoveryContact(k)).toContain('@example.test')
  })
  it('delayed turning off tells the owner, waits 7 days, and a reset cancels it', async () => {
    const { f, k } = await enrolled()
    const { removeAt } = await removeContact(k, { later: true })
    expect(Date.parse(removeAt!) - Date.now()).toBeGreaterThan(6.9 * 86_400_000)
    expect((await mail(f)).text).toMatch(/turned off in 7 days/)
    await expect(startContact(k, 'attacker@example.test')).rejects.toMatchObject({ status: 409 })
    await startReset(f)
    const r = await setNewPin(await verifyReset(f, await codeOf(f)), '2222')
    expect(await contact(r.keys)).toMatchObject({ removeAt: null })
  })
  it('a reset ticket works once', async () => {
    const { f } = await enrolled()
    await startReset(f)
    const found = await verifyReset(f, await codeOf(f))
    const r = await setNewPin(found, '2222')
    await expect(setNewPin({ ...found, keys: r.keys }, '3333')).rejects.toMatchObject({ status: 403 })
  })
  it('parallel requests with the right PIN do not lock the owner out', async () => {
    const f = fin(), k = await deriveKeys(f, '1111')
    await uploadBackup(k, {})
    await Promise.allSettled(Array.from({ length: 12 }, () => downloadBackup(k)))
    expect((await downloadBackup(k)).data).toEqual({})
  })
  it('parallel PIN guesses are counted before they are checked', async () => {
    const f = fin(), right = await deriveKeys(f, '1111'), bad = await deriveKeys(f, '9999')
    await uploadBackup(right, {})
    const r = await Promise.allSettled([...Array.from({ length: 20 }, () => downloadBackup(bad)), downloadBackup(right)])
    expect(r.filter((x) => x.status === 'rejected' && (x.reason as { status: number }).status === 403).length).toBeLessThanOrEqual(5)
    await expect(downloadBackup(right)).rejects.toMatchObject({ status: 429 })
  })
})

it('asking again re-sends the same valid code instead of cancelling it', async () => {
  const { f } = await enrolled()
  await startReset(f)
  const code = await codeOf(f)
  await startReset(f)
  expect(await codeOf(f)).toBe(code)
  expect((await verifyReset(f, code)).off).toBe(false)
})

describe('turning recovery on and off', () => {
  it('stores the address and key encrypted only; off removes both and the reset stops', async () => {
    const { f, k } = await enrolled()
    const rec = JSON.stringify(await kvGet(`recovery:${await backupId(f)}`))
    expect(rec).not.toContain(MAIL)
    expect(rec).not.toContain(k.raw)
    await startReset(f)
    const code = await codeOf(f)
    await turnOff(f, k)
    expect(await recoveryContact(k)).toBeNull()
    expect(await kvGet(`recovery:${await backupId(f)}`)).toBeNull()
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
      await expect(startContact(k, MAIL)).rejects.toMatchObject({ status: 503 })
    }
    vi.stubEnv('RECOVERY_KEY', 'short'); await expectOff(); on()
    vi.stubEnv('VERCEL', '1')
    expect(await post('/api/recovery/status', {})).toEqual({ enabled: false })
    on(); vi.stubEnv('RECOVERY_KEY', '')
    expect(await recoveryContact(k)).toBe('•••') // still visible and removable without the provider
    await removeContact(k, { code: '' })
    expect(await recoveryContact(k)).toBeNull()
  })
})

it('kvIncr counts every parallel call once', async () => {
  const key = 'test-incr:' + fin()
  const n = await Promise.all(Array.from({ length: 10 }, () => kvIncr(key, 60)))
  expect([...n].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
})
