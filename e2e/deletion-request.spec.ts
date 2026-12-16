import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { collectErrors } from './helpers'

// #80 deletion request without signing in. The E2E server writes the notice to a local file. Synthetic values only.
const LINK = 'Məlumatlarınız: kim görür, harada saxlanır?'

test('send a deletion request from the landing page, with keyboard focus on the result', async ({ page }) => {
  const errors = collectErrors(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByRole('button', { name: LINK }).click()
  await expect(page.getByRole('heading', { level: 4, name: 'Silmə tələbi göndər' })).toBeVisible()
  await page.getByLabel('Nə silinsin?').selectOption({ label: 'Pilot hesabı' })
  await page.getByLabel('Cavab hansı e-poçta yazılsın?').fill('a@b') // the browser accepts it, the server does not
  await page.getByRole('button', { name: 'Tələbi göndər' }).click()
  await expect(page.getByRole('alert')).toHaveText('E-poçt ünvanını yoxlayın.')
  await expect(page.getByRole('alert')).toBeFocused()
  await page.getByLabel('Cavab hansı e-poçta yazılsın?').fill('demo@example.test')
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([])
  const body = page.waitForRequest('**/api/deletion/request')
  await page.getByRole('button', { name: 'Tələbi göndər' }).click()
  expect((await body).postDataJSON()).toEqual({ kind: 'pilot', email: 'demo@example.test' })
  const done = page.getByText(/Tələb qəbul olundu\. Nömrəsi: ST-[A-Z2-9]{8}/)
  await expect(done).toBeVisible()
  await expect(done).toBeFocused()
  expect(errors).toEqual([])
})

test('largest text: the form fits the screen; EN texts', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('medasist.size', '30'))
  await page.reload()
  await page.getByRole('button', { name: LINK }).click()
  await page.getByRole('button', { name: 'EN — English' }).click()
  await expect(page.getByRole('button', { name: 'Send the request' })).toBeVisible()
  for (const l of ['What should be deleted?', 'Which email should the answer go to?']) {
    const b = (await page.getByLabel(l).boundingBox())!
    expect(b.x).toBeGreaterThanOrEqual(0)
    expect(b.x + b.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
})

test('when the form is off, the page says so and shows no form', async ({ page }) => {
  await page.route('**/api/deletion/status', (r) => r.fulfill({ json: { enabled: false } }))
  await page.goto('/')
  await page.getByRole('button', { name: LINK }).click()
  await expect(page.getByText('Silmə tələbi forması bu saytda hazırda işləmir.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tələbi göndər' })).toHaveCount(0)
})
