import { expect, it } from 'vitest'
import { hasMed, removeMed, validBirthYear, validEventDate } from './memberData'

const today = '2026-12-23'
it('birth year: four digits, 1900 to this year', () => {
  for (const y of ['1900', '1950', '2026']) expect(validBirthYear(y, today), y).toBe(true)
  for (const y of ['9999', '2027', '1899', '0000', '50']) expect(validBirthYear(y, today), y).toBe(false)
})
it('medical history date: a real past year, month or day', () => {
  for (const d of ['2019', '2025-03', '2026-12', '2024-02-29', today]) expect(validEventDate(d, today), d).toBe(true)
  for (const d of ['abc', '', '2025-13', '2025-3', '2025-02-31', '2027', '2027-01', '2026-12-24', '1025-03']) expect(validEventDate(d, today), d).toBe(false)
})
it('deletes one entry of a medicine listed twice, and recognises a duplicate', () => {
  expect(removeMed(['Aspirin', 'Varfarin', 'Aspirin'], 2)).toEqual(['Aspirin', 'Varfarin'])
  expect(hasMed(['Varfarin'], ' varfarin ')).toBe(true)
  expect(hasMed(['Varfarin'], 'Aspirin')).toBe(false)
})
