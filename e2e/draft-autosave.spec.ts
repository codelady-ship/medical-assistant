import { expect, test, type Page } from '@playwright/test'
import { collectErrors, enterPin, login } from './helpers'

// #65 — the dialysis entry form never loses what was typed: autosaved draft survives reload,
// stays on a failed save, is cleared after a successful save and on logout.
// Synthetic demo owner FIN (src/store.ts seed); no real data.
const DEMO_OWNER = '7XYZ789'
const VALUES: Record<string, string> = { weightBefore: '63,5', weightAfter: '61', sysBefore: '150', diaBefore: '85', sysAfter: '130', diaAfter: '75', pulse: '78' }
const RESTORED = 'Qaralama bərpa olundu'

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

const draftKeys = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('medasist.draft.')))
const entryForm = (page: Page) => page.locator('.card', { has: page.getByRole('heading', { name: 'Bugünkü dializ nəticəsini yaz' }) })

test('typed session survives a reload, stays on a failed save and is cleared after saving', async ({ page }) => {
  // three reloads, each re-deriving keys from the PIN (PBKDF2): ~27 s on an idle machine, so 30 s flaked under load
  test.setTimeout(60_000)
  const errors = collectErrors(page)
  await login(page, DEMO_OWNER)
  await openMember(page)
  await expect(page.getByRole('status').filter({ hasText: RESTORED })).toHaveCount(0)
  for (const [id, v] of Object.entries(VALUES)) await page.locator('#' + id).fill(v)
  await page.locator('#nt').fill('sintetik qeyd')
  await page.locator('#chatmsg').fill('nəbz 76')

  await reloadAndReopen(page)
  // announced through a live region that is filled after mount
  await expect(page.locator('.draftnote[role="status"]')).toHaveText(RESTORED)
  for (const [id, v] of Object.entries(VALUES)) await expect(page.locator('#' + id)).toHaveValue(v)
  await expect(page.locator('#nt')).toHaveValue('sintetik qeyd')
  await expect(page.locator('#chatmsg')).toHaveValue('nəbz 76')
  // the entry date starts at today
  await expect(page.locator('#d')).toHaveValue(new Date().toLocaleDateString('sv-SE'))
  // only form fields are stored, under a per-member key
  const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('medasist.draft.')).map((k) => JSON.parse(localStorage.getItem(k)!)))
  expect(stored).toHaveLength(1)
  expect(Object.keys(stored[0]).sort()).toEqual(['chat', 'date', 'feelsBad', 'fields', 'note', 'savedAt'])

  // existing validation still applies; a failed save keeps the draft
  await page.locator('#sysAfter').fill('70')
  const form = entryForm(page)
  await form.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(form.getByRole('alert')).toContainText('yuxarı rəqəmi aşağı rəqəmdən böyük')
  await reloadAndReopen(page)
  await expect(page.locator('#sysAfter')).toHaveValue('70')
  await expect(page.locator('#weightBefore')).toHaveValue('63,5')

  await page.locator('#sysAfter').fill('130')
  await entryForm(page).getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(page.locator('#weightBefore')).toHaveValue('')
  await expect(page.locator('#chatmsg')).toHaveValue('')

  await reloadAndReopen(page)
  await expect(page.locator('.draftnote')).toHaveText('')
  await expect(page.getByRole('button', { name: 'Təmizlə' })).toHaveCount(0)
  for (const id of Object.keys(VALUES)) await expect(page.locator('#' + id)).toHaveValue('')
  await expect(page.locator('#nt')).toHaveValue('')
  await expect(page.locator('#chatmsg')).toHaveValue('')
  await expect.poll(() => draftKeys(page)).toEqual([])
  expect(errors).toEqual([])
})

test('a failed chat confirm keeps the message and its draft', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, DEMO_OWNER)
  await openMember(page)
  const chat = page.locator('.chatentry')
  // systolic below diastolic: recognised, but rejected by the existing validation
  const msg = 'çəki əvvəl 64 sonra 62, təzyiq 80/85 sonra 125/78, nəbz 74'
  await chat.locator('#chatmsg').fill(msg)
  await chat.getByRole('button', { name: 'Oxu' }).click()
  await chat.getByRole('button', { name: 'Təsdiq et və saxla' }).click()
  await expect(chat.getByRole('alert')).toContainText('yuxarı rəqəmi aşağı rəqəmdən böyük')
  await expect(chat.locator('#chatmsg')).toHaveValue(msg)
  await expect.poll(() => draftKeys(page)).toHaveLength(1)

  await reloadAndReopen(page)
  await expect(page.locator('#chatmsg')).toHaveValue(msg)
  expect(errors).toEqual([])
})

test('draft is kept when navigating back; Clear asks twice; logout removes drafts', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, DEMO_OWNER)
  await openMember(page)
  await page.locator('#pulse').fill('77')
  await page.getByRole('button', { name: '← Geri' }).click()
  await openMember(page)
  await expect(page.locator('#pulse')).toHaveValue('77')
  await expect(page.locator('.draftnote')).toHaveText(RESTORED)

  await page.getByRole('button', { name: 'Təmizlə', exact: true }).click()
  await expect(page.locator('#pulse')).toHaveValue('77')   // first tap only asks
  await page.getByRole('button', { name: 'Əminsiniz? Təmizlə' }).click()
  await expect(page.locator('#pulse')).toHaveValue('')
  await expect(page.locator('.draftnote')).toHaveText('')
  await expect.poll(() => draftKeys(page)).toEqual([])

  await page.locator('#pulse').fill('79')
  await expect.poll(() => draftKeys(page)).toHaveLength(1)
  await page.getByRole('button', { name: 'Çıxış' }).click()
  await expect.poll(() => draftKeys(page)).toEqual([])
  expect(errors).toEqual([])
})
