import { expect, test } from '@playwright/test'
import { collectErrors, login, switchUser } from './helpers'

test.setTimeout(120_000)

// #13 — e-prescription: treating doctor drafts → approves (mock signature) → patient sees it; drafts stay private.
// Synthetic FINs: doctor 1DOC001 opens patient 5ABC123 ("Nənə (demo)") through the FIN search, which makes them treating.

async function openPatientAsDoctor(page: import('@playwright/test').Page) {
  await page.locator('#pf').fill('5ABC123')
  await page.locator('section', { has: page.getByRole('heading', { name: 'Pasiyenti tap' }) }).getByRole('button', { name: 'Göstər' }).click()
  await expect(page.getByRole('heading', { name: 'E-resept' })).toBeVisible()
}

test('doctor drafts and approves; the patient sees only approved prescriptions', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, '1DOC001', 'Həkim')
  await openPatientAsDoctor(page)
  const rx = page.getByRole('region', { name: 'E-resept' })
  await rx.getByRole('button', { name: 'Qaralamanı saxla' }).click()
  await expect(rx.getByRole('alert')).toContainText('Dərmanın adını yazın')
  await rx.getByLabel('Dərman', { exact: true }).fill('Demo-Amlodipin')
  await rx.getByLabel('Təsiredici maddə').fill('amlodipine')
  await rx.getByLabel('Doza').fill('5 mg')
  await rx.getByLabel('Qəbul rejimi').fill('gündə 1 dəfə səhər')
  await rx.getByLabel('Etibarlıdır (tarixədək)').fill('2027-12-31')
  await rx.getByRole('button', { name: 'Qaralamanı saxla' }).click()
  await expect(rx.getByRole('alert')).toContainText('1 il')
  const d = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10)
  await rx.getByLabel('Etibarlıdır (tarixədək)').fill(d)
  await rx.getByRole('button', { name: 'Qaralamanı saxla' }).click()
  const list = rx.getByRole('list', { name: 'Reseptlər' })
  await expect(list).toContainText('qaralama')

  // the draft is not visible to the patient yet
  await switchUser(page, '5ABC123', 'Ailə / pasiyent')
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  await expect(page.getByRole('region', { name: 'E-resept' })).toHaveCount(0)

  await switchUser(page, '1DOC001', 'Həkim', true)
  await openPatientAsDoctor(page)
  await list.getByRole('button', { name: 'Təsdiqlə' }).click()
  await expect(list).toContainText('təsdiqlənib')
  await expect(list).toContainText('imza: MOCK-')

  await switchUser(page, '5ABC123', 'Ailə / pasiyent', true)
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  const mine = page.getByRole('region', { name: 'E-resept' })
  await expect(mine).toContainText('Demo-Amlodipin')
  await expect(mine.getByRole('button', { name: 'Təsdiqlə' })).toHaveCount(0)
  await expect(mine.getByRole('button', { name: 'Qaralamanı saxla' })).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a controlled drug cannot be approved while no legal maximum validity is configured; revoke needs a reason', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, '1DOC001', 'Həkim')
  await openPatientAsDoctor(page)
  const rx = page.getByRole('region', { name: 'E-resept' })
  const d = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10)
  for (const [drug, controlled] of [['Demo-Diazepam', true], ['Demo-Metformin', false]] as const) {
    await rx.getByLabel('Dərman', { exact: true }).fill(drug)
    await rx.getByLabel('Təsiredici maddə').fill('demo')
    await rx.getByLabel('Doza').fill('1 tab')
    await rx.getByLabel('Qəbul rejimi').fill('axşam')
    await rx.getByLabel('Etibarlıdır (tarixədək)').fill(d)
    if (controlled) await rx.getByLabel('Nəzarətli / psixotrop dərman').check()
    await rx.getByRole('button', { name: 'Qaralamanı saxla' }).click()
  }
  const items = rx.getByRole('list', { name: 'Reseptlər' }).getByRole('listitem')
  await items.filter({ hasText: 'Demo-Diazepam' }).getByRole('button', { name: 'Təsdiqlə' }).click()
  await expect(rx.getByRole('alert')).toContainText('təyin edilməyib')
  const met = items.filter({ hasText: 'Demo-Metformin' })
  await met.getByRole('button', { name: 'Təsdiqlə' }).click()
  await met.getByRole('button', { name: 'Ləğv et' }).click()
  await expect(rx.getByRole('alert')).toContainText('Səbəb yazın')
  await met.getByLabel('Ləğv səbəbi: Demo-Metformin').fill('doza dəyişir (demo)')
  await met.getByRole('button', { name: 'Ləğv et' }).click()
  await expect(met).toContainText('ləğv edilib')
  expect(errors).toEqual([])
})
