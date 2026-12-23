import { allSent, SYNC } from './cloud'
import { emptyPsych, type PsychData } from './psychology/psych'
import type { Prescription } from './rx/prescriptions'
import { emptyPharmacy, type PharmacyData } from './pharmacy/pharmacy'
import type { Appointment, CalEvent, LimitSet, CarePlan, DialysisReading, FamilyDoc, PlanConfig, FamilyReport, MedEvent, Member, Notice, Pro, Review, Session, Plan, PsychCheck, Subscription, CredEvent, ResearchConfig } from './types'
import type { EvidenceDecision } from './EvidenceReview'
import { defaultPlans, OWNER_PRICES } from './family/family'
import { demoNurse, localNow, type NurseData } from './nurse/nurse'
import type { PainReport } from './pain/pain'
import type { ClinicalNote } from './doctor/doctor'

/**
 * Hələlik məlumat yalnız bu brauzerdə (localStorage) saxlanır, demo məlumatı SİNTETİKDİR.
 * Növbəti mərhələdə backend (Spring Boot + PostgreSQL) və FİN ilə təhlükəsiz giriş gələcək.
 */
export const KEY = 'medasist.v5'

export interface DB {
  members: Member[]
  readings: DialysisReading[]
  psych: PsychCheck[]
  subs: Subscription[]
  notices: Notice[]
  history: MedEvent[]
  sessions: Session[]
  pros: Pro[]
  credLog: CredEvent[]
  research: ResearchConfig
  appointments: Appointment[]
  familyReports: FamilyReport[]
  reviews: Review[]
  carePlans: CarePlan[]
  evidenceDecisions: EvidenceDecision[]
  names: Record<string, string> // FİN → istifadəçinin assistentə verdiyi ad
  calendar: CalEvent[] // #5 B120
  docs: FamilyDoc[] // #5 B121
  planConfig: PlanConfig[] // #5 B129
  limitSets: LimitSet[] // #8 pasiyentə xas hədlər
  clinicalNotes: ClinicalNote[] // #9
  myPatients: Record<string, string[]> // #9 həkim FİN → üzv id-ləri
  psychology: PsychData // #12 icazələr, səviyyəli qeydlər, ev tapşırığı, xroniki şablonlar
  prescriptions: Prescription[] // #13 e-resept qaralaması/təsdiqi (mock imza)
  pain: PainReport[] // xəstənin ağrı qeydləri
  nurse: NurseData // tibb bacısına icazələr və verilən dərmanların jurnalı
  pharmacy: PharmacyData // #18 QR tokenləri, buraxılışlar, dərman sorğuları
}

export const isValidFin = (fin: string) => /^[0-9A-Z]{7}$/.test(fin)
export const normFin = (fin: string) => fin.trim().toUpperCase()
export const uid = () => Math.random().toString(36).slice(2, 10)
/** The date on the user's own calendar: in Baku the UTC date is still yesterday until 04:00. */
export const today = () => localNow().slice(0, 10)

/** Qiymətlər (AZN) — owner qərarı 2026-11-30 */
export const PRICES: Record<Plan, number | null> = OWNER_PRICES

export function addPlan(start: string, plan: Plan): string {
  const [y, m, day] = start.split('-').map(Number)
  const month = m - 1 + (plan === 'monthly' ? 1 : 12)
  const lastDay = new Date(Date.UTC(y, month + 1, 0)).getUTCDate() // 31 January + 1 month = the last day of February
  const d = new Date(Date.UTC(y, month, Math.min(day, lastDay)))
  return d.toISOString().slice(0, 10)
}

export const activeSub = (db: DB, fin: string) =>
  db.subs.find((s) => s.ownerFin === fin && s.end >= today())

