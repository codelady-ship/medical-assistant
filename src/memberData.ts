import { isDate } from './family/family'
import { fold } from './urgent'

/** Data-entry checks for the member page; `today` is YYYY-MM-DD. */
export const validBirthYear = (year: string, today: string) => /^\d{4}$/.test(year) && year >= '1900' && year <= today.slice(0, 4)

/** Medical history: a year, a year and month, or a full date; never in the future. */
export const validEventDate = (d: string, today: string) =>
  /^\d{4}(-\d{2}){0,2}$/.test(d) && isDate(d + '-01-01'.slice(d.length - 4)) && d >= '1900' && d <= today.slice(0, d.length)

export const hasMed = (meds: string[], name: string) => meds.some((m) => fold(m.trim()) === fold(name.trim()))
/** One entry only: an older list can hold the same medicine twice. */
export const removeMed = (meds: string[], index: number) => meds.filter((_, i) => i !== index)
