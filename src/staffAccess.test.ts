// @vitest-environment jsdom
import { act, createElement, useState, type ComponentProps, type FunctionComponent } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ThresholdEditor } from './alerts/ThresholdEditor'
import { draftLimits } from './alerts/limits'
import { AdminPlans } from './family/AdminPlans'
import { defaultPlans } from './family/family'
import { PharmacyDesk, RxQr, SupplyCard } from './pharmacy/PharmacyCards'
import { emptyPharmacy, issueQr } from './pharmacy/pharmacy'
import { ProDesk, ProDirectory, freeSlots } from './Pros'
import { PsychologistView, PsychSessions } from './Psychologist'
import { PsychPatientCard, PsychWorkspace } from './psychology/PsychCards'
import { emptyPsych, grant, type PsychData } from './psychology/psych'
import { DEMO_LIMITS } from './rules'
import type { Prescription } from './rx/prescriptions'
import { RxPanel } from './rx/RxPanel'
import { I18nProvider } from './i18n/I18n'
import { DEMO_PROS, load } from './store'
import type { Appointment, Pro, Session } from './types'

// Synthetic FINs only: patient 5ABC123, psychologist 1PSY002, pharmacist 1APT001.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLElement, root: Root
beforeEach(() => {
  localStorage.clear()
  Element.prototype.scrollTo = () => {}
  Element.prototype.scrollIntoView = () => {}
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals() })

const show = <P extends object>(c: FunctionComponent<P>, props: P) => act(async () => root.render(createElement(c, props)))
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent!.includes(text))
const press = (text: string) => act(async () => button(text)!.click())
/** One key at a time, as a person types. */
async function type(selector: string, text: string) {
  const el = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!
  const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!
  const put = (v: string) => act(async () => { set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) })
  await put('')
  for (const c of text) await put(el.value + c)
}

const PSY = '1PSY002', PATIENT = '5ABC123'
const suspended = DEMO_PROS.map((p) => (p.fin === PSY ? { ...p, suspended: true } : p))
const unverified = DEMO_PROS.map((p) => (p.fin === PSY ? { ...p, verified: false } : p))
const session = (over: Partial<Session> = {}): Session => ({ id: 's', ownerFin: PATIENT, startedAt: '2026-12-01T10:00:00Z', profile: '', shared: true, messages: [{ role: 'ai', text: 'Salam', at: '2026-12-01T10:00:00Z' }], ...over })

