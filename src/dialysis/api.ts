// Client for the core API dialysis endpoints (#6). The live demo still uses the browser store:
// these calls need verified login (#2) and a deployed backend. Mapping is tested now so the
// switch is a configuration change, not new code.
import type { DialysisReading } from '../types'

export interface ApiSession {
  id: string; patientId: string; date: string; startedAt?: string | null
  preWeightKg: number; postWeightKg: number; weightChangeKg?: number | null
  preSystolic?: number | null; preDiastolic?: number | null; postSystolic?: number | null; postDiastolic?: number | null
  prePulse?: number | null; postPulse?: number | null; measuredFluidRemovalMl?: number | null; durationMin?: number | null
  symptoms: string[]; notes?: string | null; source: 'CLINIC' | 'PATIENT' | 'DEVICE' | 'CENTRE'
  verification: 'UNVERIFIED' | 'CLINICIAN_CONFIRMED' | 'SOURCE_VERIFIED'; version: number
}

const FEELS_BAD = 'feels-unwell'

export function fromApi(s: ApiSession): DialysisReading {
  return {
    id: s.id, memberId: s.patientId, date: s.date,
    weightBefore: s.preWeightKg, weightAfter: s.postWeightKg,
    sysBefore: s.preSystolic ?? NaN, diaBefore: s.preDiastolic ?? NaN,
    sysAfter: s.postSystolic ?? NaN, diaAfter: s.postDiastolic ?? NaN,
    pulse: s.prePulse ?? s.postPulse ?? NaN,
    // Only a measured value; never derived from weightChangeKg (B136).
    ufLiters: s.measuredFluidRemovalMl == null ? undefined : s.measuredFluidRemovalMl / 1000,
    feelsBad: s.symptoms.includes(FEELS_BAD), note: s.notes ?? '',
    source: s.source, verification: s.verification,
  }
}

export function toApi(r: DialysisReading) {
  return {
    date: r.date, preWeightKg: r.weightBefore, postWeightKg: r.weightAfter,
    preSystolic: r.sysBefore, preDiastolic: r.diaBefore, postSystolic: r.sysAfter, postDiastolic: r.diaAfter,
    prePulse: r.pulse,
    measuredFluidRemovalMl: r.ufLiters === undefined ? undefined : Math.round(r.ufLiters * 1000),
    symptoms: r.feelsBad ? [FEELS_BAD] : [],
    notes: r.note || undefined,
  }
}

export class CoreApi {
  private base: string
  private token: () => string | null
  private f: typeof fetch

  // Wrapped: browsers throw "Illegal invocation" when window.fetch is called as a method of another object.
  constructor(base: string, token: () => string | null, f: typeof fetch = (...a) => fetch(...a)) {
    this.base = base
    this.token = token
    this.f = f
  }

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = this.token()
    if (!token) throw new Error('not-signed-in')
    const res = await this.f(this.base + path, {
      ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...init.headers },
    })
    if (!res.ok) {
      const p = await res.json().catch(() => ({}))
      throw Object.assign(new Error(p.detail ?? `HTTP ${res.status}`), { status: res.status })
    }
    return res.json() as Promise<T>
  }

  async sessions(patientId: string, from?: string, to?: string): Promise<DialysisReading[]> {
    const q = new URLSearchParams()
    if (from) q.set('from', from)
    if (to) q.set('to', to)
    const qs = q.toString() ? '?' + q : ''
    const list = await this.call<ApiSession[]>(`/api/v1/patients/${encodeURIComponent(patientId)}/dialysis-sessions${qs}`)
    return list.map(fromApi)
  }

  async addSession(patientId: string, r: DialysisReading): Promise<DialysisReading> {
    return fromApi(await this.call<ApiSession>(`/api/v1/patients/${encodeURIComponent(patientId)}/dialysis-sessions`,
      { method: 'POST', body: JSON.stringify(toApi(r)) }))
  }
}
