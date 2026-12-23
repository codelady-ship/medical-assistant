import { describe, expect, it } from 'vitest'
import type { CalEvent, FamilyDoc, Member, Notice, PlanConfig } from '../types'
import { canRemove, canSeeMember, defaultPlans, docsFor, familyNotices, inProfile, planPrice, upcoming, validateDoc, validateEvent, validatePlan, visibleMembers } from './family'
import { activeSub, load } from '../store'

// Synthetic FIN-like ids only.
const OWNER = '7XYZ789', RELATIVE = '3QZD456', STRANGER = '1ZZZ999'
const members: Member[] = [
  { id: 'a', fin: '5ABC123', name: 'A', condition: 'dializ', ownerFin: OWNER, contacts: [{ name: 'R', relation: 'qızı', fin: RELATIVE, phone: '' }] },
  { id: 'b', fin: '5DEF456', name: 'B', condition: 'dializ', ownerFin: OWNER },
  { id: 'c', fin: '5GHI789', name: 'C', condition: 'dializ', ownerFin: STRANGER },
]

describe('#5 family access (B127)', () => {
  it('owner, the person and listed contacts see a member; others do not', () => {
    expect(visibleMembers(members, OWNER).map((m) => m.id)).toEqual(['a', 'b'])
    expect(visibleMembers(members, RELATIVE).map((m) => m.id)).toEqual(['a'])
    expect(visibleMembers(members, '5DEF456').map((m) => m.id)).toEqual(['b'])
    expect(canSeeMember(members[2], OWNER)).toBe(false)
  })
  it('a subscription never adds access to another family\'s member', () => {
    const db = load(JSON.stringify({ members, subs: [{ ownerFin: OWNER, plan: 'yearly', start: '2026-01-01', end: '2099-01-01' }] }))
    expect(activeSub(db, OWNER)).toBeTruthy()
    expect(visibleMembers(db.members, OWNER).some((m) => m.id === 'c')).toBe(false)
  })
})

describe('#5 profile switching (B118)', () => {
  it('scopes to one allowed profile and falls back to all for a foreign id', () => {
    expect(inProfile(members, OWNER, 'all')).toEqual(['a', 'b'])
    expect(inProfile(members, OWNER, 'b')).toEqual(['b'])
    expect(inProfile(members, OWNER, 'c')).toEqual(['a', 'b'])
    expect(inProfile(members, RELATIVE, 'b')).toEqual(['a'])
  })
})

describe('#5 family alerts (B119)', () => {
  const n = (id: string, memberId: string, date: string, toFins: string[]): Notice =>
    ({ id, memberId, date, level: 'danger', text: id, toFins, phones: [], sms: 'qoşulmayıb', readBy: [] })
  it('shows only notices addressed to the user for profiles in scope, newest first', () => {
    const list = [n('1', 'a', '2026-11-01', [OWNER]), n('2', 'a', '2026-11-05', [OWNER, RELATIVE]), n('3', 'c', '2026-11-06', [OWNER]), n('4', 'b', '2026-11-07', [RELATIVE])]
    expect(familyNotices(list, ['a', 'b'], OWNER).map((x) => x.id)).toEqual(['2', '1'])
    expect(familyNotices(list, ['a'], RELATIVE).map((x) => x.id)).toEqual(['2'])
  })
  it('a relative removed after the notice was sent no longer sees it (#111)', () => {
    const list = [n('1', 'a', '2026-11-05', [OWNER, RELATIVE])]
    const ids = (ms: Member[]) => visibleMembers(ms, RELATIVE).map((m) => m.id)
    expect(familyNotices(list, ids(members), RELATIVE)).toHaveLength(1)
    expect(familyNotices(list, ids(members.map((m) => ({ ...m, contacts: [] }))), RELATIVE)).toEqual([])
  })
})

