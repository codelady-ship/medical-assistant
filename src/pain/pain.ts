import { isUrgent } from '../urgent'

/**
 * Pain notes: where it hurts, shown on a body picture, for a patient who cannot explain it to the doctor. A relative or an
 * allowed nurse can fill it in. It passes on what was said or seen: no diagnosis, no score, no advice about treatment.
 */
export type Side = 'R' | 'L' // the patient's own right and left
export type Part = 'head' | 'neck' | 'chest' | 'upper' | 'lower' | 'shoulder' | 'arm' | 'hand' | 'thigh' | 'knee' | 'leg' | 'foot'
export interface Place { view: 'front' | 'back'; part: Part; side?: Side }
export type Level = 1 | 2 | 3 | 4
/** 'cannot' = the patient could not say; null = nobody answered. The doctor must be able to tell them apart. */
export type Strength = Level | 'cannot' | null
export type Feel = 'sharp' | 'burning' | 'pressing' | 'throbbing' | 'cramping'
export type Sign = 'face' | 'moan' | 'holds' | 'restless'
export type Author = 'self' | 'relative' | 'nurse'
export interface PainReport {
  id: string; memberId: string; byFin: string; by: Author
  byName?: string // which relative or nurse, as it was at that time
  at: string // local time, YYYY-MM-DDTHH:MM
  places: string[]; level: Strength
  feels: Feel[]; signs: Sign[]; note: string
  wrong?: string // when the author marked it as a mistake; it stays visible
}
export type PainInput = Pick<PainReport, 'memberId' | 'byFin' | 'by' | 'byName' | 'places' | 'level' | 'feels' | 'signs' | 'note'>

const PAIRED: Part[] = ['shoulder', 'arm', 'hand', 'thigh', 'knee', 'leg', 'foot']
const PARTS: Part[] = ['head', 'neck', 'chest', 'upper', 'lower', ...PAIRED]
export const key = (p: Place) => [p.view, p.part, p.side].filter(Boolean).join(':')
export const placesOf = (view: Place['view']): Place[] =>
  PARTS.flatMap((part): Place[] => (PAIRED.includes(part) ? [{ view, part, side: 'R' }, { view, part, side: 'L' }] : [{ view, part }]))
const KNOWN = new Map([...placesOf('front'), ...placesOf('back')].map((p) => [key(p), p]))
export const place = (k: string) => KNOWN.get(k)

/** Errs on the side of the warning, like src/urgent.ts (waiting for clinical approval): strongest pain, chest, or urgent words. */
export const needsHelpNow = (x: Pick<PainInput, 'places' | 'level' | 'note'>) => x.level === 4 || x.places.includes('front:chest') || isUrgent(x.note)

/** Null when nothing says where it hurts and nothing was observed: an empty note would only mislead. */
export function addPain(list: PainReport[], x: PainInput, id: string, at: string): PainReport[] | null {
  const places = [...new Set(x.places)].filter((k) => KNOWN.has(k))
  if (!places.length && !x.signs.length) return null
  return [...list, { ...x, places, note: x.note.trim().slice(0, 300), id, at }]
}
/** Only the author, once; nothing is erased. */
export const markWrong = (list: PainReport[], id: string, fin: string, at: string) =>
  list.map((r) => (r.id === id && r.byFin === fin && !r.wrong ? { ...r, wrong: at } : r))
export const painOf = (list: PainReport[], memberId: string) => list.filter((r) => r.memberId === memberId).reverse().sort((a, b) => b.at.localeCompare(a.at))
