import type { DialysisReading, Member } from './types'

/**
 * Mərhələ 1: məlumat yalnız bu brauzerdə (localStorage) saxlanır, demo məlumatı SİNTETİKDİR.
 * Mərhələ 2-də backend (Spring Boot + PostgreSQL) və FİN ilə təhlükəsiz giriş gələcək.
 */
const KEY = 'medasist.v1'

interface DB {
  members: Member[]
  readings: DialysisReading[]
}

export const isValidFin = (fin: string) => /^[0-9A-Z]{7}$/.test(fin)
export const normFin = (fin: string) => fin.trim().toUpperCase()
export const uid = () => Math.random().toString(36).slice(2, 10)

function seed(): DB {
  const m: Member = { id: 'demo1', fin: '5ABC123', name: 'Nənə (demo)', birthYear: 1950, condition: 'dializ', ownerFin: '7XYZ789' }
  const days = ['2026-11-24', '2026-11-26', '2026-11-28']
  const vals = [
    [62.1, 60.0, 150, 85, 130, 75, 78, 2.0],
    [62.6, 60.2, 160, 90, 135, 80, 82, 2.4],
    [64.0, 61.0, 185, 95, 140, 80, 96, 3.0],
  ]
  const readings = days.map((date, i) => {
    const [wb, wa, sb, db, sa, da, p, uf] = vals[i]
    return { id: 'r' + i, memberId: m.id, date, weightBefore: wb, weightAfter: wa, sysBefore: sb, diaBefore: db, sysAfter: sa, diaAfter: da, pulse: p, ufLiters: uf, feelsBad: i === 2, note: '' }
  })
  return { members: [m], readings }
}

export function load(): DB {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw)
  } catch { /* zədəli məlumat — yenidən başla */ }
  const db = seed()
  save(db)
  return db
}

export function save(db: DB) {
  localStorage.setItem(KEY, JSON.stringify(db))
}
