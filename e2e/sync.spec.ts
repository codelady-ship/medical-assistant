import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { enterPin, login, newFin } from './helpers'

// The server copy is never replaced by a device that does not know it. Synthetic values, a new FIN per test.
test('a new browser with the same PIN is asked first; another tab gets the change', async ({ page }) => {
  const f = newFin()
  await login(page, f)
  await expect(page.locator('.cloud')).toContainText('✓', { timeout: 15_000 })
  await login(page, f) // clears this browser and creates the same PIN again
  const notice = page.getByRole('alert').filter({ hasText: 'Serverdə başqa məlumat var' })
  await expect(notice).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.cloud')).toContainText('✕')
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([])
  await notice.getByRole('button', { name: 'Serverdəki məlumatı yüklə' }).click()
  await expect(notice).toHaveCount(0)
  await expect(page.locator('.cloud')).toContainText('✓')

  // a second tab of the same browser
  const other = await page.context().newPage()
  await other.emulateMedia({ reducedMotion: 'reduce' })
  await other.goto('/')
  await other.locator('#fin').fill(f)
  await other.getByRole('button', { name: 'Davam et' }).click()
  await expect(other.getByRole('button', { name: 'Serverdəki PIN ilə geri gətir' })).toBeVisible()
  await enterPin(other, '2580')
  await other.getByRole('button', { name: '+ Ailə üzvü əlavə et' }).click()
  await other.locator('#n').fill('Tab Demo')
  await other.locator('#f').fill(newFin())
  await other.locator('section', { has: other.getByRole('heading', { name: 'Ailə üzvü əlavə et' }) }).getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(page.locator('.memberrow', { hasText: 'Tab Demo' })).toBeVisible()
  await expect(other.locator('.cloud')).toContainText('✓', { timeout: 15_000 })
  await page.waitForTimeout(3000)
  await expect(page.getByRole('alert').filter({ hasText: 'Serverdə başqa məlumat var' })).toHaveCount(0)
})
