import { expect, test } from '@playwright/test'
import { collectErrors, login } from './helpers'

// #7 — dialysis UI: trends, missing data, review status, comparison, chat entry, mobile.
// The demo member "Nənə (demo)" belongs to the synthetic owner FIN 7XYZ789 (src/store.ts seed).
const DEMO_OWNER = '7XYZ789'

async function openDemoMember(page: import('@playwright/test').Page) {
  await login(page, DEMO_OWNER)
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  await expect(page.getByRole('heading', { name: 'Trendlər' })).toBeVisible()
}

test('trend chart shows missing data, review status and a table fallback', async ({ page }) => {
  const errors = collectErrors(page)
  await openDemoMember(page)
  const trends = page.locator('.card.trends')
  const chart = trends.getByRole('img', { name: /Çəki \(kq\)/ })
  await expect(chart).toBeVisible()
  // 2026-11-10 → 2026-11-24 has no sessions: shown as a gap, not joined silently
  await expect(trends.locator('.trend-gap')).toHaveCount(1)
  await expect(trends.locator('.trend-gap text')).toContainText('məlumat yoxdur')
  // review status: seeded clinic-confirmed sessions are filled, patient entries hollow
  await expect(chart.locator('circle[data-reviewed="true"]')).toHaveCount(6)   // 3 sessions × 2 series
  await expect(chart.locator('circle[data-reviewed="false"]')).toHaveCount(4)
  await expect(trends.locator('.trend-legend')).toContainText('hələ yoxlanmayıb')
  // switch metric (keyboard reachable buttons with aria-pressed)
  const bp = trends.getByRole('button', { name: 'Təzyiq dializdən əvvəl' })
  await bp.focus()
  await page.keyboard.press('Enter')
  await expect(bp).toHaveAttribute('aria-pressed', 'true')
  await expect(trends.getByRole('img', { name: /Təzyiq dializdən əvvəl \(mmHg\)/ })).toBeVisible()
  // data table for screen readers / keyboard users
  await trends.getByText('Cədvəl kimi göstər').click()
  await expect(trends.locator('details table tbody tr')).toHaveCount(5)
  expect(errors).toEqual([])
})

test('comparison table shows the change since the previous session without judging it', async ({ page }) => {
  await openDemoMember(page)
  const row = page.locator('table.changes tr', { hasText: 'Təzyiq dializdən əvvəl — yuxarı' })
  // seed: 160 → 185
  await expect(row.locator('td').nth(0)).toHaveText('185')
  await expect(row.locator('td').nth(1)).toHaveText('160')
  await expect(row.locator('td').nth(2)).toHaveText('+25')
  await expect(page.getByText('normal olub-olmadığını həkim qiymətləndirir')).toBeVisible()
})

test('measured fluid is optional and weight change is never called fluid removal', async ({ page }) => {
  const errors = collectErrors(page)
  await openDemoMember(page)
  const form = page.locator('.card', { has: page.getByRole('heading', { name: 'Bugünkü dializ nəticəsini yaz' }) })
  const values: Record<string, string> = { weightBefore: '63,5', weightAfter: '61', sysBefore: '150', diaBefore: '85', sysAfter: '130', diaAfter: '75', pulse: '78' }
  for (const [id, v] of Object.entries(values)) await page.locator('#' + id).fill(v)
  await expect(form.getByText('Çəki fərqi: 2.5 kq — bu, ölçülmüş maye çəkilməsi deyil.')).toBeVisible()
  // server-mirrored validation: systolic must be above diastolic
  await page.locator('#sysAfter').fill('70')
  await form.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(form.getByRole('alert')).toContainText('yuxarı rəqəmi aşağı rəqəmdən böyük')
  await page.locator('#sysAfter').fill('130')
  await form.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(form.getByRole('alert')).toHaveCount(0)
  const newest = page.locator('h3', { hasText: 'Tarixçə' }).locator('xpath=following-sibling::div[1]//tbody/tr[1]')
  await expect(newest).toContainText('2.5 kq')
  await expect(newest.locator('td').nth(6)).toHaveText('—')       // measured fluid not entered → not invented
  await expect(newest.locator('td').nth(7)).toHaveText('yox')     // not reviewed
  expect(errors).toEqual([])
})

