import { expect, test } from '@playwright/test'

// Read-only smoke check of the LIVE site (external reviewers may open it at any time).
// It never logs in, never creates a PIN and never writes to production storage.
test('live site: landing renders without errors', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const res = await page.goto('/')
  expect(res?.status()).toBe(200)
  expect(res?.headers()['content-security-policy']).toContain("script-src 'self';")
  expect(res?.headers()['x-content-type-options']).toBe('nosniff')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.locator('footer')).toBeVisible()
  expect(errors).toEqual([])
})

test('live site: security headers also cover deep links and the API', async ({ request }) => {
  const deep = await request.get('/some/deep/path')
  expect(deep.status()).toBe(200)
  expect(deep.headers()['content-security-policy']).toContain("frame-ancestors 'none'")
  const api = await request.get('/api/ask') // GET is not a route: 404, nothing is written
  expect(api.status()).toBe(404)
  expect(api.headers()['x-content-type-options']).toBe('nosniff')
})

test('live site: login form is usable up to the PIN step', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await page.locator('#fin').fill('SYNSMK1') // synthetic, never a real FIN
  await page.getByRole('button', { name: 'Davam et' }).click()
  await expect(page.locator('.keypad')).toBeVisible() // stop here: no PIN, no backup write
})

test('live site: language switch works', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.evaluate(() => localStorage.removeItem('medasist.lang'))
  await page.reload()
  const toEn = page.getByRole('button', { name: /English/ })
  test.skip(await toEn.count() === 0, 'language switch not deployed yet')
  await toEn.click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
})
