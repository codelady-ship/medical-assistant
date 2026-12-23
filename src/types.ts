import type { LabMeasurement } from './evidenceFiles'

export type Condition = 'dializ'

export interface Member {
  id: string
  fin: string // FİN kod — 7 simvol
  name: string
  birthYear?: number
  condition: Condition
  ownerFin: string // bu üzvü kim əlavə edib (ailə hesabı)
  contacts?: Contact[] // təhlükədə avtomatik xəbər veriləcək yaxınlar
  meds?: string[] // hazırda qəbul etdiyi dərmanlar
  sex?: string
  labReports?: LabReport[]
  /** #70 family opted in to SMS as well (demo: sandbox only, nothing real is sent). Default: in-app only. */
  smsSandbox?: boolean
}

export interface LabReport {
  id: string
  date: string
  source: string
  items: LabMeasurement[]
}

/** Tibbi tarixçə: keçmiş xəstəlik, müalicə, əməliyyat, allergiya — həkim və ya özü daxil edir */
export interface MedEvent {
  id: string
  memberId: string
  date: string // YYYY-MM və ya YYYY-MM-DD
  text: string
  organ?: string
  by: 'həkim' | 'özü' | 'sənəd'
}

export interface Contact {
  name: string
  relation: string // qızı, oğlu, həyat yoldaşı...
  fin: string
  phone: string
}

export interface Notice {
  id: string
  memberId: string
  date: string
  level: Level
  text: string
  toFins: string[]
  phones: string[]
  sms: 'gözləyir' | 'göndərildi' | 'qoşulmayıb' | 'sandbox' // #70: 'qoşulmayıb' = in-app only
  readBy: string[]
  /** #66 first doctor acknowledgement ("Qəbul etdim"), shown to the family as "Həkim gördü" */
  doctorSeen?: { fin: string; at: string }
  /** #111 the session that raised it */
  readingId?: string
  /** #111 that session was later cancelled by its nurse, with a reason: the notice stays, marked, and is no longer open */
  sessionCancelled?: { at: string; reason: string }
}

export interface DialysisReading {
  id: string
  memberId: string
  date: string // YYYY-MM-DD
  weightBefore: number // kq, dializdən əvvəl
  weightAfter: number // kq, dializdən sonra
  sysBefore: number // təzyiq yuxarı, əvvəl
  diaBefore: number // təzyiq aşağı, əvvəl
  sysAfter: number
  diaAfter: number
  pulse: number
  /** ÖLÇÜLMÜŞ maye çəkilməsi (aparat/heyət), litr. Bilinmirsə boşdur — çəki fərqindən hesablanmır (B136). */
  ufLiters?: number
  /** Kim daxil edib: pasiyent/ailə, klinika, cihaz (mock), tərəfdaş dializ mərkəzi (#68). Yoxdursa pasiyent sayılır. */
  by?: string // mərkəz qeydini yazan tibb bacısının FİN-i
  source?: 'PATIENT' | 'CLINIC' | 'DEVICE' | 'CENTRE'
  verification?: 'UNVERIFIED' | 'CLINICIAN_CONFIRMED' | 'SOURCE_VERIFIED'
  feelsBad: boolean
  note: string
  /** #103 a mistyped centre session: only its nurse cancels it, with a reason and a (demo) signature; it stays visible, out of trends and alerts. */
  cancelled?: { at: string; reason: string; signature: 'DEMO-PIN' }
}

export type Level = 'ok' | 'warn' | 'danger'

export interface Alert {
  level: Level
  text: string
  explain?: string // bu səviyyədə qalsa nəyə səbəb ola bilər (həkim təsdiqləməlidir)
  research?: string // Elmi analiz üçün hazır sual
  source?: string // #8 B143: hədd haradan gəlir — "DEMO hədd" və ya "Həkim həddi v2"
}

