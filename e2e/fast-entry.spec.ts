import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { collectErrors, login } from './helpers'

// #67 session entry under 30 seconds. Synthetic demo patient "Nənə (demo)" (owner 7XYZ789) has earlier sessions.
test('copy last session, change three values, save: few steps, under 30 s; unchanged copy is refused', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, '7XYZ789')
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  const form = page.locator('.card', { has: page.getByRole('heading', { name: 'Bugünkü dializ nəticəsini yaz' }) })
  await expect(form).toBeVisible()
  const a11y = await new AxeBuilder({ page }).include('.card:has(.copylast)').withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(a11y.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([])

  // numeric keyboards on phones, "next" key between fields
  await expect(page.locator('#sysBefore')).toHaveAttribute('inputmode', 'numeric')
  await expect(page.locator('#weightBefore')).toHaveAttribute('inputmode', 'decimal')
  await expect(page.locator('#weightBefore')).toHaveAttribute('enterkeyhint', 'next')

  // an untouched copy cannot be saved
  await form.getByRole('button', { name: /Son seansın rəqəmlərini köçür/ }).click()
  await expect(page.locator('#weightBefore')).toBeFocused()
  await expect(page.locator('#weightBefore')).not.toHaveValue('')
  await form.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(form.getByRole('alert')).toContainText('son seansla tam eynidir')

  // the measured path: copy → type 3 values (Enter moves on) → save
  const steps: string[] = []
  const start = Date.now()
  await form.getByRole('button', { name: /Son seansın rəqəmlərini köçür/ }).click(); steps.push('copy')
  await page.locator('#weightBefore').fill('63.1'); steps.push('weightBefore')
  await page.keyboard.press('Enter')
  await expect(page.locator('#weightAfter')).toBeFocused()
  await page.locator('#weightAfter').fill('61.0'); steps.push('weightAfter')
  await page.keyboard.press('Enter')
  await page.locator('#sysBefore').fill('148'); steps.push('sysBefore')
  await form.getByRole('button', { name: 'Yadda saxla' }).click(); steps.push('save')
  await expect(form.getByRole('alert')).toHaveCount(0)
  await expect(page.locator('#weightBefore')).toHaveValue('') // form reset after a successful save
  const ms = Date.now() - start
  expect(steps.length).toBeLessThanOrEqual(5)
  expect(ms).toBeLessThan(30_000)
  test.info().annotations.push({ type: 'entry', description: `${steps.length} steps, ${ms} ms` })
  expect(errors).toEqual([])
})

test('Enter on the last field submits the form', async ({ page }) => {
  await login(page, '7XYZ789')
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  const form = page.locator('.card', { has: page.getByRole('heading', { name: 'Bugünkü dializ nəticəsini yaz' }) })
  await form.getByRole('button', { name: /Son seansın rəqəmlərini köçür/ }).click()
  await page.locator('#pulse').fill('81')
  await page.locator('#ufLiters').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#weightBefore')).toHaveValue('')
})
