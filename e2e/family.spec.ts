import { expect, test } from '@playwright/test'
import { collectErrors, login } from './helpers'

// #5 — family hub (profile switching, alerts, shared calendar and documents) and admin plans.
// All FINs are synthetic; 7XYZ789 owns the demo member, 3QZD456 is the demo member's listed contact.
const DEMO_OWNER = '7XYZ789'

test('family hub: profiles, alert history, calendar and document entries', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, DEMO_OWNER)
  await page.getByRole('button', { name: /Ailə paneli/ }).click()
  await expect(page.getByRole('heading', { name: 'Ailə paneli' })).toBeVisible()

  const profiles = page.getByRole('group', { name: 'Profil seçimi' })
  await profiles.getByRole('button', { name: 'Nənə (demo)' }).click()
  await expect(profiles.getByRole('button', { name: 'Nənə (demo)' })).toHaveAttribute('aria-pressed', 'true')

  // B119: the earlier danger notice is listed as already read
  await expect(page.locator('.hub-alerts')).toContainText('Təcili')
  await expect(page.locator('.hub-alerts')).toContainText('oxunub')

  // B120: validation, then a valid event appears
  const cal = page.locator('.hub-calendar')
  await cal.getByRole('button', { name: 'Təqvimə əlavə et' }).click()
  await expect(cal.getByRole('alert')).toContainText('Başlıq yazın')
  await cal.getByLabel('Başlıq', { exact: true }).fill('Analiz vermək (test)')
  await cal.getByLabel('Saat', { exact: true }).fill('08:15')
  await cal.getByRole('button', { name: 'Təqvimə əlavə et' }).click()
  await expect(cal.locator('ul').first()).toContainText('Analiz vermək (test)')
  await cal.getByRole('button', { name: 'Sil: Analiz vermək (test)' }).click()
  await expect(cal).not.toContainText('Analiz vermək (test)')

  // B121: document note
  const docs = page.locator('.hub-docs')
  await expect(docs).toContainText('Aylıq analiz nəticəsi (demo)')
  await docs.getByLabel('Ad', { exact: true }).fill('Epikriz (test)')
  await docs.getByLabel(/^Növ/).selectOption('epikriz')
  await docs.getByRole('button', { name: 'Sənədi əlavə et' }).click()
  await expect(docs.locator('ul').first()).toContainText('Epikriz (test)')

  // saved in the local store (a reload logs out by design: keys live only in memory)
  const docsSaved = await page.evaluate(() => JSON.parse(localStorage.getItem('medasist.v5') || '{}').docs.map((d: { title: string }) => d.title))
  expect(docsSaved).toContain('Epikriz (test)')
  expect(errors).toEqual([])
})

test('family hub hides members the user is not authorized for', async ({ page }) => {
  await login(page, 'SYNF001')
  await page.getByRole('button', { name: /Ailə paneli/ }).click()
  await expect(page.getByRole('group', { name: 'Profil seçimi' }).getByRole('button')).toHaveCount(1) // only "Hamısı"
  await expect(page.locator('.familyhub')).not.toContainText('Nənə (demo)')
})

test('admin: plan price left empty is shown as not set, never invented', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, 'SYNADM1', 'Admin (demo)')
  await expect(page.getByRole('heading', { name: 'Admin: abunə planları' })).toBeVisible()
  const yearly = page.getByLabel('İllik ailə abunəsi qiyməti')
  await expect(yearly).toHaveValue('100')
  await page.getByLabel('Aylıq ailə abunəsi maksimum üzv').fill('0')
  await page.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(page.getByRole('alert')).toContainText('Üzv sayı 1–20')
  await page.getByLabel('Aylıq ailə abunəsi maksimum üzv').fill('6')
  await yearly.fill('')
  await page.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(page.getByRole('status')).toHaveText('Saxlanıldı.')

  // the family plans screen in the same browser reads the admin config
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('medasist.v5') || '{}').planConfig)
  expect(stored.find((p: { plan: string }) => p.plan === 'yearly').price).toBeNull()
  expect(errors).toEqual([])
})
