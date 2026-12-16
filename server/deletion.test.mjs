// #80 Deletion-request form against the local file store. Synthetic addresses only; mails go to a temp folder.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeRequest, deletionReady, deletionRoutes, listRequests } from './deletion.mjs'
import { kvDel, kvGet, kvSet } from './kv.mjs'

const dir = mkdtempSync(path.join(tmpdir(), 'medasist-del-'))
const request = deletionRoutes['/api/deletion/request']
const dayKey = () => `delreq:day:${new Date().toISOString().slice(0, 10)}`
const KEY = 'test-only-synthetic-recovery-key-0123456789'
const refs = []
const ask = async (body, ctx) => { const r = await request(body, ctx); refs.push(r.ref); return r }
beforeEach(async () => {
  vi.unstubAllEnvs()
  vi.stubEnv('RECOVERY_KEY', KEY); vi.stubEnv('RECOVERY_OUTBOX', dir); vi.stubEnv('DELETION_NOTIFY_TO', 'operator@example.test'); vi.stubEnv('VERCEL', '')
  await kvDel(dayKey())
})
afterAll(async () => { for (const r of refs) await closeRequest(r); await kvDel(dayKey()); rmSync(dir, { recursive: true, force: true }); vi.unstubAllEnvs() })
const mine = async (ref) => (await listRequests()).find((r) => r.ref === ref)

describe('deletion request', () => {
  it('stores the address encrypted, tells the operator only the number, and is removed when closed', async () => {
    const { ref } = await ask({ kind: 'copy', email: ' Demo@Example.test ' })
    expect(ref).toMatch(/^ST-[A-Z2-9]{8}$/)
    expect(JSON.stringify([await kvGet(`delreq:r:${ref}`), await kvGet('delreq:index')])).not.toMatch(/demo@|copy/i)
    expect(await mine(ref)).toMatchObject({ kind: 'copy', email: 'demo@example.test' })
    const mail = JSON.parse(readFileSync(path.join(dir, `${ref}.json`), 'utf8'))
    expect(mail.to).toBe('operator@example.test')
    expect(mail.text).toContain(ref)
    expect(JSON.stringify(mail)).not.toMatch(/demo@/i)
    expect(await closeRequest(ref)).toBe(true)
    expect(await kvGet(`delreq:r:${ref}`)).toBeNull()
    expect(await mine(ref)).toBeUndefined()
    expect(await closeRequest(ref)).toBe(false)
  })
  it('keeps every request when several arrive at once', async () => {
    const got = await Promise.all([1, 2, 3].map((i) => ask({ kind: 'pilot', email: `p${i}@example.test` })))
    const all = await listRequests()
    for (const { ref } of got) expect(all.some((r) => r.ref === ref)).toBe(true)
  })
  it('does not keep extra fields such as a FIN or a note', async () => {
    const { ref } = await ask({ kind: 'unsure', email: 'x@example.test', fin: 'SYN00001', note: 'text' })
    expect(Object.keys(await mine(ref)).sort()).toEqual(['at', 'email', 'kind', 'ref'])
  })
  it('refuses a bad address or type and writes nothing', async () => {
    const before = readdirSync(dir).length
    for (const b of [{ kind: 'copy', email: 'no' }, { kind: 'copy' }, { kind: 'other', email: 'a@example.test' }, { email: 'a@example.test' }, { kind: 'copy', email: 'a@example.test\nBcc: b@example.test' }]) {
      await expect(request(b)).rejects.toMatchObject({ code: 400 })
    }
    expect(readdirSync(dir).length).toBe(before)
  })
  it('limits requests per address of the sender and per day', async () => {
    const ip = `test-${Math.random()}`
    for (let i = 0; i < 5; i++) await ask({ kind: 'copy', email: 'a@example.test' }, { ip })
    await expect(request({ kind: 'copy', email: 'a@example.test' }, { ip })).rejects.toMatchObject({ code: 429 })
    await kvSet(dayKey(), { n: 50, until: Date.now() + 60_000 }, 60)
    await expect(request({ kind: 'copy', email: 'a@example.test' })).rejects.toMatchObject({ code: 429 })
  })
  it('entries older than 180 days leave the list at the next request', async () => {
    const cur = (await kvGet('delreq:index')) ?? []
    await kvSet('delreq:index', [{ ref: 'ST-OLDOLDOL', at: new Date(Date.now() - 181 * 86_400_000).toISOString() }, ...cur], 60)
    await ask({ kind: 'copy', email: 'a@example.test' })
    expect((await kvGet('delreq:index')).some((x) => x.ref === 'ST-OLDOLDOL')).toBe(false)
  })
  it('a failed notice does not lose the request', async () => {
    vi.stubEnv('RECOVERY_OUTBOX', ''); vi.stubEnv('RESEND_API_KEY', 'x'); vi.stubEnv('RECOVERY_FROM', 'x@example.test')
    vi.stubGlobal('fetch', async () => ({ ok: false }))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await kvDel(`rmail:delreq:${new Date().toISOString().slice(0, 10)}`)
      const { ref } = await ask({ kind: 'copy', email: 'a@example.test' })
      expect(await mine(ref)).toBeTruthy()
      expect(JSON.stringify(console.error.mock.calls)).not.toContain('a@example')
    } finally { vi.unstubAllGlobals() }
  })
  it('is off when the operator address, the key or the storage is missing', async () => {
    expect(deletionReady()).toBe(true)
    for (const [k, v] of [['DELETION_NOTIFY_TO', ''], ['RECOVERY_KEY', ''], ['VERCEL', '1']]) {
      vi.stubEnv(k, v)
      expect((await deletionRoutes['/api/deletion/status']()).enabled).toBe(false)
      await expect(request({ kind: 'copy', email: 'a@example.test' })).rejects.toMatchObject({ code: 503 })
      vi.unstubAllEnvs()
      vi.stubEnv('RECOVERY_KEY', KEY); vi.stubEnv('RECOVERY_OUTBOX', dir); vi.stubEnv('DELETION_NOTIFY_TO', 'operator@example.test')
    }
  })
  it('the operator script lists and closes a request', async () => {
    const { ref } = await ask({ kind: 'recovery', email: 'cli@example.test' })
    const cli = (...a) => execFileSync(process.execPath, ['scripts/deletion-requests.mjs', ...a], { encoding: 'utf8', env: { ...process.env, RECOVERY_KEY: KEY } })
    expect(cli('list')).toMatch(new RegExp(`${ref}.*recovery.*cli@example\\.test`))
    expect(cli('done', ref)).toContain('bağlandı')
    expect(cli('list')).not.toContain(ref)
    expect(() => execFileSync(process.execPath, ['scripts/deletion-requests.mjs', 'done', ref], { stdio: 'ignore' })).toThrow()
  })
})