/** PHQ-4 (PHQ-2 + GAD-2) — son 2 həftə; hər sual 0–3. Pulsuz istifadə olunan beynəlxalq skrininq; diaqnoz deyil. */
export interface PsychCheck {
  id: string
  memberId: string
  date: string
  answers: [number, number, number, number] // [maraq itkisi, kədər, narahatlıq, narahatlığı saxlaya bilməmək]
}

export type Plan = 'monthly' | 'yearly'

export interface Subscription {
  ownerFin: string // ailə hesabının sahibi
  plan: Plan
  start: string
  end: string
}

export interface HistoryEvent {
  date: string
  kind: 'fiziki' | 'psixoloji'
  level: Level
  text: string
}

/** Rəqəmsal psixoloq seansı — transkript saxlanılır; "shared" = pasiyent psixoloqla paylaşmağa razıdır */
export interface SessionMsg {
  role: 'user' | 'ai'
  text: string
  at: string
  voice?: boolean // səslə deyilib
  image?: string // şəklin təsviri (şəklin özü saxlanmır)
  nonverbal?: string[] // kamera: görünən davranışın neytral təsviri (kadr saxlanmır)
  explore?: Explore // koç: sahə üzrə real mənbələr
  evidence?: { question: string; claims: { text: string; refs: number[] }[]; articles: { n: number; title: string; year: number | null; level: string; quotes: string[]; pmid: string | null; doi: string | null; abstract: string; finding: string }[]; counts: { analyzed: number; unread?: number; withEvidence: number; rejectedQuotes: number } }
  crisis?: 'child' | 'self'
}

export interface SessionSummary {
  reason: string; familyContext?: string[]; history?: string[]; themes: string[]; strengths: string[]; concerns: string[]
  stepsAgreed: string[]; riskFlags: string[]; questionsForPsychologist: string[]
}

export interface Session {
  id: string
  ownerFin: string
  startedAt: string
  profile: string // məs. "Yeni valideyn, uşaq 8 aylıq"
  messages: SessionMsg[]
  summary?: SessionSummary
  shared: boolean
}

/** Həkim / psixoloq profili. Sıralamada pullu üstünlük YOXDUR (torpilsiz): yalnız ən yaxın boş vaxt və təsadüfi bərabər sıra. */
export interface WorkDay { day: number; from: string; to: string } // day: 1=B.e ... 7=Bazar
export interface Pro {
  id: string
  fin: string // peşəkarın öz FİN-i (öz profilini redaktə etmək üçün)
  kind: 'həkim' | 'psixoloq'
  name: string
  specialty: string // məs. LOR (qulaq-burun-boğaz), ailə psixoloqu
  license: string // lisenziya / diplom nömrəsi
  verified: boolean // lisenziya yoxlanılıb (hazırda demo: əl ilə)
  suspended?: boolean // #17 A248: admin dayandırıb — kataloqda görünmür
  hospital: string
  sector: 'dövlət' | 'özəl' // xəstəxana növü
  address: string
  hours: WorkDay[]
  modes: ('onlayn' | 'oflayn')[]
  price: number // AZN, bir görüş
  slotMin: number
  bio: string
  education: string
  works: Work[]
  avatar?: string // peşəkarın öz yüklədiyi şəkil (kiçildilmiş)
  languages: string[]
  demo?: boolean
  since?: number // işə başladığı il, özü bildirir
}

export interface Appointment {
  id: string
  proId: string
  patientFin: string
  date: string // YYYY-MM-DD
  time: string // HH:MM
  slotMin?: number // length when booked; missing in old records
  mode: 'onlayn' | 'oflayn'
  price: number
  status: 'ödənilib' | 'ləğv edilib'
  reason: string
  createdAt: string
}

export interface FamilyReport {
  id: string
  ownerFin: string
  createdAt: string
  members: string[] // kimlərin seansı daxil edildi
  overview: string
  dynamics: { text: string; refs: number[] }[]
  perMember: { label: string; note: string }[]
  strengths: string[]
  steps: string[]
  evidenceCounts?: { analyzed: number; unread?: number; withEvidence: number; rejectedQuotes: number }
  articles?: { n: number; title: string; year: number | null; level: string; quotes: string[]; pmid: string | null; doi: string | null; abstract: string; finding: string }[]
}

