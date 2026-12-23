import { latest as latestSession } from '../dialysis/quick'
import type { DialysisReading } from '../types'
import { fold } from '../urgent'

/**
 * #12 prototype logic — mirrors backend PsychologyService / ChronicService / CrisisProtocol.
 * A psychologist sees a patient only after the patient's explicit grant; note tiers decide who reads:
 *   private        → the author only
 *   shared-summary → the patient and granted psychologists
 *   safety         → also a doctor the patient granted "safety" to (a care relationship is not enough)
 */
export type Tier = 'private' | 'shared-summary' | 'safety'
export interface PsychGrant { memberId: string; granteeFin: string; scope: 'psychology' | 'safety' | 'medicines'; at: string }
export interface PsychNote { id: string; memberId: string; authorFin: string; tier: Tier; body: string; at: string }
export interface Homework { id: string; memberId: string; psyFin: string; title: string; due?: string; doneAt?: string }
export interface PsychData { grants: PsychGrant[]; notes: PsychNote[]; homework: Homework[]; chronic: { memberId: string; template: TemplateKey }[] }

export const emptyPsych = (): PsychData => ({ grants: [], notes: [], homework: [], chronic: [] })

export type Viewer = { fin: string; role: 'family' | 'doctor' | 'psychologist' | 'admin' | 'researcher' | 'pharmacist' | 'nurse'; isPatient: boolean }

export const hasGrant = (d: PsychData, memberId: string, fin: string, scope: PsychGrant['scope']) =>
  d.grants.some((g) => g.memberId === memberId && g.granteeFin === fin && g.scope === scope)

export function visibleNotes(d: PsychData, memberId: string, v: Viewer): PsychNote[] | null {
  const notes = d.notes.filter((n) => n.memberId === memberId)
  if (v.isPatient) return notes.filter((n) => n.tier !== 'private')
  if (v.role === 'psychologist' && hasGrant(d, memberId, v.fin, 'psychology')) return notes.filter((n) => n.tier !== 'private' || n.authorFin === v.fin)
  if (v.role === 'doctor' && hasGrant(d, memberId, v.fin, 'safety')) return notes.filter((n) => n.tier === 'safety')
  return null // no access at all (admin, researcher, family members, ungranted clinicians)
}

/** Grants follow the backend rule: psychology → psychologist only; safety → doctor only. */
export function grant(d: PsychData, memberId: string, granteeFin: string, granteeRole: 'doctor' | 'psychologist', scope: PsychGrant['scope'], at: string): PsychData {
  if (scope === 'psychology' && granteeRole !== 'psychologist') throw new Error('Psixoloji qeydlər yalnız psixoloqla paylaşılır')
  if (scope === 'medicines' && granteeRole !== 'psychologist') throw new Error('Bu icazə psixoloq üçündür')
  if (scope === 'safety' && granteeRole !== 'doctor') throw new Error('Təhlükəsizlik məlumatı yalnız həkimlə paylaşılır')
  if (hasGrant(d, memberId, granteeFin, scope)) return d
  return { ...d, grants: [...d.grants, { memberId, granteeFin, scope, at }] }
}

export const revoke = (d: PsychData, memberId: string, granteeFin: string, scope: PsychGrant['scope']): PsychData =>
  ({ ...d, grants: d.grants.filter((g) => !(g.memberId === memberId && g.granteeFin === granteeFin && g.scope === scope)) })

// ---- crisis protocol (B195, P019) — keep in sync with backend CrisisProtocol.KEYWORDS ----------
export const CRISIS_CONTACTS = [
  { number: '112', az: 'Vahid təcili xidmət', en: 'Emergency services' },
  { number: '103', az: 'Təcili tibbi yardım', en: 'Ambulance' },
  { number: '102', az: 'Polis', en: 'Police' },
  { number: '116 111', az: 'Uşaq qaynar xətti', en: 'Child helpline' },
]
const KEYWORDS: Record<'self-harm' | 'violence', string[]> = {
  'self-harm': ['intihar', 'özümü öldür', 'ozumu oldur', 'yaşamaq istəmirəm', 'yasamaq istemirem', 'özümə zərər', 'ozume zerer',
    'ölmək istəyirəm', 'olmek isteyirem', 'suicide', 'kill myself', 'self-harm', 'self harm', 'want to die', 'end my life',
    'убить себя', 'покончить с собой', 'суицид'],
  violence: ['məni döyür', 'meni doyur', 'uşağı döyür', 'usagi doyur', 'zorakılıq', 'zorakiliq', 'təhdid edir', 'hits me', 'beats me',
    'abuse', 'abused', 'меня бьет', 'насилие'],
}
export function crisisCheck(text: string): 'self-harm' | 'violence' | null {
  const t = fold(text) // İ and I both become i, in the text and in the list
  for (const c of ['self-harm', 'violence'] as const) if (KEYWORDS[c].some((k) => t.includes(fold(k)))) return c
  return null
}

// ---- chronic templates (B203–B205): what is tracked, never a threshold or a score ------------
export type TemplateKey = 'hypertension' | 'diabetes' | 'cardiac'
type MetricKey = 'sys' | 'dia' | 'pulse' | 'weight' | 'glucose'
export const TEMPLATES: Record<TemplateKey, { az: string; en: string; metrics: MetricKey[] }> = {
  hypertension: { az: 'Hipertoniya', en: 'Hypertension', metrics: ['sys', 'dia', 'pulse', 'weight'] },
  diabetes: { az: 'Diabet', en: 'Diabetes', metrics: ['glucose', 'weight'] },
  cardiac: { az: 'Ürək xəstəlikləri', en: 'Cardiac', metrics: ['pulse', 'sys', 'dia', 'weight'] },
}
export const METRIC: Record<MetricKey, { az: string; unit: string }> = {
  sys: { az: 'Sistolik təzyiq', unit: 'mmHg' }, dia: { az: 'Diastolik təzyiq', unit: 'mmHg' }, pulse: { az: 'Nəbz', unit: '/dəq' },
  weight: { az: 'Çəki', unit: 'kq' }, glucose: { az: 'Qan şəkəri', unit: 'mmol/L' },
}
export const CALCULATORS = ['SCORE2', 'FINDRISC', 'KDIGO'] as const

/** Latest value per metric from the member's readings (glucose is not recorded in the prototype yet). */
export function latest(readings: DialysisReading[], memberId: string, metric: MetricKey): { value: number; date: string } | null {
  const r = latestSession(readings.filter((x) => x.memberId === memberId))
  if (!r) return null
  const v = metric === 'sys' ? r.sysBefore : metric === 'dia' ? r.diaBefore : metric === 'pulse' ? r.pulse : metric === 'weight' ? r.weightBefore : null
  return v == null ? null : { value: v, date: r.date }
}