describe('psychologist: member data only with the patient\'s grant', () => {
  const db = load()
  const member = { ...db.members.find((m) => m.fin === PATIENT)!, meds: ['Demo-Sertralin'] }
  const open = async (over: Partial<ComponentProps<typeof PsychologistView>>, fin = PATIENT) => {
    await show(PsychologistView, { sessions: [], members: [member], pros: DEMO_PROS, grants: emptyPsych(), plans: [], onPlan: () => {},
      history: [{ id: 'h', memberId: member.id, date: '2026-12-01', text: 'Demo tarixçə', by: 'həkim' }] as never, psych: [], me: { fin: PSY, role: 'psixoloq' }, ...over })
    await type('#psf', fin)
    await press('Göstər')
    return host.textContent!
  }
  const g = grant(emptyPsych(), member.id, PSY, 'psychologist', 'psychology', 't')

  it('without a grant nothing opens, and the answer is the same as for an unknown FIN', async () => {
    const known = await open({})
    expect(known).not.toContain('Demo tarixçə')
    expect(known).not.toContain(member.name)
    expect(button('Planı yadda saxla')).toBeUndefined()
    expect(await open({}, '9ZZZ999')).toBe(known)
  })
  it('the psychology grant opens the history and the plan; medicines need their own grant', async () => {
    const text = await open({ grants: g })
    expect(text).toContain('Demo tarixçə')
    expect(text).not.toContain('Demo-Sertralin')
    expect(button('Planı yadda saxla')).toBeDefined()
    expect(await open({ grants: grant(g, member.id, PSY, 'psychologist', 'medicines', 't') })).toContain('Demo-Sertralin')
  })
  it('shared sessions stay visible without a grant, but give nothing else', async () => {
    const text = await open({ sessions: [session()] })
    expect(text).toContain('Paylaşılmış seanslar (1)')
    expect(text).not.toContain('Demo tarixçə')
    expect(button('Planı yadda saxla')).toBeUndefined()
  })
  it('a suspended or unverified psychologist sees nothing, even with a grant', async () => {
    for (const pros of [suspended, unverified]) {
      const text = await open({ grants: g, sessions: [session()], pros })
      expect(text).not.toContain('Demo tarixçə')
      expect(text).not.toContain('Paylaşılmış seanslar')
    }
  })
  it('the doctor lookup is unchanged', async () => {
    const text = await open({ me: { fin: '1DOC001', role: 'həkim' } })
    expect(text).toContain('Demo tarixçə')
    expect(text).toContain('Demo-Sertralin')
  })

  it('a suspended doctor sees nothing, not even shared sessions', async () => {
    const pros = DEMO_PROS.map((p) => (p.fin === '1DOC001' ? { ...p, suspended: true } : p))
    const over = { sessions: [session({ messages: [{ role: 'ai', text: 'Demo paylaşılan söhbət', at: '2026-12-01T10:00:00Z' }] })], me: { fin: '1DOC001', role: 'həkim' as const } }
    await open(over)
    await press('Tam transkript')
    expect(host.textContent).toContain('Demo paylaşılan söhbət')
    const text = await open({ ...over, pros })
    expect(text).not.toContain('Tam transkript')
    for (const secret of ['Demo paylaşılan söhbət', 'Demo tarixçə', 'Demo-Sertralin']) expect(text).not.toContain(secret)
  })

  it('a suspended doctor no longer sees the safety notes, even with an old permission', async () => {
    const data: PsychData = { ...grant(emptyPsych(), member.id, '1DOC001', 'doctor', 'safety', 't'), notes: [{ id: 'n', memberId: member.id, authorFin: PSY, tier: 'safety', body: 'Demo təhlükəsizlik qeydi', at: 't' }] as never }
    const see = (pros: Pro[]) => show(PsychPatientCard, { member, viewer: { fin: '1DOC001', role: 'doctor', isPatient: false }, pros, data, today: 't', onChange: () => {} })
    await see(DEMO_PROS)
    expect(host.textContent).toContain('Demo təhlükəsizlik qeydi')
    await see(DEMO_PROS.map((p) => (p.fin === '1DOC001' ? { ...p, suspended: true } : p)))
    expect(host.textContent).toBe('')
  })
  it('a suspended or unverified specialist gets no new grant and an empty workspace; the patient can still withdraw', async () => {
    let data: PsychData = g
    const onChange = vi.fn((d: PsychData) => { data = d })
    const card = (d: PsychData, pros: Pro[]) => show(PsychPatientCard, { member, viewer: { fin: PATIENT, role: 'family', isPatient: true }, pros, data: d, today: 't', onChange })
    for (const pros of [suspended, unverified]) {
      await card(emptyPsych(), pros)
      await type('#pp-fin', PSY)
      await press('Psixoloqa giriş ver')
      expect(onChange).not.toHaveBeenCalled()
      expect(host.querySelector('[role=alert]')!.textContent).toContain('tapılmadı')
      await show(PsychWorkspace, { fin: PSY, pros, members: [member], data: g, today: 't', onChange: () => {} })
      expect(host.textContent).not.toContain(member.name)
    }
    await show(PsychWorkspace, { fin: PSY, pros: DEMO_PROS, members: [member], data: g, today: 't', onChange: () => {} })
    expect(host.textContent).toContain(member.name)
    await card(g, suspended)
    await press('Ləğv et')
    expect(data.grants).toEqual([])
  })
})