/** Peşəkarın işi (Instagram postu kimi). AI ilə yaradılmış şəkil QƏBUL EDİLMİR. */
export interface Work {
  title: string
  year: number
  link?: string
  image?: string // kiçildilmiş JPEG (data URL)
  caption?: string
  declaredReal?: boolean // "real işimdir, AI ilə yaradılmayıb, pasiyent razılığı var"
  postedAt?: string
}

/** Rəy: yalnız həmin mütəxəssisdə ödənilmiş və vaxtı keçmiş görüşü olan pasiyent yaza bilər, hər görüşə bir rəy */
export interface Review {
  id: string
  proId: string
  appointmentId: string
  patientFin: string
  stars: 1 | 2 | 3 | 4 | 5
  text: string
  date: string
  demo?: boolean
}

/** Real psixoloq/həkimin qərarı: assistentin qeydlərinə baxdıqdan sonra müalicə planı */
export interface CarePlan {
  id: string
  patientFin: string
  authorFin: string
  authorRole: 'psixoloq' | 'həkim'
  authorName?: string
  date: string
  methods: string[]
  frequency: string
  goals: string
  notes: string
  reviewedSessions: string[] // baxılmış seans id-ləri
}

/** Koç: sahə araşdırması — yalnız real mənbələr (Open Library, Google axtarışı ilə tapılmış səhifələr, axtarış linkləri) */
export interface Explore {
  field: string
  mustKnow: string[]
  weekPlan: { day: number; task: string }[]
  books: { title: string; author: string; year: number | null; access: string; url: string }[]
  opportunities: { title: string; url: string; domain: string }[]
  opportunitiesNote: string
  searchFailed?: boolean
  youtube: { label: string; url: string }[]
  google: { label: string; url: string }[]
  reflect: string[]
}

/** #5 B120 — ortaq ailə təqvimi (dializ seansı, görüş, analiz...). Yalnız icazəli üzvlərə görünür. */
export type CalKind = 'dializ' | 'görüş' | 'analiz' | 'dərman' | 'digər'
export interface CalEvent {
  id: string
  memberId: string
  date: string // YYYY-MM-DD
  time?: string // HH:MM
  title: string
  kind: CalKind
  by: string // əlavə edənin FİN-i
}

/** #5 B121 — ortaq ailə sənədləri: yalnız qeyd (fayl serverə qoşulandan sonra) */
export type DocKind = 'analiz' | 'epikriz' | 'resept' | 'sığorta' | 'digər'
export interface FamilyDoc {
  id: string
  memberId: string
  title: string
  kind: DocKind
  date: string
  note: string
  by: string
}

/** #5 B129 — admin plan ayarları. Qiymət yalnız sahibdən gəlir; null = təyin edilməyib (B128). */
/** #17 B253: append-only credential decision log */
export interface CredEvent { id: string; proId: string; from: string; to: string; reason: string; by: string; at: string }

/** #21: research opt-ins (member ids) and the configured small-cell threshold k (null = nothing released) */
export interface ResearchConfig { optedIn: string[]; k: number | null }

export interface PlanConfig {
  plan: Plan
  price: number | null
  active: boolean
  maxMembers: number
  updatedAt: string
}

/** #8 A095/B155 — pasiyentə xas hədlər: həkim layihə yazır, BAŞQA həkim təsdiqləyir (four-eyes). */
export interface LimitSet {
  id: string
  memberId: string
  version: number
  values: { gainWarnKg: number; gainDangerKg: number; sysHigh: number; sysLow: number; pulseHigh: number; pulseLow: number }
  note: string // səbəb / mənbə
  draftBy: string // həkim FİN
  draftAt: string
  status: 'draft' | 'active' | 'retired'
  approvedBy?: string
  approvedAt?: string
}