/** DEMO profillər — uydurma şəxslərdir, real həkim deyil */
const WEEK = [1, 2, 3, 4, 5]
export const DEMO_PROS: Pro[] = [
  { id: 'p1', fin: '1DOC001', kind: 'həkim', name: 'Dr. Aysel Məmmədova (demo)', specialty: 'LOR — qulaq, burun, boğaz', license: 'DEMO-LOR-0001', verified: true,
    hospital: 'Demo Klinika №1', sector: 'özəl', address: 'Bakı (demo ünvan)', hours: WEEK.map((day) => ({ day, from: '09:00', to: '13:00' })), modes: ['oflayn', 'onlayn'], price: 40, slotMin: 30,
    bio: 'Uşaq və böyüklərdə xroniki sinusit, adenoid, eşitmə problemləri.', education: 'Tibb Universiteti (demo), LOR rezidenturası',
    works: [{ title: 'Uşaqlarda adenoid hipertrofiyası: 5 illik müşahidə (demo)', year: 2024 }, { title: 'Endoskopik sinus cərrahiyyəsi təcrübəsi (demo)', year: 2022 }], languages: ['az', 'ru', 'en'], demo: true },
  { id: 'p2', fin: '1PSY002', kind: 'psixoloq', name: 'Leyla Həsənova (demo)', specialty: 'Ailə və uşaq psixoloqu', license: 'DEMO-PSY-0002', verified: true,
    hospital: 'Demo Psixoloji Mərkəz', sector: 'özəl', address: 'Bakı (demo ünvan)', hours: [2, 4, 6].map((day) => ({ day, from: '10:00', to: '18:00' })), modes: ['onlayn', 'oflayn'], price: 50, slotMin: 50,
    bio: 'Valideyn–uşaq münasibətləri, doğuşdan sonrakı depressiya, ailə seansları. KDT və sübut əsaslı valideynlik proqramları.', education: 'Psixologiya magistri (demo), KDT sertifikatı',
    works: [{ title: 'Yeni valideynlərdə stress: qrup proqramı nəticələri (demo)', year: 2025 }], languages: ['az', 'tr', 'en'], demo: true },
  { id: 'p3', fin: '1DOC003', kind: 'həkim', name: 'Dr. Rauf Quliyev (demo)', specialty: 'Nefroloq — böyrək, dializ', license: 'DEMO-NEF-0003', verified: false,
    hospital: 'Demo Dializ Mərkəzi', sector: 'dövlət', address: 'Sumqayıt (demo ünvan)', hours: WEEK.map((day) => ({ day, from: '14:00', to: '18:00' })), modes: ['oflayn'], price: 35, slotMin: 30,
    bio: 'Hemodializ xəstələrinin izlənməsi, maye və təzyiq nəzarəti.', education: 'Tibb Universiteti (demo), nefrologiya', works: [], languages: ['az', 'ru'], demo: true },
]

/** Demo rəylər (uydurma) — real sistemdə yalnız görüşdən sonra pasiyent yazır */
export const DEMO_REVIEWS: Review[] = [
  { id: 'r1', proId: 'p1', appointmentId: 'demo-a1', patientFin: '9AAA001', stars: 5, text: 'Diqqətli idi, hər şeyi izah etdi (demo rəy).', date: '2026-10-12', demo: true },
  { id: 'r2', proId: 'p1', appointmentId: 'demo-a2', patientFin: '9AAA002', stars: 4, text: 'Növbə bir az gecikdi, amma müalicə kömək etdi (demo rəy).', date: '2026-11-02', demo: true },
  { id: 'r3', proId: 'p2', appointmentId: 'demo-a3', patientFin: '9AAA003', stars: 5, text: 'Valideyn kimi özümü günahkar hiss etmədim, konkret addımlar verdi (demo rəy).', date: '2026-11-15', demo: true },
]

/** Demo plans are always ahead of today, so the calendar is never empty in a new demo. */
const ahead = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return localNow(d).slice(0, 10) }

/** Demo data saved earlier: its two demo plans move ahead again once they are past. Plans people added are never touched. */
const freshDemo = (c: CalEvent): CalEvent => {
  const days = c.title?.endsWith('(demo)') ? ({ c1: 2, c2: 5 } as Record<string, number>)[c.id] : undefined
  return days && c.date < today() ? { ...c, date: ahead(days) } : c
}

