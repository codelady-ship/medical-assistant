export type Condition = 'dializ'

export interface Member {
  id: string
  fin: string // FİN kod — 7 simvol
  name: string
  birthYear?: number
  condition: Condition
  ownerFin: string // bu üzvü kim əlavə edib (ailə hesabı)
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
  ufLiters: number // çəkilən maye (litr)
  feelsBad: boolean
  note: string
}

export type Level = 'ok' | 'warn' | 'danger'

export interface Alert {
  level: Level
  text: string
}
