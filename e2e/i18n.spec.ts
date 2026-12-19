import { expect, test } from '@playwright/test'

test('AZ device opens in AZ; switching to EN translates the shell, sets <html lang> and persists', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('lang', 'az')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Çətin anda')

  await page.getByRole('button', { name: /English/ }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('In hard moments')
  await expect(page.getByText('Clinical decisions are made by your doctor.')).toBeVisible()
  await expect(page.getByText('does not diagnose', { exact: false })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Who we help' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible()
  await expect(page.getByRole('tab', { name: /Family \/ patient/ })).toBeVisible()

  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await page.getByRole('button', { name: /Azərbaycanca/ }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Çətin anda')
})

test.describe('device set to English', () => {
  test.use({ locale: 'en-US' })
  test('opens in English; a language the user picks wins on the next visit', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('In hard moments')
    await page.getByRole('button', { name: /Azərbaycanca/ }).click()
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('lang', 'az')
  })
})

test('EN mode has no untranslated shell strings', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('medasist.langChoice', 'en'))
  await page.reload()
  const shell = await page.locator('header, .hero-copy, #kime, #nece, footer, .landing-login h2, .landing-login label').allInnerTexts()
  // Azerbaijani-only letters must not appear in the translated shell (the AZ language button excepted).
  const text = shell.join(' ').replace('Azərbaycanca', '')
  expect(text).not.toMatch(/[əğıöüşçƏĞİÖÜŞÇ]/)
})
