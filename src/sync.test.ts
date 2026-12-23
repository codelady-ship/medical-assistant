// @vitest-environment jsdom
// The app itself (sign-in, linked computer, tabs) on top of the real backup routes. Synthetic FINs only.
import { act, createElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App'
import { CoreLogin } from './core/CoreLogin'
import { deriveKeys, encryptBackup, backupId, type CloudKeys } from './cloud'
import { loadPins, rememberPin } from './pin'
import Advisor from './Advisor'
import { RxCheck } from './Rx'
import { DAMAGED, KEY, load, save, type DB } from './store'
// @ts-expect-error — plain JS module without types
import { cloudRoutes } from '../server/cloud.mjs'

vi.setConfig({ testTimeout: 60_000 })
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let root: Root | null = null
let calls: string[] = []
let fail: Record<string, number> = {}
let core: (path: string) => [number, unknown] = () => [404, {}]
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); calls = []; fail = {}
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('scrollTo', () => {})
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  Element.prototype.scrollIntoView = () => {}
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.startsWith('https://core.test')) { calls.push(url); return answer(...core(url.slice(17))) }
    calls.push(url)
    if (fail[url] === -1) throw new TypeError('Failed to fetch')
    if (fail[url] === -2) return new Response('<html>', { status: 500 })
    if (fail[url]) return answer(fail[url], { error: 'x' })
    if (!cloudRoutes[url]) return answer(503, { error: 'x' })
    try { return answer(200, await cloudRoutes[url](JSON.parse(String(init?.body)))) } catch (e) { return answer((e as { code: number }).code, { error: (e as Error).message }) }
  })
})
afterEach(async () => { await act(async () => root?.unmount()); root = null; document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.unstubAllEnvs() })

const show = async (el: ReactNode = createElement(App)) => {
  const box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
  await act(async () => root!.render(el))
}
const pause = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
const until = async (ok: () => unknown) => { for (const end = Date.now() + 15_000; Date.now() < end;) { if (ok()) return; await pause(50) } throw new Error('not reached: ' + ok + '\n' + document.body.textContent?.slice(0, 1500)) }
const text = () => document.body.textContent ?? ''
const button = (name: string) => [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').includes(name) || b.textContent?.includes(name))
const press = async (name: string) => { await until(() => button(name)); await act(async () => button(name)!.click()) }
const type = async (el: HTMLInputElement, v: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true }))
})
const enterPin = async (pin: string) => { for (const d of pin) await act(async () => [...document.querySelectorAll<HTMLButtonElement>('.keypad button')].find((b) => b.textContent === d)!.click()) }
const fin = () => 'SY' + Math.random().toString(36).slice(2, 7).toUpperCase().padEnd(5, '0')
const named = (name: string): DB => { const d = structuredClone(DEMO); d.members[0].name = name; return d }
let DEMO: DB
beforeEach(() => { DEMO = load(); localStorage.clear() })
/** Another device writes to the server */
const other = async (k: CloudKeys, d: DB) => cloudRoutes['/api/backup/put']({ id: await backupId(k.fin), auth: k.auth, ...(await encryptBackup(k, d)) })
const count = (url: string) => calls.filter((c) => c === url).length
const PUT = '/api/backup/put', GET = '/api/backup/get'

it('a reopened linked computer takes the newer copy, sends nothing, and later changes are saved', async () => {
  const k = await deriveKeys(fin(), '2580')
  localStorage.setItem('medasist.linked', JSON.stringify({ fin: k.fin, raw: k.raw, role: 'family' }))
  localStorage.setItem(KEY, JSON.stringify(named('Köhnə Demo')))
  const { savedAt } = await other(k, named('Yeni Demo'))
  localStorage.setItem('medasist.sync', JSON.stringify({ [k.fin]: { at: '2026-01-01T00:00:00.000Z', edit: '' } })) // in sync with an older copy
  await show()
  await until(() => load().members[0].name === 'Yeni Demo')
  await pause(2500)
  expect(count(PUT)).toBe(0)
  expect((await cloudRoutes['/api/backup/exists']({ id: await backupId(k.fin) })).savedAt).toBe(savedAt)
})