test('fluid that is not a number is refused at its field; a session typed again raises no false weight alarm', async ({ page }) => {
  await openDemoMember(page)
  const form = page.locator('.card', { has: page.getByRole('heading', { name: 'Bugünkü dializ nəticəsini yaz' }) })
  const enter = async (weightAfter: string, uf: string) => {
    const values: Record<string, string> = { weightBefore: '63', weightAfter, sysBefore: '150', diaBefore: '85', sysAfter: '130', diaAfter: '75', pulse: '78', ufLiters: uf }
    for (const [id, v] of Object.entries(values)) await page.locator('#' + id).fill(v)
    await form.getByRole('button', { name: 'Yadda saxla' }).click()
  }
  await enter('59', '2 L')
  await expect(page.locator('#uf-err')).toContainText('yalnız rəqəmlə')
  await expect(page.locator('#ufLiters')).toBeFocused()
  await page.locator('#ufLiters').fill('2')
  await expect(page.locator('#uf-err')).toHaveCount(0)
  await form.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(page.locator('#weightBefore')).toHaveValue('')
  await enter('61', '')
  await expect(page.locator('#weightBefore')).toHaveValue('')
  // seed: 61 kg after the session before; 63 - 59 (the first version of today) would be a false danger
  const newest = page.locator('h3', { hasText: 'Tarixçə' }).locator('xpath=following-sibling::div[1]//tbody/tr[1]')
  await expect(newest).toContainText('63 / 61')
  await expect(newest.locator('.badge')).toHaveClass('badge ok')
  await expect(page.locator('.alertbox.danger')).toHaveCount(0)
})

test('a session needs a date; the message goes away after the correction', async ({ page }) => {
  await openDemoMember(page)
  await page.locator('#d').fill('')
  const chat = page.locator('.chatentry')
  await chat.locator('#chatmsg').fill('Çəki əvvəl 63 sonra 61; təzyiq əvvəl 200/110 sonra 130/80; nəbz 76')
  await chat.getByRole('button', { name: 'Oxu' }).click()
  await chat.getByRole('button', { name: 'Təsdiq et və saxla' }).click()
  await expect(chat.getByRole('alert')).toContainText('Tarixi düzgün yazın')
  // the message goes away when the entry is corrected
  await page.locator('#d').fill('2026-12-01')
  await expect(chat.getByRole('alert')).toHaveCount(0)
})

test('chat entry: preview, missing fields block saving, confirm saves, edit fills the form', async ({ page }) => {
  await openDemoMember(page)
  const chat = page.locator('.chatentry')
  await chat.locator('#chatmsg').fill('nəbz 80')
  await chat.getByRole('button', { name: 'Oxu' }).click()
  await expect(chat.getByRole('alert')).toContainText('Çatışmayan')
  await expect(chat.getByRole('button', { name: 'Təsdiq et və saxla' })).toBeDisabled()
  await expect(chat.getByText('AI deyil')).toBeVisible()

  await chat.locator('#chatmsg').fill('Çəki əvvəl 64,2 sonra 62; təzyiq əvvəl 145/88 sonra 128/79; nəbz 76; maye 2,1 litr')
  await chat.getByRole('button', { name: 'Oxu' }).click()
  await expect(chat.locator('.previewlist')).toContainText('64.2')
  await chat.getByRole('button', { name: 'Formda düzəlt' }).click()
  await expect(page.locator('#weightBefore')).toHaveValue('64.2')
  await expect(page.locator('#ufLiters')).toHaveValue('2.1')

  const rowsBefore = await page.locator('h3', { hasText: 'Tarixçə' }).locator('xpath=following-sibling::div[1]//tbody/tr').count()
  await chat.locator('#chatmsg').fill('çəki əvvəl 64 sonra 62, təzyiq 140/85 sonra 125/78, nəbz 74')
  await chat.getByRole('button', { name: 'Oxu' }).click()
  await chat.getByRole('button', { name: 'Təsdiq et və saxla' }).click()
  await expect(page.locator('h3', { hasText: 'Tarixçə' }).locator('xpath=following-sibling::div[1]//tbody/tr')).toHaveCount(rowsBefore + 1)
})

test('dialysis screen works on a phone: no horizontal overflow, large touch targets', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'mobile-only layout')
  await openDemoMember(page)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
  for (const b of await page.locator('.segmented button').all()) {
    const box = await b.boundingBox()
    expect(box!.height).toBeGreaterThanOrEqual(44)
  }
  await expect(page.locator('.trend-svg')).toBeVisible()
})

test('doctor sees the same trends for a patient', async ({ page }) => {
  await login(page, 'SYNDOC1', 'Həkim')
  await page.locator('#pf').fill('5ABC123') // synthetic demo member FIN from the seed
  await page.locator('section', { has: page.getByRole('heading', { name: 'Pasiyenti tap' }) }).getByRole('button', { name: 'Göstər' }).click()
  await expect(page.getByRole('heading', { name: 'Həkim xülasəsi' })).toBeVisible()
  await expect(page.locator('.card.trends').getByRole('img')).toBeVisible()
  await expect(page.getByText(/Ölçülmüş maye çəkilməsi: 3 L/)).toBeVisible()
})
