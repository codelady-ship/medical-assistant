import type { DialysisReading, Member, Plan, PsychCheck, Subscription } from './types'

/**
 * Hələlik məlumat yalnız bu brauzerdə (localStorage) saxlanır, demo məlumatı SİNTETİKDİR.
 * Növbəti mərhələdə backend (Spring Boot + PostgreSQL) və FİN ilə təhlükəsiz giriş gələcək.
 */
const KEY = 'medasist.v2'

export interface DB {
  members: Member[]
  readings: DialysisReading[]
  psych: PsychCheck[]
  subs: Subscription[]
}

export const isValidFin = (fin: string) => /^[0-9A-Z]{7}$/.test(fin)
export const normFin = (fin: string) => fin.trim().toUpperCase()
export const uid = () => Math.random().toString(36).slice(2, 10)
export const today = () => new Date().toISOString().slice(0, 10)

/** Qiymətlər owner tərəfindən təyin olunacaq (null = "tezliklə") */
export const PRICES: Record<Plan, number | null> = { monthly: null, yearly: null }

export function addPlan(start: string, plan: Plan): string {
  const d = new Date(start)
  if (plan === 'monthly') d.setMonth(d.getMonth() + 1)
  else d.setFullYear(d.getFullYear() + 1)
  return d.toISOString().slice(0, 10)
}

export const activeSub = (db: DB, fin: string) =>
  db.subs.find((s) => s.ownerFin === fin && s.end >= today())

function seed(): DB {
  const m: Member = { id: 'demo1', fin: '5ABC123', name: 'Nənə (demo)', birthYear: 1950, condition: 'dializ', ownerFin: '7XYZ789' }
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
  }))
  const psych: PsychCheck[] = [
    { id: 'p1', memberId: m.id, date: '2026-11-12', answers: [1, 1, 2, 1] },
    { id: 'p2', memberId: m.id, date: '2026-11-28', answers: [2, 2, 1, 1] },
  ]
  return { members: [m], readings, psych, subs: [] }
}

export function load(): DB {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const d = JSON.parse(raw)
      return { members: d.members ?? [], readings: d.readings ?? [], psych: d.psych ?? [], subs: d.subs ?? [] }
    }
  } catch { /* zədəli məlumat — yenidən başla */ }
  const db = seed()
  save(db)
  return db
}

export function save(db: DB) {
  localStorage.setItem(KEY, JSON.stringify(db))
}
