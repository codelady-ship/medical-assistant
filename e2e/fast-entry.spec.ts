import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { collectErrors, login } from './helpers'

// #67 session entry under 30 seconds. Synthetic demo patient "Nənə (demo)" (owner 7XYZ789); latest seeded
// session 2026-11-28 (64/61, 185/95 → 140/80, pulse 96).
const formOf = (page: import('@playwright/test').Page) =>
  page.locator('.card', { has: page.getByRole('heading', { name: 'Bugünkü dializ nəticəsini yaz' }) })

test('copy fills empty fields; untouched copied values need an explicit confirmation listing them; under 30 s', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, '7XYZ789')
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  const form = formOf(page)

  // numeric keyboards on phones, "next" key between fields
  await expect(page.locator('#sysBefore')).toHaveAttribute('inputmode', 'numeric')
  await expect(page.locator('#weightBefore')).toHaveAttribute('inputmode', 'decimal')
  await expect(page.locator('#weightBefore')).toHaveAttribute('enterkeyhint', 'next')

  // a typed value is never overwritten by the copy
  await page.locator('#weightBefore').fill('63,1')
  const steps: string[] = []
  const start = Date.now()
  await form.getByRole('button', { name: /son seansın rəqəmlərini köçür/ }).click(); steps.push('copy')
  await expect(page.locator('#weightBefore')).toHaveValue('63,1')
  await expect(page.locator('#sysBefore')).toHaveValue('185')
  await expect(page.locator('#sysBefore')).toHaveAttribute('aria-describedby', 'copyhint')
  await expect(page.locator('#copyhint')).toContainText('2026-11-28 seansından köçürülüb')
  const a11y = await new AxeBuilder({ page }).include('.card:has(.copylast)').withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(a11y.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([])

  // edit two values; Enter moves on; edited fields lose the copied mark
  await page.locator('#weightAfter').fill('61,0'); steps.push('weightAfter')
  await page.keyboard.press('Enter')
  await expect(page.locator('#sysBefore')).toBeFocused()
  await page.locator('#sysBefore').fill('148'); steps.push('sysBefore')
  await expect(page.locator('#sysBefore')).not.toHaveAttribute('aria-describedby', 'copyhint')

  // first save asks: the untouched copied values are listed, nothing saved yet
  await form.getByRole('button', { name: 'Yadda saxla' }).click(); steps.push('save')
  const confirm = form.locator('.copyconfirm')
  await expect(confirm).toContainText('köçürülüb və dəyişdirilməyib')
  await expect(confirm).toContainText('Təzyiq əvvəl — aşağı')
  await expect(confirm).toContainText('Nəbz')
  await expect(confirm).not.toContainText('Təzyiq əvvəl — yuxarı')
  await expect(page.locator('#sysBefore')).toHaveValue('148')
  await form.getByRole('button', { name: /Bəli, bugünkü seansda da belədir/ }).click(); steps.push('confirm')
  await expect(page.locator('#weightBefore')).toHaveValue('') // saved and reset
  await expect(form.locator('.copyconfirm')).toHaveCount(0)
  const ms = Date.now() - start
  expect(steps.length).toBeLessThanOrEqual(6)
  expect(ms).toBeLessThan(30_000)
  test.info().annotations.push({ type: 'entry', description: `${steps.length} steps, ${ms} ms` })
  expect(errors).toEqual([])
})

test('hand-typed values identical to the last session save without any block; Enter on the last field goes to "feels unwell"', async ({ page }) => {
  await login(page, '7XYZ789')
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  const form = formOf(page)
  const same: Record<string, string> = { weightBefore: '64', weightAfter: '61', sysBefore: '185', diaBefore: '95', sysAfter: '140', diaAfter: '80', pulse: '96' }
  for (const [id, v] of Object.entries(same)) await page.locator('#' + id).fill(v)
  await page.locator('#ufLiters').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#fb')).toBeFocused()
  await expect(page.locator('#weightBefore')).toHaveValue('64') // Enter did not submit
  await form.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(form.locator('.copyconfirm')).toHaveCount(0)
  await expect(page.locator('#weightBefore')).toHaveValue('')
})

test('copied marks survive a reload (draft), so the confirmation still applies', async ({ page }) => {
  await login(page, '7XYZ789')
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  await formOf(page).getByRole('button', { name: /son seansın rəqəmlərini köçür/ }).click()
  await page.locator('#pulse').fill('82')
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('medasist.draft.'))!)!))
  expect(stored.copied).toContain('sysBefore')
  expect(stored.copied).not.toContain('pulse')
})
