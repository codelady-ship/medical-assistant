import { expect, test } from '@playwright/test'
import { collectErrors, login, switchUser } from './helpers'

// several user switches per test (each derives keys from the PIN)
test.setTimeout(120_000)

// #17 — only verified specialists are listed; the admin verifies with a reason and the decision is logged.
// #21 — the researcher sees aggregate counts only, suppressed below the admin-configured k. Synthetic FINs only.

test('unverified specialist is hidden until the admin verifies; suspended disappears again', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, '7XYZ789')
  await page.getByRole('button', { name: /mütəxəssis|Həkim tap/i }).first().click()
  await expect(page.getByText('Dr. Aysel Məmmədova (demo)').first()).toBeVisible()
  await expect(page.getByText('Dr. Rauf Quliyev (demo)')).toHaveCount(0)

  await switchUser(page, 'SYNADM1', 'Admin (demo)')
  const row = page.getByRole('listitem', { name: 'Dr. Rauf Quliyev (demo)' })
  await expect(row).toContainText('yoxlamada')
  await row.getByRole('button', { name: 'Təsdiqlə' }).click()
  await expect(row.getByRole('alert')).toContainText('Səbəb yazın')
  await row.getByLabel('Səbəb: Dr. Rauf Quliyev (demo)').fill('Reyestrdə yoxlanıldı (demo)')
  await row.getByRole('button', { name: 'Təsdiqlə' }).click()
  await expect(row).toContainText('təsdiqli')
  await expect(page.getByRole('list', { name: 'Qərar jurnalı' })).toContainText('yoxlamada → təsdiqli — Reyestrdə yoxlanıldı (demo)')
  await expect(page.getByRole('table', { name: 'Klinikalar' })).toContainText('Demo Dializ Mərkəzi')

  await switchUser(page, '7XYZ789', 'Ailə / pasiyent', true)
  await page.getByRole('button', { name: /mütəxəssis|Həkim tap/i }).first().click()
  await expect(page.getByText('Dr. Rauf Quliyev (demo)').first()).toBeVisible()

  await switchUser(page, 'SYNADM1', 'Admin (demo)', true)
  await row.getByLabel('Səbəb: Dr. Rauf Quliyev (demo)').fill('Lisenziya dayandırılıb (demo)')
  await row.getByRole('button', { name: 'Dayandır' }).click()
  await expect(row).toContainText('dayandırılıb')
  await switchUser(page, '7XYZ789', 'Ailə / pasiyent', true)
  await page.getByRole('button', { name: /mütəxəssis|Həkim tap/i }).first().click()
  await expect(page.getByText('Dr. Rauf Quliyev (demo)')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a suspended doctor signs in but opens no patient data', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, '1DOC001', 'Həkim')
  await expect(page.getByRole('heading', { name: 'Pasiyenti tap' })).toBeVisible()
  await switchUser(page, 'SYNADM1', 'Admin (demo)')
  const row = page.getByRole('listitem', { name: 'Dr. Aysel Məmmədova (demo)' })
  await row.getByLabel('Səbəb: Dr. Aysel Məmmədova (demo)').fill('Yoxlama (demo)')
  await row.getByRole('button', { name: 'Dayandır' }).click()
  await expect(row).toContainText('dayandırılıb')
  await switchUser(page, '1DOC001', 'Həkim', true)
  await expect(page.getByText('Profiliniz dayandırılıb')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Pasiyenti tap' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Mənim pasiyentlərim' })).toHaveCount(0)
  await expect(page.locator('#psf')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('researcher: nothing without k; small groups suppressed; no names', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, '7XYZ789')
  await page.getByRole('checkbox', { name: 'Nənə (demo)' }).check()

  await switchUser(page, 'SYNRES1', 'Tədqiqatçı (demo)')
  await expect(page.getByRole('heading', { name: 'Tədqiqat paneli (aqreqat)' })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('təyin edilməyib')

  await switchUser(page, 'SYNADM1', 'Admin (demo)')
  await page.getByLabel('k həddi').fill('3')
  await page.getByRole('button', { name: 'k-nı saxla' }).click()

  await switchUser(page, 'SYNRES1', 'Tədqiqatçı (demo)', true)
  const table = page.getByRole('table', { name: 'Aqreqat' })
  await expect(table).toContainText('<3 (gizlədilib)')
  await expect(page.getByText('Cəmi: gizlədilib')).toBeVisible()
  await expect(page.locator('main')).not.toContainText('Nənə')
  await expect(page.locator('main')).not.toContainText('5ABC123')
  expect(errors).toEqual([])
})