it('a linked computer with its own unsent changes keeps them, stops saving, and loads the server copy only when asked', async () => {
  const k = await deriveKeys(fin(), '2580')
  localStorage.setItem('medasist.linked', JSON.stringify({ fin: k.fin, raw: k.raw, role: 'family' }))
  localStorage.setItem(KEY, JSON.stringify(named('Mənim Demo')))
  await other(k, named('Yeni Demo'))
  await show()
  await until(() => text().includes('Serverdə başqa məlumat var'))
  await pause(2300)
  expect(count(PUT)).toBe(0)
  expect(load().members[0].name).toBe('Mənim Demo')
  await press('Serverdəki məlumatı yüklə')
  await until(() => load().members[0].name === 'Yeni Demo')
  expect(text()).not.toContain('Serverdə başqa məlumat var')
})

it('another tab: its data appears here, is not written back, and typed text and the sign-in stay', async () => {
  const k = await deriveKeys(fin(), '2580')
  localStorage.setItem('medasist.linked', JSON.stringify({ fin: '7XYZ789', raw: k.raw, role: 'family' }))
  fail = { [GET]: 503, [PUT]: 503 }
  await show()
  await press('Ailə üzvü əlavə et')
  await type(document.querySelector<HTMLInputElement>('#n')!, 'Yarımçıq')
  const set = vi.spyOn(Storage.prototype, 'setItem')
  const next = JSON.stringify({ ...load(), members: named('Başqa Tab').members })
  await act(async () => { window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: next })) })
  expect(set.mock.calls.filter(([key]) => key === KEY)).toEqual([])
  expect(document.querySelector<HTMLInputElement>('#n')!.value).toBe('Yarımçıq')
  await act(async () => { window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: null })) }) // storage cleared: ignored
  await press('Geri')
  expect(text()).toContain('Başqa Tab')
  expect(button('Çıxış')).toBeTruthy()
})

it('linking: an error while fetching the data does not sign in with the data of this browser; retry works', async () => {
  const k = await deriveKeys(fin(), '2580')
  await other(k, named('Telefon Demo'))
  fail = { [GET]: 503 }
  await show()
  await press('Web versiya')
  await until(() => document.querySelector('.linkcode'))
  const { approveLink } = await import('./cloud')
  await approveLink(document.querySelector('.linkcode')!.textContent!.replace(/\D/g, ''), k, 'family')
  await until(() => text().includes('kompüter hələ qoşulmayıb'))
  expect(localStorage.getItem('medasist.linked')).toBeNull()
  expect(button('Çıxış')).toBeFalsy()
  fail = {}
  await press('Yenidən cəhd et')
  await until(() => button('Çıxış'))
  expect(load().members[0].name).toBe('Telefon Demo')
  await pause(2300)
  expect(count(PUT)).toBe(0)
})

it('a different PIN on the server: it can be entered, and local data is replaced only after the person chooses', async () => {
  const f = fin(), k = await deriveKeys(f, '1379')
  await other(k, named('Server Demo'))
  localStorage.setItem(KEY, JSON.stringify(named('Cihaz Demo')))
  await rememberPin(f, '2580')
  const before = JSON.stringify(loadPins()[f])
  await show()
  const open = async () => { await press('Serverdəki PIN ilə geri gətir') }
  await type(document.querySelector<HTMLInputElement>('#fin')!, f)
  await press('Davam et')
  await open()
  await enterPin('0000')
  await until(() => text().includes('PIN səhvdir (qalan cəhd: 4)')) // the server counts wrong PINs as before
  await enterPin('1379')
  await until(() => text().includes('Hansı məlumat qalsın?'))
  await press('Heç nəyi dəyişmə')
  expect(load().members[0].name).toBe('Cihaz Demo')
  expect(JSON.stringify(loadPins()[f])).toBe(before)
  await open(); await enterPin('1379')
  await press('Serverdəki məlumat (')
  await until(() => button('Çıxış'))
  expect(load().members[0].name).toBe('Server Demo')
  expect(JSON.stringify(loadPins()[f])).not.toBe(before)
})

it('without storage on the server sign-in works, nothing is asked and no message appears', async () => {
  const f = fin()
  await rememberPin(f, '2580')
  fail = { '/api/backup/exists': 503, [GET]: 503, [PUT]: 503 }
  await show()
  await type(document.querySelector<HTMLInputElement>('#fin')!, f)
  await press('Davam et')
  expect(button('Serverdəki PIN')).toBeFalsy()
  await enterPin('2580')
  await until(() => button('Çıxış') && text().includes('☁️ ✕'))
  await pause(2300)
  expect(document.querySelector('.alertbox.warn')).toBeNull()
})