it('a late AI answer adds its message but does not turn withdrawn sharing on again', async () => {
  let answer = () => {}
  vi.stubGlobal('fetch', () => new Promise((ok) => { answer = () => ok({ ok: true, json: async () => ({ reply: 'Sizi eşidirəm', crisis: null }) }) }))
  let now: Session[] = []
  await show(() => {
    const [sessions, set] = useState([session()])
    now = sessions
    return createElement(PsychSessions, { fin: PATIENT, sessions, name: 'P', onSave: (s) => set((c) => [...c, s]), onChange: (id, f) => set((c) => c.map((x) => (x.id === id ? f(x) : x))),
      onResearch: () => {}, onBack: () => {}, onFindPro: () => {}, onFamily: () => {}, onRename: () => {} })
  }, {})
  await act(async () => host.querySelector<HTMLElement>('.memberrow')!.click())
  await type('textarea', 'salam')
  await act(async () => host.querySelector<HTMLElement>('.wasend')!.click())
  await act(async () => [...host.querySelectorAll<HTMLElement>('input[type=checkbox]')].pop()!.click())
  expect(now[0].shared).toBe(false)
  await act(async () => { answer(); await new Promise((r) => setTimeout(r, 0)) })
  expect(now[0].shared).toBe(false)
  expect(now[0].messages.map((m) => m.text)).toEqual(['Salam', 'salam', 'Sizi eşidirəm'])
})

it('after another doctor approves new limits, the form starts from them', async () => {
  await show(() => {
    const [sets, onChange] = useState(() => draftLimits([], 'm', { ...DEMO_LIMITS, sysHigh: DEMO_LIMITS.sysHigh - 7 }, 'demo', 'DOCA', 't', 'd1'))
    return createElement(ThresholdEditor, { member: { id: 'm' } as never, sets, me: 'DOCB', today: 't', onChange })
  }, {})
  expect(host.querySelector('input')!.value).toBe(String(DEMO_LIMITS.sysHigh))
  await press('Layihəni təsdiqlə')
  expect(host.querySelector('input')!.value).toBe(String(DEMO_LIMITS.sysHigh - 7))
})

describe('pharmacy', () => {
  const rx = (id: string): Prescription => ({ id, memberId: 'm', prescriberFin: 'D', drug: 'Drug' + id, ingredient: 'x', dose: '1', regimen: '1x', durationDays: 30, quantity: 30, refills: 0, validUntil: '2099-06-01', controlled: false, status: 'approved' }) as Prescription
  const start = () => issueQr(issueQr(emptyPharmacy(), rx('A'), new Date(), 'MA1:A'), rx('B'), new Date(), 'MA1:B')
  let data = start()
  const desk = () => show(() => {
    const [d, onChange] = useState(start)
    data = d
    return createElement(PharmacyDesk, { fin: '1APT001', rxs: [rx('A'), rx('B')], data: d, onChange })
  }, {})

  it('a new code closes the checked prescription', async () => {
    await desk()
    await type('#pd-code', 'MA1:A')
    await press('Yoxla')
    expect(host.textContent).toContain('DrugA')
    await type('#pd-code', 'MA1:B')
    expect(host.textContent).not.toContain('DrugA')
    expect(button('Burax')).toBeUndefined()
  })
  it('one check records one dispense, and the confirmation stays', async () => {
    await desk()
    await type('#pd-code', 'MA1:A')
    await press('Yoxla')
    await type('#pd-qty', '2.5')
    await press('Burax')
    expect(data.dispenses).toEqual([]) // it was saved as 25 before
    await type('#pd-qty', '5')
    const b = button('Burax')!
    await act(async () => { b.click() })
    await act(async () => { b.click() })
    expect(data.dispenses.map((x) => x.qty)).toEqual([5])
    expect(host.textContent).toContain('Buraxılış qeyd edildi')
  })
  it('the patient does not see an expired QR as usable', async () => {
    const d = start()
    const props = { rx: rx('A'), canIssue: true, onChange: () => {} }
    await show(RxQr, { ...props, data: d })
    expect(host.textContent).toContain('MA1:A')
    await show(RxQr, { ...props, data: { ...d, tokens: d.tokens.map((t) => ({ ...t, expiresAt: '2020-01-01T00:00:00Z' })) } })
    expect(host.textContent).not.toContain('MA1:A')
    expect(button('Aptek üçün QR yarat')).toBeDefined()
  })
  it('a supply request takes whole amounts only', async () => {
    const onChange = vi.fn()
    await show(SupplyCard, { memberId: 'm', data: emptyPharmacy(), onChange })
    await type('#sc-drug', 'Demo')
    await type('#sc-qty', '1.5')
    await press('Sorğu göndər')
    expect(onChange).not.toHaveBeenCalled()
    expect(host.querySelector('[role=alert]')!.textContent).toContain('tam ədəd')
    await type('#sc-qty', '3')
    await press('Sorğu göndər')
    expect(onChange.mock.calls[0][0].supply[0].qty).toBe(3)
  })
})

