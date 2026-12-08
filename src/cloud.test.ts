// End-to-end crypto: browser module (src/cloud.ts) against the real prototype server (server/index.mjs)
// over HTTP. Proves the server only ever sees ciphertext and enforces PIN lockout / one-time link codes.
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { approveLink, backupExists, backupId, deriveKeys, downloadBackup, keysFromRaw, pollLink, startLink, uploadBackup } from './cloud'
// @ts-expect-error — plain JS module without types
import { handle } from '../server/index.mjs'

let server: http.Server
const seen: string[] = []

beforeAll(async () => {
  server = http.createServer(handle)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const realFetch = globalThis.fetch
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    seen.push(String(init?.body ?? ''))
    return realFetch(base + url, init)
  })
})
afterAll(() => new Promise<void>((r) => server.close(() => r())))

// Synthetic, randomised identifiers so parallel/re-runs never collide (not real FINs: 8 chars).
const fin = () => 'SYN' + Math.floor(Math.random() * 1e5).toString().padStart(5, '0')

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
