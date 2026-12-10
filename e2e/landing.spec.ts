import { expect, test } from '@playwright/test'

test.describe('landing & hero', () => {
  test('loads without console errors and shows safe, honest copy', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Çətin anda')
    await expect(page.getByText('Klinik qərarı həkim verir')).toBeVisible()
    await expect(page.locator('a[href="tel:103"]').first()).toBeVisible()
    expect(errors).toEqual([])
  })

  test('hero video is scroll-scrubbed, not autoplayed', async ({ page, isMobile }) => {
    test.skip(isMobile, 'scroll scrubbing checked on desktop')
    await page.goto('/')
    const video = page.locator('video.hero-video')
    await expect(page.locator('section.hero--animated')).toBeVisible({ timeout: 15_000 })
    await page.waitForTimeout(500)
    const t0 = await video.evaluate((v: HTMLVideoElement) => v.currentTime)
    expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true)
    await page.mouse.wheel(0, 900)
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 5000 }).toBeGreaterThan(t0)
    expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true)
  })

  test('wide desktop: the top menu never covers the hero video and the whole frame is shown', async ({ page, isMobile }) => {
    test.skip(isMobile, 'desktop layout')
    await page.setViewportSize({ width: 1920, height: 900 })
    await page.goto('/')
    const video = page.locator('video.hero-video')
    await expect(page.locator('section.hero--animated')).toBeVisible({ timeout: 15_000 })
    for (const y of [0, 800, 1600]) {   // start, middle and end of the scroll-scrubbed hero
      await page.evaluate((top) => window.scrollTo(0, top), y)
      await page.waitForTimeout(300)
      const bar = await page.locator('header.topbar').boundingBox()
      const box = await video.boundingBox()
      expect(box!.y).toBeGreaterThanOrEqual(bar!.y + bar!.height - 1)
    }
    // 1920×(900−menu) is wider than the ≈2:1 video, so nothing may be cropped off the top
    expect(await video.evaluate((v) => getComputedStyle(v).objectFit)).toBe('contain')
  })

  test('prefers-reduced-motion: no animation, copy fully visible', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await page.waitForTimeout(1000)
    await expect(page.locator('section.hero')).toBeVisible()
    await expect(page.locator('section.hero--animated')).toHaveCount(0)
    await expect(page.locator('.hero-copy')).toHaveCSS('opacity', '1')
    await page.mouse.wheel(0, 900)
    await expect(page.locator('.hero-final')).toHaveCount(0)
  })

  test('keyboard: Tab reaches the CTA and Enter moves to login', async ({ page, isMobile }) => {
    test.skip(isMobile, 'keyboard path checked on desktop')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    const cta = page.locator('.hero-copy').getByRole('button', { name: 'Kömək al' })
    for (let i = 0; i < 15 && !(await cta.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab')
    await expect(cta).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('#fin')).toBeInViewport({ timeout: 5000 })
  })

  test('text size and contrast controls persist after reload', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Yazı ölçüsü və kontrast' }).click()
    const before = await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)
    await page.getByRole('button', { name: 'Yazı ölçüsü 3' }).click()
    await page.getByRole('button', { name: 'Güclü kontrast' }).click()
    const after = await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)
    expect(parseFloat(after)).toBeGreaterThan(parseFloat(before))
    await page.reload()
    await expect(page.locator('html')).toHaveClass(/contrast/)
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe(after)
  })

  test('no horizontal overflow on this viewport', async ({ page }) => {
    await page.goto('/')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(1)
  })
})