it('a suspended specialist no longer sees who booked a visit and why', async () => {
  const pro = DEMO_PROS.find((p) => p.fin === PSY)!
  const apps: Appointment[] = [{ id: 'a', proId: pro.id, patientFin: PATIENT, date: '2099-01-05', time: '10:00', mode: 'onlayn', price: 0, status: 'ödənilib', reason: 'Demo səbəb', createdAt: 't' }]
  const desk = (p: Pro) => show(ProDesk, { fin: p.fin, kind: p.kind, pros: [p], apps, reviews: [], onSave: () => {} })
  await desk(pro)
  expect(host.textContent).toContain('Demo səbəb')
  await desk({ ...pro, suspended: true })
  for (const secret of ['Demo səbəb', PATIENT]) expect(host.textContent).not.toContain(secret)
})

it('admin plans: 9.99 stays 9.99, a wrong value is not saved', async () => {
  const onSave = vi.fn()
  await show(AdminPlans, { config: defaultPlans(), today: 't', onSave })
  await type('input[inputmode=decimal]', '9.99')
  await press('Yadda saxla')
  expect(onSave.mock.lastCall![0][0]).toMatchObject({ price: 9.99, maxMembers: 6, updatedAt: 't' })
  await type('input[inputmode=decimal]', '')
  await type('input[inputmode=numeric]', '2.5')
  await press('Yadda saxla')
  expect(onSave).toHaveBeenCalledTimes(1)
  await type('input[inputmode=numeric]', '5')
  await press('Yadda saxla')
  expect(onSave.mock.lastCall![0][0]).toMatchObject({ price: null, maxMembers: 5 })
})

