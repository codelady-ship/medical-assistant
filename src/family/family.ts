import type { CalEvent, CalKind, DocKind, FamilyDoc, Member, Notice, Plan, PlanConfig } from '../types'

/**
 * #5 — family hub logic. Pure functions so the rules are unit-tested.
 * B127: record access depends ONLY on the member's own sharing (owner, the person, listed contacts),
 * never on a subscription.
 */
export const canSeeMember = (m: Member, fin: string) =>
  m.ownerFin === fin || m.fin === fin || !!m.contacts?.some((c) => c.fin === fin)

export const visibleMembers = (members: Member[], fin: string) => members.filter((m) => canSeeMember(m, fin))

/** Active profile: 'all' or a member id the user may see; anything else falls back to 'all'. */
export function inProfile(members: Member[], fin: string, profile: string): string[] {
  const ids = visibleMembers(members, fin).map((m) => m.id)
  return profile !== 'all' && ids.includes(profile) ? [profile] : ids
}

/** B119: alerts the user was notified about, for profiles in scope, newest first. */
export const familyNotices = (notices: Notice[], ids: string[], fin: string) =>
  notices.filter((n) => ids.includes(n.memberId) && n.toFins.includes(fin))
    .sort((a, b) => b.date.localeCompare(a.date))

/** B120: every event from `from` (inclusive), chronological. */
export function upcoming(events: CalEvent[], ids: string[], from: string): CalEvent[] {
  return events.filter((e) => ids.includes(e.memberId) && e.date >= from)
    .sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')))
}

export const CAL_KINDS: CalKind[] = ['dializ', 'görüş', 'analiz', 'dərman', 'digər']
export const DOC_KINDS: DocKind[] = ['analiz', 'epikriz', 'resept', 'sığorta', 'digər']
/** A real calendar date: 2026-02-31 is not one. */
export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s

export type HubProblem = 'member' | 'title' | 'date' | 'time' | 'kind' | 'future' | 'past'

export function validateEvent(e: Partial<CalEvent>, allowed: string[], today: string): HubProblem[] {
  const p: HubProblem[] = []
  if (!e.memberId || !allowed.includes(e.memberId)) p.push('member')
  if (!e.title?.trim() || e.title.trim().length > 120) p.push('title')
  if (!e.date || !isDate(e.date)) p.push('date')
  else if (e.date < today) p.push('past')
  if (e.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(e.time)) p.push('time')
  if (!e.kind || !CAL_KINDS.includes(e.kind)) p.push('kind')
  return p
}

export function validateDoc(d: Partial<FamilyDoc>, allowed: string[], today: string): HubProblem[] {
  const p: HubProblem[] = []
  if (!d.memberId || !allowed.includes(d.memberId)) p.push('member')
  if (!d.title?.trim() || d.title.trim().length > 120) p.push('title')
  if (!d.date || !isDate(d.date)) p.push('date')
  else if (d.date > today) p.push('future')
  if (!d.kind || !DOC_KINDS.includes(d.kind)) p.push('kind')
  return p
}

export const docsFor = (docs: FamilyDoc[], ids: string[]) =>
  docs.filter((d) => ids.includes(d.memberId)).sort((a, b) => b.date.localeCompare(a.date))

/** Only the person who added an entry, or the member's account owner, may remove it. */
export const canRemove = (entry: { by: string; memberId: string }, members: Member[], fin: string) =>
  entry.by === fin || members.find((m) => m.id === entry.memberId)?.ownerFin === fin

/* ---------- B129 / B128: plan configuration ---------- */

/** Owner-approved prices (decision 2026-11-30). Never invent a price: null means "not set". */
export const OWNER_PRICES: Record<Plan, number | null> = { monthly: 10, yearly: 100 }

export const defaultPlans = (): PlanConfig[] => (['monthly', 'yearly'] as Plan[]).map((plan) => ({
  plan, price: OWNER_PRICES[plan], active: true, maxMembers: 6, updatedAt: '2026-11-30',
}))

export function planPrice(config: PlanConfig[], plan: Plan): number | null {
  const c = config.find((x) => x.plan === plan)
  return c && c.active ? c.price : null
}

export type PlanProblem = 'price' | 'members'
export function validatePlan(c: PlanConfig): PlanProblem[] {
  const p: PlanProblem[] = []
  if (c.price !== null && (!Number.isFinite(c.price) || c.price < 0 || c.price > 10000)) p.push('price')
  if (!Number.isInteger(c.maxMembers) || c.maxMembers < 1 || c.maxMembers > 20) p.push('members')
  return p
}
