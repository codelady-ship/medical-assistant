import { expect, test, type Page } from '@playwright/test'
import { collectErrors, login, switchUser } from './helpers'

// #8 — patient-specific limits: drafted by one doctor, approved by another (four-eyes), versioned,
// and every alert names where its limit came from. Synthetic FINs only.
async function openDemoPatient(page: Page) {
  await page.locator('#pf').fill('5ABC123')
  await page.locator('section', { has: page.getByRole('heading', { name: 'Pasiyenti tap' }) }).getByRole('button', { name: 'Göstər' }).click()
  await expect(page.getByRole('heading', { name: 'Pasiyentə xas hədlər' })).toBeVisible()
}

test('doctor drafts limits, cannot self-approve; a second doctor approves; alerts show the version', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, 'SYNDOC1', 'Həkim')
  await openDemoPatient(page)
  const card = page.locator('.card.thresholds')
  await expect(card).toContainText('DEMO hədd')
  await expect(page.locator('.alertbox').filter({ hasText: 'Son vəziyyət' })).toContainText('DEMO hədd')

  // validation: order and reason
  await card.getByLabel('Yuxarı təzyiq — aşağı həddi (mmHg)').fill('200')
  await card.getByRole('button', { name: 'Layihəni saxla' }).click()
  await expect(card.getByRole('alert')).toContainText('Aşağı hədd yüksək həddən kiçik')
  await expect(card.getByRole('alert')).toContainText('Səbəbi')

  await card.getByLabel('Yuxarı təzyiq — aşağı həddi (mmHg)').fill('90')
  await card.getByLabel('Yuxarı təzyiq — yüksək həddi (mmHg)').fill('190')
  await card.getByLabel('Səbəb / mənbə').fill('Nefroloq qərarı (demo)')
  await card.getByRole('button', { name: 'Layihəni saxla' }).click()
  await expect(card.getByRole('status')).toContainText('v1')

  await card.getByRole('button', { name: 'Layihəni təsdiqlə (v1)' }).click()
  await expect(card.getByRole('alert')).toContainText('başqa həkim təsdiqləməlidir')
  await expect(card).toContainText('DEMO hədd')

  await switchUser(page, 'SYNDOC2', 'Həkim')
  await openDemoPatient(page)
  await page.locator('.card.thresholds').getByRole('button', { name: 'Layihəni təsdiqlə (v1)' }).click()
  await expect(page.locator('.card.thresholds')).toContainText('Həkim həddi v1')
  // the latest demo session (185 mmHg) is now below the approved 190 limit for BP
  await expect(page.locator('.alertbox').filter({ hasText: 'Son vəziyyət' })).toContainText('Həkim həddi v1')
  await expect(page.locator('.alertbox').filter({ hasText: 'Son vəziyyət' })).not.toContainText('Təzyiq yüksəkdir')
  expect(errors).toEqual([])
})

test('doctor acknowledges a patient alert', async ({ page }) => {
  await login(page, 'SYNDOC1', 'Həkim')
  await openDemoPatient(page)
  const box = page.locator('.card.doctoralerts')
  await expect(box).toContainText('Təcili')
  await box.getByRole('button', { name: 'Qəbul etdim' }).click()
  await expect(box).toContainText('qəbul etdiniz')
})