describe('specialists', () => {
  const app = (over: Partial<Appointment>): Appointment => ({ id: 'a', proId: 'p1', patientFin: PATIENT, date: '2099-01-05', time: '09:30', mode: 'oflayn', price: 1, status: 'ödənilib', reason: '', createdAt: '', ...over })
  const monday = new Date(2099, 0, 5), p1 = DEMO_PROS[0] // 09:00–13:00

  it('a booked visit keeps its own length when the specialist changes the visit length', () => {
    expect(freeSlots({ ...p1, slotMin: 50 }, monday, [app({ slotMin: 30 })])).toEqual(['10:40', '11:30'])
    expect(freeSlots({ ...p1, slotMin: 30 }, monday, [app({ time: '09:50', slotMin: 50 })])).toEqual(['09:00', '11:00', '11:30', '12:00', '12:30'])
    // an old record has no length: the current one is used; a visit that only touches the slot does not block it
    expect(freeSlots({ ...p1, slotMin: 30 }, monday, [app({})])).toEqual(['09:00', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30'])
  })
  it('the public profile does not show a small visit count, also not by subtraction', async () => {
    const profile = async (dates: string[]) => {
      await show(() => createElement(ProDirectory, { key: dates.length + dates[0], pros: [p1], reviews: [], fin: PATIENT, onBook: () => {}, onBack: () => {}, apps: dates.map((date, i) => app({ id: String(i), date })) }), {})
      await act(async () => host.querySelector<HTMLElement>('.story')!.click())
      return host.querySelector('.igstats > div:last-child b')!.textContent
    }
    expect(await profile(Array(3).fill('2024-01-05'))).toBe('5-dən az')
    expect(await profile(Array(7).fill('2024-02-05'))).toBe('7')
    expect(await profile([...Array(7).fill('2024-03-05'), '2023-01-05'])).toBe('5+')
  })
})

it('prescription: a decimal or a letter is refused with a message, and the typed text stays', async () => {
  const onChange = vi.fn()
  await show(RxPanel, { memberId: 'm', fin: '1DOC001', role: 'doctor', treating: true, all: [], today: '2026-12-23', now: () => 't', onChange })
  for (const [id, v] of [['drug', 'Demo'], ['ingredient', 'demo'], ['dose', '1'], ['regimen', '1x1']]) await type('#rx-' + id, v)
  await act(async () => {
    const el = host.querySelector<HTMLInputElement>('#rx-valid')!
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, '2027-01-10')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  for (const [text, message] of [['2.5', 'tam ədəd'], ['3a', 'Miqdar 1–1000'], ['', 'Miqdar 1–1000']]) {
    await type('#rx-quantity', text)
    expect(host.querySelector<HTMLInputElement>('#rx-quantity')!.value).toBe(text)
    await press('Qaralamanı saxla')
    expect(host.querySelector('[role=alert]')!.textContent).toContain(message)
  }
  expect(onChange).not.toHaveBeenCalled()
  await type('#rx-quantity', '20')
  await press('Qaralamanı saxla')
  expect(onChange.mock.calls[0][0][0]).toMatchObject({ quantity: 20, durationDays: 30, refills: 0 })
})

describe('specialist profile form', () => {
  const p1 = DEMO_PROS[0]
  const open = async (pro: Pro = p1) => {
    const onSave = vi.fn()
    await show(ProDesk, { fin: pro.fin, kind: pro.kind, pros: [pro], apps: [], reviews: [], onSave })
    await press('Profili redaktə et')
    return onSave
  }
  it('visit length and price are saved as typed; wrong values are refused', async () => {
    const onSave = await open()
    for (const bad of ['5', '20.5', '', 'x']) {
      await type('#pm', bad)
      await press('Yadda saxla')
      expect(host.querySelector('[role=alert]')!.textContent).toContain('Görüş müddəti')
    }
    expect(onSave).not.toHaveBeenCalled()
    await type('#pm', '45')
    await type('#pp', '9.99')
    await press('Yadda saxla')
    expect(onSave.mock.calls[0][0]).toMatchObject({ slotMin: 45, price: 9.99 })
  })
  it('working hours must end after they start', async () => {
    const onSave = await open({ ...p1, hours: [{ day: 1, from: '18:00', to: '09:00' }] })
    await press('Yadda saxla')
    expect(host.querySelector('[role=alert]')!.textContent).toContain('İş saatları')
    expect(onSave).not.toHaveBeenCalled()
  })
  it('a broken picture gives a message for the profile and for a post, also in English', async () => {
    vi.stubGlobal('Image', class { onerror = () => {}; set src(_: string) { queueMicrotask(() => this.onerror()) } })
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x' }))
    const pick = (i: number) => act(async () => {
      const el = host.querySelectorAll<HTMLInputElement>('input[type=file]')[i]
      Object.defineProperty(el, 'files', { configurable: true, value: [{ type: 'image/png', arrayBuffer: async () => new ArrayBuffer(4) }] })
      el.dispatchEvent(new Event('change', { bubbles: true }))
      await new Promise((r) => setTimeout(r, 0))
    })
    await open()
    await pick(0)
    await pick(1)
    expect([...host.querySelectorAll('[role=alert]')].map((x) => x.textContent!.slice(0, 14))).toEqual(['Şəkil oxunmadı', 'Şəkil oxunmadı'])
    localStorage.setItem('medasist.lang', 'en')
    await show(() => createElement(I18nProvider, null, createElement(ProDesk, { fin: p1.fin, kind: p1.kind, pros: [p1], apps: [], reviews: [], onSave: () => {} })), {})
    await pick(0)
    expect(host.querySelector('[role=alert]')!.textContent).toContain('could not be read')
  })
})