it('server sign-in: a reload keeps the session, a refused token is cleared, a network error keeps it', async () => {
  vi.stubEnv('VITE_CORE_API_URL', 'https://core.test')
  const token = () => sessionStorage.setItem('core.session', JSON.stringify({ token: 't', expiresAt: Date.now() + 600_000 }))
  const again = async () => { await act(async () => root!.unmount()); await show(createElement(CoreLogin)) }
  await show(createElement(CoreLogin))
  expect(calls).toEqual([]) // no session: nothing is asked
  token(); core = () => [200, { id: 'u', roles: ['doctor'], displayName: 'Demo Həkim', phoneMasked: null }]
  await again(); await until(() => text().includes('Demo Həkim kimi daxil olmusunuz'))
  core = () => [500, {}]
  await again(); await until(() => document.querySelector('[role=alert]'))
  expect(sessionStorage.getItem('core.session')).not.toBeNull()
  core = () => [401, {}]
  await again(); await until(() => sessionStorage.getItem('core.session') === null)
  expect(document.querySelector('[role=alert]')).toBeNull()
  expect(document.querySelector('#core-phone')).not.toBeNull()
})

const signIn = async (f: string, pin: string) => { await type(document.querySelector<HTMLInputElement>('#fin')!, f); await press('Davam et'); await enterPin(pin) }
const serverName = async (k: CloudKeys) => { const c = await cloudRoutes['/api/backup/get']({ id: await backupId(k.fin), auth: k.auth }); const { decryptBackup } = await import('./cloud'); return (await decryptBackup<DB>(k, c)).members[0].name }

it('a new browser that creates the same PIN instead of restoring does not overwrite the server copy', async () => {
  const k = await deriveKeys(fin(), '2580')
  await other(k, named('Server Demo'))
  await show()
  await signIn(k.fin, '2580'); await enterPin('2580')
  await until(() => text().includes('Serverdə başqa məlumat var'))
  await pause(2300)
  expect(count(PUT)).toBe(0)
  expect(await serverName(k)).toBe('Server Demo')
})

it('damaged data is kept aside, the person is told, and the demo data is not sent over the server copy', async () => {
  const k = await deriveKeys(fin(), '2580')
  const { savedAt } = await other(k, named('Server Demo'))
  await rememberPin(k.fin, '2580')
  for (const raw of ['{"members":[{"na', 'null', '{"members":{}}']) {
    localStorage.setItem('medasist.sync', JSON.stringify({ [k.fin]: { at: savedAt, edit: '' } }))
    localStorage.setItem(KEY, raw)
    load()
    expect(Object.keys(localStorage).filter((x) => x.startsWith(DAMAGED)).map((x) => localStorage.getItem(x))).toContain(raw)
    await new Promise((r) => setTimeout(r, 5))
  }
  await show()
  expect(text()).toContain('zədələnib')
  await signIn(k.fin, '2580')
  await until(() => text().includes('Serverdə başqa məlumat var'))
  await pause(2300)
  expect(count(PUT)).toBe(0)
  await press('Aydındır')
  expect(text()).not.toContain('zədələnib')
})

it('storage is full: the page stays, says the change was not saved, and the message goes away after a save that worked', async () => {
  const k = await deriveKeys('7XYZ789', '2580')
  save(named('Demo'))
  localStorage.setItem('medasist.linked', JSON.stringify({ fin: k.fin, raw: k.raw, role: 'family' }))
  fail = { [GET]: 503, [PUT]: 503 }
  await show()
  const real = Storage.prototype.setItem
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, v) { if (key === KEY) throw new DOMException('full', 'QuotaExceededError'); real.call(this, key, v) })
  const box = () => document.querySelector<HTMLInputElement>('main input[type=checkbox]')!
  await until(box)
  await act(async () => box().click())
  await until(() => text().includes('SAXLANMADI'))
  expect(button('Çıxış')).toBeTruthy()
  full.mockRestore()
  await act(async () => box().click())
  expect(text()).not.toContain('SAXLANMADI')
})

it('unreadable sign-in values count as absent', async () => {
  for (const bad of ['{"fin"', 'null', '{"fin":"7XYZ789"}', '{"fin":"7XYZ789","raw":"%%","role":"family"}']) {
    localStorage.setItem('medasist.linked', bad); localStorage.setItem('medasist.pins', 'null'); localStorage.setItem('medasist.sync', 'null')
    await show()
    await until(() => document.querySelector('#fin') && localStorage.getItem('medasist.linked') === null)
    await act(async () => root!.unmount())
  }
  const f = fin()
  await show()
  await signIn(f, '2580'); await enterPin('2580')
  await until(() => button('Çıxış'))
  expect(loadPins()[f]).toBeTruthy()
})

