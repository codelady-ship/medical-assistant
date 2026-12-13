import { expect, test, type Page } from '@playwright/test'
import { collectErrors } from './helpers'

// #46 real microphone path with Chromium's fake audio device (a test tone): record → stop → analysed on device.
test.use({ launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }, permissions: ['microphone'] })

function watchUploads(page: Page) {
  const sent: string[] = []
  page.on('request', (r) => { if (r.method() !== 'GET' || !r.url().startsWith('http://localhost')) sent.push(`${r.method()} ${r.url()}`) })
  return sent
}

test('record → stop → analysed on device, nothing uploaded', async ({ page }) => {
  const errors = collectErrors(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Menyu' }).getByRole('button', { name: '👶 Körpə ağlaması' }).click()
  const sent = watchUploads(page)
  await page.getByRole('button', { name: '🎙️ 10 saniyə yaz' }).click()
  await expect(page.getByText(/Yazılır… \d+ san/)).toBeVisible()
  await page.waitForTimeout(3000)
  await page.getByRole('button', { name: '⏹ Dayandır' }).click()
  await expect(page.locator('.cryheard')).toBeVisible({ timeout: 10_000 })
  expect(sent).toEqual([])
  expect(errors).toEqual([])
})
