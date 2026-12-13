import { expect, test, type Page } from '@playwright/test'
import { collectErrors } from './helpers'

// #46 real microphone path with Chromium's fake audio device (a test tone).
test.use({ launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }, permissions: ['microphone'] })

/** Records every mic track the page opens, so the test can prove they are closed. `delayMs` simulates a slow permission prompt. */
async function instrument(page: Page, delayMs = 0) {
  await page.addInitScript((delay) => {
    const w = window as unknown as { __tracks: MediaStreamTrack[] }
    w.__tracks = []
    const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async (c) => {
      if (delay) await new Promise((r) => setTimeout(r, delay))
      const s = await orig(c)
      w.__tracks.push(...s.getTracks())
      return s
    }
  }, delayMs)
}
const trackStates = (page: Page) => page.evaluate(() => (window as unknown as { __tracks: MediaStreamTrack[] }).__tracks.map((t) => t.readyState))

async function open(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Menyu' }).getByRole('button', { name: '👶 Körpə ağlaması' }).click()
}

test('record → stop → decoded and analysed on device; mic closed; nothing uploaded', async ({ page }) => {
  const errors = collectErrors(page)
  await instrument(page)
  await open(page)
  const sent: string[] = []
  page.on('request', (r) => { if (!r.url().startsWith('http://localhost') && !/^GET https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(`${r.method()} ${r.url()}`)) sent.push(`${r.method()} ${r.url()}`) })
  await page.getByRole('button', { name: '🎙️ 10 saniyə yaz' }).click()
  await expect(page.getByText(/Yazılır… \d+ san/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Nəticəni göstər' })).toBeDisabled()
  await page.waitForTimeout(3000)
  await page.getByRole('button', { name: '⏹ Dayandır' }).click()
  await expect(page.locator('.cryheard')).toBeVisible({ timeout: 10_000 })
  // the recording was really decoded and analysed (not the decode-failure fallback)
  await expect(page.locator('.cryheard')).toHaveAttribute('data-audio', 'decoded')
  expect(await trackStates(page)).toEqual(['ended'])
  await expect(page.getByRole('button', { name: 'Nəticəni göstər' })).toBeEnabled()
  expect(sent).toEqual([])
  expect(errors).toEqual([])
})

test('leaving while recording closes the mic', async ({ page }) => {
  await instrument(page)
  await open(page)
  await page.getByRole('button', { name: '🎙️ 10 saniyə yaz' }).click()
  await expect(page.getByText(/Yazılır…/)).toBeVisible()
  await page.getByRole('button', { name: '← Geri' }).click()
  await expect.poll(() => trackStates(page)).toEqual(['ended'])
})

test('leaving while the permission prompt is pending: the late stream is closed at once', async ({ page }) => {
  await instrument(page, 1500)
  await open(page)
  await page.getByRole('button', { name: '🎙️ 10 saniyə yaz' }).click()
  await expect(page.getByRole('button', { name: '🎙️ 10 saniyə yaz' })).toBeDisabled() // no double start
  await page.getByRole('button', { name: '← Geri' }).click()
  await expect.poll(() => trackStates(page), { timeout: 5000 }).toEqual(['ended'])
})

test('an unanswered permission prompt never blocks the questions-only result', async ({ page }) => {
  await instrument(page, 1500)
  await open(page)
  await page.getByRole('button', { name: '🎙️ 10 saniyə yaz' }).click()
  await page.getByRole('button', { name: 'Nəticəni göstər' }).click()
  await expect(page.locator('.cryreasons > li').first().getByRole('heading')).toHaveText('🤱 Yaxınlıq, qucaq istəyi')
  await expect.poll(() => trackStates(page), { timeout: 5000 }).toEqual(['ended'])
})
