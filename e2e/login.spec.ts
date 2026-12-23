import { expect, test } from '@playwright/test'
import { enterPin, newFin } from './helpers'

// Prototype login (P001: FIN + PIN in the browser). Will be replaced by server-side verified
// login in issue #2 — these tests pin today's behaviour, they do not endorse FIN as authentication.
// Synthetic 7-character value accepted by the prototype's format check; not a real FIN. New in every run: the server keeps a copy.
const FIN = newFin()

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
})

test('rejects a malformed FIN', async ({ page }) => {
  await page.locator('#fin').fill('ABC')
  await page.getByRole('button', { name: 'Davam et' }).click()
  await expect(page.getByText('FİN kod 7 simvol olmalıdır', { exact: false })).toBeVisible()
})

test('PIN confirmation mismatch is refused', async ({ page }) => {
  await page.locator('#fin').fill(FIN)
  await page.getByRole('button', { name: 'Davam et' }).click()
  await enterPin(page, '1234')
  await enterPin(page, '4321')
  await expect(page.getByText('PIN-lər eyni deyil', { exact: false })).toBeVisible()
})

test('create PIN, log in, encrypted backup reaches the server, log out', async ({ page }) => {
  const bodies: string[] = []
  page.on('request', (r) => { if (r.url().includes('/api/backup/put')) bodies.push(r.postData() ?? '') })
  await page.locator('#fin').fill(FIN)
  await page.getByRole('button', { name: 'Davam et' }).click()
  await enterPin(page, '2580')
  await enterPin(page, '2580')
  await expect(page.getByRole('button', { name: 'Çıxış' })).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.cloud')).toContainText('✓', { timeout: 15_000 })
  expect(bodies.length).toBeGreaterThan(0)
  expect(bodies.join()).not.toContain(FIN)            // only a hash id and ciphertext leave the browser
  await page.getByRole('button', { name: 'Çıxış' }).click()
  await expect(page.locator('#fin')).toBeVisible()
})