function seed(): DB {
  const m: Member = { id: 'demo1', fin: '5ABC123', name: 'Nənə (demo)', birthYear: 1950, condition: 'dializ', ownerFin: '7XYZ789',
    contacts: [{ name: 'Qızı (demo)', relation: 'qızı', fin: '3QZD456', phone: '+994 50 000 00 00' }],
    meds: ['Varfarin'], sex: 'qadın' }
  const rows: [string, number, number, number, number, number, number, number, number, boolean][] = [
    // tarix, çəki əvvəl, sonra, təzyiq əvvəl yuxarı/aşağı, sonra yuxarı/aşağı, nəbz, maye, pis hiss
    ['2026-11-07', 61.5, 59.8, 145, 85, 125, 75, 76, 1.8, false],
    ['2026-11-10', 63.6, 60.1, 170, 95, 85, 55, 104, 3.4, true],
    ['2026-11-24', 62.1, 60.0, 150, 85, 130, 75, 78, 2.0, false],
    ['2026-11-26', 62.6, 60.2, 160, 90, 135, 80, 82, 2.4, false],
    ['2026-11-28', 64.0, 61.0, 185, 95, 140, 80, 96, 3.0, true],
  ]
  const readings = rows.map(([date, wb, wa, sb, db, sa, da, p, uf, bad], i) => ({
    id: 'r' + i, memberId: m.id, date, weightBefore: wb, weightAfter: wa, sysBefore: sb, diaBefore: db,
    sysAfter: sa, diaAfter: da, pulse: p, ufLiters: uf, feelsBad: bad, note: '',
    // demo: first sessions were confirmed by the dialysis team, the latest ones are not reviewed yet
    ...(i < 3 ? { source: 'CLINIC' as const, verification: 'CLINICIAN_CONFIRMED' as const } : { source: 'PATIENT' as const, verification: 'UNVERIFIED' as const }),
  }))
  const psych: PsychCheck[] = [
    { id: 'p1', memberId: m.id, date: '2026-11-12', answers: [1, 1, 2, 1] },
    { id: 'p2', memberId: m.id, date: '2026-11-28', answers: [2, 2, 1, 1] },
  ]
  return { members: [m], readings, psych, subs: [], notices: [
    // demo: an earlier danger notice, already read by the account owner (shown in the family hub history)
    { id: 'n1', memberId: m.id, date: '2026-11-28', level: 'danger', text: 'Dializdən əvvəl təzyiq çox yüksəkdir (demo)', toFins: ['7XYZ789', '5ABC123', '3QZD456'], phones: [], sms: 'qoşulmayıb', readBy: ['7XYZ789'] },
  ], history: [
    { id: 'h1', memberId: m.id, date: '2025-03', text: 'Mədə xorası, müalicə alıb', organ: 'mədə', by: 'həkim' },
    { id: 'h2', memberId: m.id, date: '2025-11', text: 'Xroniki böyrək xəstəliyi — hemodializə başlanıb', organ: 'böyrək', by: 'həkim' },
  ], sessions: [], pros: DEMO_PROS, credLog: [], research: { optedIn: [], k: null }, appointments: [], familyReports: [], reviews: DEMO_REVIEWS, carePlans: [], evidenceDecisions: [], names: {},
    calendar: [
      { id: 'c1', memberId: m.id, date: ahead(2), time: '09:00', title: 'Dializ seansı (demo)', kind: 'dializ', by: '7XYZ789' },
      { id: 'c2', memberId: m.id, date: ahead(5), time: '14:30', title: 'Nefroloq görüşü (demo)', kind: 'görüş', by: '3QZD456' },
    ],
    docs: [{ id: 'd1', memberId: m.id, title: 'Aylıq analiz nəticəsi (demo)', kind: 'analiz', date: '2026-11-20', note: 'Sintetik nümunə sənəd', by: '7XYZ789' }],
    planConfig: defaultPlans(), limitSets: [], clinicalNotes: [], myPatients: {}, psychology: emptyPsych(), prescriptions: [], pharmacy: emptyPharmacy(), nurse: demoNurse([m]), pain: [] }
}

/** The raw text of unreadable data is moved to DAMAGED + time; NOTICE stays until the person has read the message. */
export const DAMAGED = 'medasist.damaged.'
export const DAMAGED_NOTICE = 'medasist.damagedNotice'
const LISTS = ['members', 'readings', 'psych', 'subs', 'notices', 'history', 'sessions', 'pros', 'credLog', 'appointments', 'familyReports', 'reviews', 'carePlans', 'evidenceDecisions', 'calendar', 'docs', 'planConfig', 'limitSets', 'clinicalNotes', 'prescriptions', 'pain']

