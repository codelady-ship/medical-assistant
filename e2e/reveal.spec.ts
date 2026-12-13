import { expect, test } from '@playwright/test'

test.describe('scroll reveal and icon layout', () => {
  test('landing cards slide in on scroll and end fully visible', async ({ page }) => {
    await page.goto('/')
    const step = page.locator('.steps .step').first()
    await expect(step).toHaveClass(/\brv\b/)
    await step.scrollIntoViewIfNeeded()
    await expect(step).toHaveClass(/\bis-in\b/)
    await expect.poll(() => step.evaluate((el) => getComputedStyle(el).opacity), { timeout: 3000 }).toBe('1')
    await page.locator('#login').scrollIntoViewIfNeeded()
    for (const el of await page.locator('.who article').all()) {
      await el.scrollIntoViewIfNeeded()
      await expect(el).toHaveClass(/\bis-in\b/)
    }
  })

  test('reduced motion: nothing is hidden or animated', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await expect(page.locator('.steps .step').first()).toBeVisible()
    expect(await page.locator('.rv').count()).toBe(0)
    expect(await page.locator('.steps .step').first().evaluate((el) => getComputedStyle(el).opacity)).toBe('1')
  })

  test('role icons sit beside their label and no word breaks mid-word', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await page.locator('#login').scrollIntoViewIfNeeded()
    for (const tab of await page.locator('.segment.roles [role="tab"]').all()) {
      const ico = await tab.locator('.rico').boundingBox()
      const label = tab.locator('.rlabel')
      const lb = await label.boundingBox()
      expect(ico && lb).toBeTruthy()
      // icon is to the left of the label, vertically overlapping it (not stacked above)
      expect(ico!.x + ico!.width).toBeLessThanOrEqual(lb!.x + 1)
      expect(ico!.y).toBeLessThan(lb!.y + lb!.height)
      // every word of the label fits on one line: no word wider than the label box gets split
      const broken = await label.evaluate((el) => {
        const r = document.createRange(); const text = el.textContent ?? ''
        let pos = 0
        for (const w of text.split(' ')) {
          const start = text.indexOf(w, pos); pos = start + w.length
          if (!w) continue
          r.setStart(el.firstChild!, start); r.setEnd(el.firstChild!, start + w.length)
          if (r.getClientRects().length > 1) return w
        }
        return ''
      })
      expect(broken).toBe('')
    }
    for (const card of await page.locator('.who article').all()) {
      const i = await card.locator('.wico').boundingBox()
      const h = await card.locator('h3').boundingBox()
      expect(i!.x + i!.width).toBeLessThanOrEqual(h!.x + 1)
    }
  })
})
