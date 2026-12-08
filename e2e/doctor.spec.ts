import { expect, test } from '@playwright/test'
import { collectErrors, login, switchUser } from './helpers'

// #9 — doctor workspace in the prototype: "my patients" and clinician notes (author-only edits).
test('opened patient appears in "my patients"; notes are added and only the author can edit', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, 'SYNDOC1', 'Həkim')
  await expect(page.getByRole('heading', { name: 'Mənim pasiyentlərim' })).toBeVisible()
  await expect(page.locator('.mypatients')).toContainText('Hələ pasiyent yoxdur')

  await page.locator('#pf').fill('5ABC123')
  await page.locator('section', { has: page.getByRole('heading', { name: 'Pasiyenti tap' }) }).getByRole('button', { name: 'Göstər' }).click()
  const notes = page.locator('.card.clinicalnotes')
  await notes.getByRole('button', { name: 'Qeydi əlavə et' }).click()
  await expect(notes.getByRole('alert')).toHaveText('Qeyd boş ola bilməz')
  await notes.getByLabel('Yeni qeyd').fill('Demo qeyd: vəziyyət sabitdir')
  await notes.getByRole('button', { name: 'Qeydi əlavə et' }).click()
  await expect(notes).toContainText('Demo qeyd: vəziyyət sabitdir')
  await notes.getByRole('button', { name: 'Düzəlt' }).click()
  await notes.getByLabel('Qeydi düzəlt').fill('Demo qeyd: düzəliş')
  await notes.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(notes).toContainText('düzəliş v1')

  await page.getByRole('button', { name: '← Geri' }).click()
  await expect(page.locator('.mypatients')).toContainText('Nənə (demo)')
  await expect(page.locator('.mypatients')).toContainText('1 xəbərdarlıq')

  // another doctor sees the note but cannot edit it
  await switchUser(page, 'SYNDOC2', 'Həkim')
  await page.locator('#pf').fill('5ABC123')
  await page.locator('section', { has: page.getByRole('heading', { name: 'Pasiyenti tap' }) }).getByRole('button', { name: 'Göstər' }).click()
  await expect(page.locator('.card.clinicalnotes')).toContainText('Demo qeyd: düzəliş')
  await expect(page.locator('.card.clinicalnotes').getByRole('button', { name: 'Düzəlt' })).toHaveCount(0)
  expect(errors).toEqual([])
})