describe('#5 shared calendar (B120)', () => {
  const e = (id: string, memberId: string, date: string, time?: string): CalEvent => ({ id, memberId, date, time, title: id, kind: 'görüş', by: OWNER })
  it('lists every future plan in order, in scope only', () => {
    const list = [e('late', 'a', '2027-03-01'), e('past', 'a', '2026-12-01'), e('pm', 'a', '2026-12-10', '15:00'), e('am', 'a', '2026-12-10', '09:00'), e('other', 'c', '2026-12-11')]
    expect(upcoming(list, ['a'], '2026-12-08').map((x) => x.id)).toEqual(['am', 'pm', 'late'])
  })
  it('validates member, title, date, time and kind', () => {
    expect(validateEvent({ memberId: 'a', title: 'Görüş', date: '2026-12-10', time: '09:30', kind: 'görüş' }, ['a'], '2026-12-10')).toEqual([])
    expect(validateEvent({ memberId: 'a', title: 'Görüş', date: '2026-12-09', kind: 'görüş' }, ['a'], '2026-12-10')).toEqual(['past'])
    expect(validateEvent({ memberId: 'c', title: ' ', date: '2026-13-40', time: '25:00', kind: 'x' as never }, ['a'], '2026-12-10')).toEqual(['member', 'title', 'date', 'time', 'kind'])
  })
})

describe('#5 shared documents (B121)', () => {
  it('rejects future dates and members outside the user\'s scope', () => {
    expect(validateDoc({ memberId: 'a', title: 'Analiz', date: '2026-12-01', kind: 'analiz' }, ['a'], '2026-12-08')).toEqual([])
    expect(validateDoc({ memberId: 'c', title: 'Analiz', date: '2026-12-09', kind: 'analiz' }, ['a'], '2026-12-08')).toEqual(['member', 'future'])
  })
  it('lists in-scope documents newest first; only the author or account owner may remove', () => {
    const d = (id: string, memberId: string, date: string, by: string): FamilyDoc => ({ id, memberId, title: id, kind: 'analiz', date, note: '', by })
    const docs = [d('1', 'a', '2026-10-01', RELATIVE), d('2', 'a', '2026-11-01', OWNER), d('3', 'c', '2026-11-02', STRANGER)]
    expect(docsFor(docs, ['a']).map((x) => x.id)).toEqual(['2', '1'])
    expect(canRemove(docs[0], members, RELATIVE)).toBe(true)
    expect(canRemove(docs[0], members, OWNER)).toBe(true)
    expect(canRemove(docs[1], members, RELATIVE)).toBe(false)
  })
})

describe('#5 plans (B128, B129, P007)', () => {
  it('defaults to owner-approved prices and never invents one', () => {
    const c = defaultPlans()
    expect(planPrice(c, 'monthly')).toBe(10)
    expect(planPrice(c, 'yearly')).toBe(100)
    const unset: PlanConfig[] = c.map((x) => (x.plan === 'yearly' ? { ...x, price: null } : x))
    expect(planPrice(unset, 'yearly')).toBeNull()
    expect(planPrice(c.map((x) => ({ ...x, active: false })), 'monthly')).toBeNull()
    expect(planPrice([], 'monthly')).toBeNull()
  })
  it('validates admin edits', () => {
    const base = defaultPlans()[0]
    expect(validatePlan(base)).toEqual([])
    expect(validatePlan({ ...base, price: null })).toEqual([])
    expect(validatePlan({ ...base, price: -1, maxMembers: 0 })).toEqual(['price', 'members'])
    expect(validatePlan({ ...base, price: Number.NaN, maxMembers: 2.5 })).toEqual(['price', 'members'])
  })
  it('old saved data loads with default plans, empty calendar and documents', () => {
    const db = load(JSON.stringify({ members: [] }))
    expect(db.planConfig).toEqual(defaultPlans())
    expect(db.calendar).toEqual([])
    expect(db.docs).toEqual([])
  })
})
