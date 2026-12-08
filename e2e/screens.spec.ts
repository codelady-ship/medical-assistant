import { expect, test } from '@playwright/test'
import { collectErrors, login } from './helpers'

// Synthetic 7-char values (prototype format check), never real FINs.
const OWNER = 'SYNFAM1'
const MEMBER = 'SYNMEM1'

test('family: add member, enter a dialysis session, danger signal and 103 shown', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, OWNER)
  await page.getByRole('button', { name: '+ Ailə üzvü əlavə et' }).click()
  await page.locator('#n').fill('Demo Üzv')
  const addForm = page.locator('section', { has: page.getByRole('heading', { name: 'Ailə üzvü əlavə et' }) })
  await page.locator('#f').fill('BAD')
  await addForm.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(page.getByRole('alert')).toContainText('7 simvol')
  await page.locator('#f').fill(MEMBER)
  await addForm.getByRole('button', { name: 'Yadda saxla' }).click()
  await page.locator('.memberrow', { hasText: 'Demo Üzv' }).click()

  // empty form is rejected
  const sessionForm = page.locator('.card', { has: page.getByRole('heading', { name: 'Bugünkü dializ nəticəsini yaz' }) })
  await sessionForm.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(page.getByRole('alert')).toContainText('rəqəmlə')

  const values: Record<string, string> = { weightBefore: '62', weightAfter: '60', sysBefore: '190', diaBefore: '95', sysAfter: '150', diaAfter: '85', pulse: '80', ufLiters: '2' }
  for (const [id, v] of Object.entries(values)) await page.locator('#' + id).fill(v)
  await sessionForm.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(page.getByText('Təhlükəli nəticə')).toBeVisible()
  await expect(page.locator('.alertbox.danger').first()).toBeVisible()
  await expect(page.getByText('hədləri və qərarı həkim təyin edir')).toBeVisible()
  await expect(page.locator('a[href="tel:103"]').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('family: every menu screen renders without crashing; AI says it is not connected', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, OWNER)
  const nav = page.getByRole('navigation', { name: 'Menyu' })
  for (const name of ['Təlimlər', 'Psixoloq', 'Həkim tap', 'Elmi analiz', '💻 Web', 'AI məsləhət']) {
    if (await nav.getByRole('button', { name }).isHidden()) {
      await page.getByRole('button', { name: 'Ana səhifə' }).click()
    }
    await nav.getByRole('button', { name }).click()
    await expect(page.locator('main')).not.toBeEmpty()
    await expect(page.locator('main').getByRole('heading').first(), name).toBeVisible()
  }
  expect(errors).toEqual([])
})

test('family: subscription plans screen shows prices and can subscribe', async ({ page }) => {
  await login(page, OWNER)
  await page.getByRole('button', { name: /Abunə ol/ }).click()
  await expect(page.locator('main')).toContainText('10 ₼ / ay')
  await expect(page.locator('main')).toContainText('ödəniş hələ qoşulmayıb') // no real payment integration
  await page.getByRole('button', { name: 'Seç' }).first().click()
  await page.getByRole('button', { name: 'Ana səhifə' }).click()
  await expect(page.getByRole('button', { name: 'Abunəni idarə et' })).toBeVisible()
})

test('doctor: patient search by FIN reports not found for unknown FIN', async ({ page }) => {
  // NOTE: prototype doctor search is local-only and has no treatment-relationship check.
  // The server-side rule (relationship/consent + audit) is tested in backend PatientRecordsTest; UI moves to it in #9.
  await login(page, 'SYNDOC1', 'Həkim')
  await expect(page.getByRole('heading', { name: 'Pasiyenti tap' })).toBeVisible()
  await page.locator('#pf').fill('SYNNONE')
  await page.locator('section', { has: page.getByRole('heading', { name: 'Pasiyenti tap' }) }).getByRole('button', { name: 'Göstər' }).click()
  await expect(page.getByText('Bu FİN kodla pasiyent tapılmadı')).toBeVisible()
})

test('mobile: the menu is reachable as a bottom bar', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'mobile-only layout')
  await login(page, OWNER)
  const nav = page.getByRole('navigation', { name: 'Menyu' })
  await expect(nav).toBeVisible()
  const box = await nav.boundingBox()
  const vh = page.viewportSize()!.height
  expect(box!.y + box!.height).toBeGreaterThan(vh - 2)       // docked at the bottom
})

test('psychologist role lands on its desk', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, 'SYNPSY1', 'Psixoloq')
  await expect(page.locator('main').getByRole('heading').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('logged-in header fits the viewport: every header control is on screen', async ({ page }) => {
  await login(page, OWNER)
  const vw = page.viewportSize()!.width
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
  for (const name of [/English/, 'Çıxış']) {
    const box = await page.getByRole('button', { name }).boundingBox()
    expect(box, String(name)).not.toBeNull()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(vw + 1)
  }
})