/** Moves unreadable data aside and forgets the known server copies, so the demo data below can never replace a server copy. False: no room. */
function setAside(raw: string): boolean {
  localStorage.removeItem(SYNC) // also when there is no room: the demo data is shown then too
  localStorage.removeItem(KEY) // first, so that its room is free
  try {
    localStorage.setItem(DAMAGED + new Date().toISOString(), raw)
    localStorage.setItem(DAMAGED_NOTICE, '1')
    return true
  } catch { localStorage.setItem(KEY, raw); return false }
}

const damagedKeys = () => Object.keys(localStorage).filter((k) => k.startsWith(DAMAGED))
export const hasDamaged = () => damagedKeys().length > 0
export const deleteDamaged = () => [...damagedKeys(), DAMAGED_NOTICE].forEach((k) => localStorage.removeItem(k))

/** A copy from elsewhere; null if it cannot be read */
export const readCopy = (data: unknown): DB | null => { try { return parse(JSON.stringify(data)) } catch { return null } }
/** The copy holds the same data as this browser */
export const isLocalData = (data: unknown) => { const d = readCopy(data); return !!d && JSON.stringify(d) === JSON.stringify(load()) }
/** This browser holds data that is in no server copy (demo data does not count): it must not be replaced without asking */
export function hasUnsentData(): boolean {
  if (allSent()) return false
  // the dates of the demo plans depend on the day they were made
  const plain = (d: DB) => JSON.stringify({ ...d, calendar: d.calendar.map((c) => (c.title?.endsWith('(demo)') ? { ...c, date: '' } : c)) })
  return plain(load()) !== plain(readCopy(seed())!)
}

/** Throws when the text is not data of this app */
function parse(raw: string): DB {
  const d = JSON.parse(raw)
  if (!d || typeof d !== 'object' || LISTS.some((k) => d[k] != null && !Array.isArray(d[k]))) throw new Error('unreadable')
  return { members: d.members ?? [], readings: d.readings ?? [], psych: d.psych ?? [], subs: d.subs ?? [], notices: d.notices ?? [], history: d.history ?? [], sessions: d.sessions ?? [], pros: (d.pros ?? DEMO_PROS).map((p: Pro) => ({ ...p, sector: p.sector ?? 'özəl', ...(p.demo && { languages: [...new Set([...(p.languages ?? []), ...(DEMO_PROS.find((x) => x.id === p.id)?.languages ?? [])])] }) })), credLog: d.credLog ?? [], research: d.research ?? { optedIn: [], k: null }, appointments: d.appointments ?? [], familyReports: d.familyReports ?? [], reviews: d.reviews ?? DEMO_REVIEWS, carePlans: d.carePlans ?? [], evidenceDecisions: d.evidenceDecisions ?? [], names: d.names ?? {}, calendar: (d.calendar ?? []).map(freshDemo), docs: d.docs ?? [], planConfig: d.planConfig ?? defaultPlans(), limitSets: d.limitSets ?? [], clinicalNotes: d.clinicalNotes ?? [], myPatients: d.myPatients ?? {}, psychology: d.psychology ?? emptyPsych(), prescriptions: d.prescriptions ?? [], pharmacy: d.pharmacy ?? emptyPharmacy(), nurse: d.nurse ?? demoNurse(d.members ?? []), pain: d.pain ?? [] }
}

export function load(rawOverride?: string): DB {
  let keep = false
  try {
    const raw = rawOverride ?? localStorage.getItem(KEY)
    if (raw) return parse(raw)
  } catch {
    if (rawOverride !== undefined) return load() // a bad copy from elsewhere never replaces the data of this browser
    const raw = localStorage.getItem(KEY)
    keep = !!raw && !setAside(raw)
  }
  const db = seed()
  if (!keep) try { save(db) } catch { /* storage is full: the app still opens */ }
  return db
}

export function save(db: DB) {
  localStorage.setItem(KEY, JSON.stringify(db))
}

/** Kimlər bu üzvü görür: hesab sahibi, üzvün özü, yaxınları */
export const canSee = (m: Member, fin: string) => m.ownerFin === fin || m.fin === fin || !!m.contacts?.some((c) => c.fin === fin)