it('a save that failed offline is sent when the connection is back; a refused one is not', async () => {
  const k = await deriveKeys(fin(), '2580')
  localStorage.setItem('medasist.linked', JSON.stringify({ fin: k.fin, raw: k.raw, role: 'family' }))
  fail = { [GET]: -1, [PUT]: -1 }
  await show()
  await until(() => count(PUT) === 1 && text().includes('☁️ ✕'))
  fail = {}
  await act(async () => { window.dispatchEvent(new Event('online')) })
  await until(() => text().includes('☁️ ✓'))
  for (const status of [403, 409, 410]) {
    await act(async () => root!.unmount())
    localStorage.removeItem('medasist.sync'); fail = { [GET]: 404, [PUT]: status }; calls = []
    await show()
    await until(() => count(PUT) === 1)
    await act(async () => { window.dispatchEvent(new Event('online')) })
    await pause(2300)
    expect(count(PUT), String(status)).toBe(1)
  }
})

it('AI adviser and prescription check: plain Azerbaijani messages when offline and on an HTML error page', async () => {
  const D = load()
  for (const [n, message] of [[-1, 'Serverlə əlaqə yoxdur'], [-2, 'Xidmət cavab vermədi']] as const) {
    fail = { '/api/ask': n, '/api/rx/check': n }
    await show(createElement(Advisor, { hasSub: true, onPlans() {}, onBack() {} }))
    await press('Körpə yaxşı')
    await until(() => document.querySelector('.error')?.textContent?.includes(message))
    await act(async () => root!.unmount())
    await show(createElement(RxCheck, { member: D.members[0], events: [], readings: [] }))
    await act(async () => { const a = document.querySelector('textarea')!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(a, 'Aspirin'); a.dispatchEvent(new Event('input', { bubbles: true })) })
    await act(async () => [...document.querySelectorAll<HTMLButtonElement>('button.primary')].at(-1)!.click())
    await until(() => document.querySelector('.error')?.textContent?.includes(message))
    await act(async () => root!.unmount())
  }
})

const NOTICE = 'Serverdə başqa məlumat var'

it('a server copy identical to the data here is not a conflict, also without a sync record', async () => {
  const k = await deriveKeys(fin(), '2580')
  localStorage.setItem('medasist.linked', JSON.stringify({ fin: k.fin, raw: k.raw, role: 'family' }))
  localStorage.setItem(KEY, JSON.stringify(named('Eyni Demo')))
  await other(k, named('Eyni Demo'))
  await show()
  await until(() => text().includes('☁️ ✓'))
  await pause(2300)
  expect(text()).not.toContain(NOTICE)
  expect(count(PUT)).toBe(0)
})

it('the person can keep the data of this device: asked once more, then it replaces exactly the copy that was shown', async () => {
  const k = await deriveKeys(fin(), '2580')
  localStorage.setItem('medasist.linked', JSON.stringify({ fin: k.fin, raw: k.raw, role: 'family' }))
  localStorage.setItem(KEY, JSON.stringify(named('Mənim Demo')))
  await other(k, named('Server Demo'))
  await show()
  await press('Bu cihazdakı məlumatı saxla')
  await press('Ləğv et')
  await pause(2300)
  expect(await serverName(k)).toBe('Server Demo')
  await press('Bu cihazdakı məlumatı saxla')
  await until(() => button('Bəli, bu cihazdakını saxla'))
  await other(k, named('Daha Yeni')) // saved by another device while the question was open
  await press('Bəli, bu cihazdakını saxla')
  await until(() => text().includes(NOTICE))
  await pause(100)
  expect(await serverName(k)).toBe('Daha Yeni')
  await press('Bu cihazdakı məlumatı saxla')
  await press('Bəli, bu cihazdakını saxla')
  await until(() => text().includes('☁️ ✓'))
  expect(await serverName(k)).toBe('Mənim Demo')
  expect(load().members[0].name).toBe('Mənim Demo')
})

