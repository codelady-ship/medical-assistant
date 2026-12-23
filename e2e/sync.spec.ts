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

test('the person can keep the data of this device; an identical copy is not a conflict', async ({ page }) => {
  const f = newFin()
  await login(page, f)
  await expect(page.locator('.cloud')).toContainText('✓', { timeout: 15_000 })
  const notice = page.getByRole('alert').filter({ hasText: 'Serverdə başqa məlumat var' })
  const signIn = async () => {
    await page.reload()
    await page.locator('#fin').fill(f)
    await page.getByRole('button', { name: 'Davam et' }).click()
    await enterPin(page, '2580')
  }

  // this browser no longer knows the server copy, but the data is the same
  await page.evaluate(() => localStorage.removeItem('medasist.sync'))
  await signIn()
  await expect(page.locator('.cloud')).toContainText('✓', { timeout: 15_000 })
  await expect(notice).toHaveCount(0)

  // now the data here is different
  await page.evaluate((owner) => {
    localStorage.removeItem('medasist.sync')
    const db = JSON.parse(localStorage.getItem('medasist.v5')!)
    Object.assign(db.members[0], { name: 'Bu Cihaz (demo)', ownerFin: owner })
    localStorage.setItem('medasist.v5', JSON.stringify(db))
  }, f)
  await signIn()
  await expect(notice).toBeVisible({ timeout: 15_000 })
  await notice.getByRole('button', { name: 'Bu cihazdakı məlumatı saxla' }).click()
  await expect(notice.getByRole('button', { name: 'Ləğv et' })).toBeFocused()
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([])
  await notice.getByRole('button', { name: 'Ləğv et' }).click()
  await notice.getByRole('button', { name: 'Bu cihazdakı məlumatı saxla' }).click()
  await notice.getByRole('button', { name: 'Bəli, bu cihazdakını saxla' }).click()
  await expect(notice).toHaveCount(0)
  await expect(page.locator('.cloud')).toContainText('✓', { timeout: 15_000 })
  await expect(page.locator('.memberrow', { hasText: 'Bu Cihaz (demo)' })).toBeVisible()
})
