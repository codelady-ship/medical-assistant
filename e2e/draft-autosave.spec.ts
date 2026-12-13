import { expect, test, type Page } from '@playwright/test'
import { collectErrors, enterPin, login } from './helpers'

// #65 — the dialysis entry form never loses what was typed: autosaved draft survives reload,
// is cleared after a save. Synthetic demo owner FIN (src/store.ts seed); no real data.
const DEMO_OWNER = '7XYZ789'
const VALUES: Record<string, string> = { weightBefore: '63,5', weightAfter: '61', sysBefore: '150', diaBefore: '85', sysAfter: '130', diaAfter: '75', pulse: '78' }

async function openMember(page: Page) {
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  await expect(page.getByRole('heading', { name: 'Bugünkü dializ nəticəsini yaz' })).toBeVisible()
}

/** After a reload the session is gone but this browser's data (PIN, draft) stays: log in again, PIN entered once. */
async function reloadAndReopen(page: Page) {
  await page.reload()
  await page.getByRole('tab', { name: 'Ailə / pasiyent' }).click()
  await page.locator('#fin').fill(DEMO_OWNER)
  await page.getByRole('button', { name: 'Davam et' }).click()
  await enterPin(page, '2580')
  await expect(page.getByRole('button', { name: 'Çıxış' })).toBeVisible({ timeout: 15_000 })
  await openMember(page)
}

test('typed session survives a reload and is cleared after saving', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, DEMO_OWNER)
  await openMember(page)
  await expect(page.getByText('Qaralama bərpa olundu / Draft restored')).toHaveCount(0)
  for (const [id, v] of Object.entries(VALUES)) await page.locator('#' + id).fill(v)
  await page.locator('#nt').fill('sintetik qeyd')
  await page.locator('#chatmsg').fill('nəbz 76')

  await reloadAndReopen(page)
  await expect(page.getByText('Qaralama bərpa olundu / Draft restored')).toBeVisible()
  for (const [id, v] of Object.entries(VALUES)) await expect(page.locator('#' + id)).toHaveValue(v)
  await expect(page.locator('#nt')).toHaveValue('sintetik qeyd')
  await expect(page.locator('#chatmsg')).toHaveValue('nəbz 76')
  // only form fields are stored, under a per-member key
  const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('medasist.draft.')).map((k) => JSON.parse(localStorage.getItem(k)!)))
  expect(stored).toHaveLength(1)
  expect(Object.keys(stored[0]).sort()).toEqual(['chat', 'date', 'feelsBad', 'fields', 'note'])

  // existing validation still applies to a restored draft
  await page.locator('#sysAfter').fill('70')
  const form = page.locator('.card', { has: page.getByRole('heading', { name: 'Bugünkü dializ nəticəsini yaz' }) })
  await form.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(form.getByRole('alert')).toContainText('yuxarı rəqəmi aşağı rəqəmdən böyük')
  await page.locator('#sysAfter').fill('130')
  await form.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(page.locator('#weightBefore')).toHaveValue('')

  await reloadAndReopen(page)
  await expect(page.getByText('Qaralama bərpa olundu / Draft restored')).toHaveCount(0)
  for (const id of Object.keys(VALUES)) await expect(page.locator('#' + id)).toHaveValue('')
  await expect(page.locator('#nt')).toHaveValue('')
  await expect(page.locator('#chatmsg')).toHaveValue('')
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('medasist.draft.')))).toEqual([])
  expect(errors).toEqual([])
})

test('draft is kept when navigating back and can be cleared', async ({ page }) => {
  await login(page, DEMO_OWNER)
  await openMember(page)
  await page.locator('#pulse').fill('77')
  await page.getByRole('button', { name: '← Geri' }).click()
  await openMember(page)
  await expect(page.locator('#pulse')).toHaveValue('77')
  await page.getByRole('button', { name: 'Təmizlə / Clear' }).click()
  await expect(page.locator('#pulse')).toHaveValue('')
  await expect(page.getByText('Qaralama bərpa olundu / Draft restored')).toHaveCount(0)
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('medasist.draft.')))).toEqual([])
})