it('damaged data that does not fit aside: the known server copy is forgotten all the same', () => {
  localStorage.setItem(KEY, '{"members":[{"na')
  localStorage.setItem('medasist.sync', '{"SYNTEST":{"at":"x","edit":""}}')
  const real = Storage.prototype.setItem
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, v) { if (key.startsWith(DAMAGED)) throw new DOMException('full', 'QuotaExceededError'); real.call(this, key, v) })
  load()
  full.mockRestore()
  expect(localStorage.getItem('medasist.sync')).toBeNull()
  expect(localStorage.getItem(KEY)).toBe('{"members":[{"na')
})

it('restoring another FIN asks first when this browser holds unsent data of someone else', async () => {
  const k = await deriveKeys(fin(), '1379')
  await other(k, named('Server Demo'))
  localStorage.setItem(KEY, JSON.stringify(named('Başqasının'))); localStorage.setItem('medasist.edit', 'x')
  await show()
  const restore = async () => {
    await type(document.querySelector<HTMLInputElement>('#fin')!, k.fin); await press('Davam et')
    await press('Məlumatları geri gətir'); await enterPin('1379')
  }
  await restore()
  await until(() => text().includes('serverə göndərilməmiş'))
  await press('Heç nəyi dəyişmə')
  expect(load().members[0].name).toBe('Başqasının')
  expect(loadPins()[k.fin]).toBeUndefined()
  await restore()
  await press('Serverdəki məlumat (')
  await until(() => button('Çıxış'))
  expect(load().members[0].name).toBe('Server Demo')
})

it('restoring does not ask when there is only demo data, or when the data is already in a server copy', async () => {
  const k = await deriveKeys(fin(), '1379')
  await other(k, named('Server Demo'))
  for (const sent of [false, true]) {
    localStorage.clear()
    if (sent) { localStorage.setItem(KEY, JSON.stringify(named('Göndərilib'))); localStorage.setItem('medasist.edit', 'x'); localStorage.setItem('medasist.sync', '{"SYNTEST":{"at":"2026-01-01T00:00:00.000Z","edit":"x"}}') }
    await show()
    await type(document.querySelector<HTMLInputElement>('#fin')!, k.fin); await press('Davam et')
    await press('Məlumatları geri gətir'); await enterPin('1379')
    await until(() => button('Çıxış'))
    expect(load().members[0].name).toBe('Server Demo')
    await act(async () => root!.unmount())
  }
})

it('linking a computer that holds unsent data asks first', async () => {
  const k = await deriveKeys(fin(), '2580')
  await other(k, named('Telefon Demo'))
  localStorage.setItem(KEY, JSON.stringify(named('Başqasının'))); localStorage.setItem('medasist.edit', 'x')
  await show()
  await press('Web versiya')
  await until(() => document.querySelector('.linkcode'))
  const { approveLink } = await import('./cloud')
  await approveLink(document.querySelector('.linkcode')!.textContent!.replace(/\D/g, ''), k, 'family')
  await until(() => text().includes('serverə göndərilməmiş'))
  expect(localStorage.getItem('medasist.linked')).toBeNull()
  expect(load().members[0].name).toBe('Başqasının')
  await press('Serverdəki məlumat (')
  await until(() => button('Çıxış'))
  expect(load().members[0].name).toBe('Telefon Demo')
  expect(localStorage.getItem('medasist.linked')).not.toBeNull()
})

it('damaged copies can be deleted, after one more question, and go away with the server copy', async () => {
  const kept = () => Object.keys(localStorage).filter((x) => x.startsWith(DAMAGED)).length
  localStorage.setItem(KEY, '{"members":[{"na')
  await show()
  expect(kept()).toBe(1)
  await press('Zədəli məlumatı bu cihazdan sil')
  await press('Ləğv et')
  expect(kept()).toBe(1)
  await press('Zədəli məlumatı bu cihazdan sil')
  await press('Bəli, sil')
  expect(kept()).toBe(0)
  await act(async () => root!.unmount())

  const k = await deriveKeys(fin(), '2580')
  localStorage.setItem('medasist.linked', JSON.stringify({ fin: k.fin, raw: k.raw, role: 'family' }))
  localStorage.setItem(DAMAGED + 'x', 'raw')
  await show()
  await until(() => text().includes('☁️ ✓'))
  await act(async () => document.querySelector<HTMLButtonElement>('#dn-link-cloud')!.click())
  await press('Serverdəki nüsxəni sil')
  expect(text()).toContain('zədəli məlumat da silinəcək')
  await press('Bəli, nüsxəni sil')
  await until(() => kept() === 0)
})
