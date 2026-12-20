import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { login } from './helpers'

test.setTimeout(90_000)
// A 1×1 tile: tests never call OpenStreetMap
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
const tiles = async (page: Page) => { const asked: string[] = []; await page.route('https://tile.openstreetmap.org/**', (r) => { asked.push(r.request().url()); return r.fulfill({ contentType: 'image/png', body: PNG }) }); return asked }
const names = (page: Page) => page.getByRole('list', { name: /Results|Nəticələr/ }).locator(':scope > li > p:first-child b').allInnerTexts()

test.describe('a visitor with an English phone', () => {
  test.use({ locale: 'en-US', geolocation: { latitude: 40.4029, longitude: 49.8707 }, permissions: ['geolocation'] })

  test('without login: finds an English-speaking doctor near the current place and the cheapest pharmacy with the medicine', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' }) // contrast is measured on finished cards, not during the fade-in
    const errors: string[] = []; page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    const asked = await tiles(page)
    await page.goto('/')
    await page.getByRole('button', { name: 'Find care' }).click()
    await expect(page.getByRole('heading', { name: 'Find care near you' })).toBeVisible()
    await expect(page.getByText('these places, people, stock and prices are invented')).toBeVisible()
    await expect(page.locator('#login')).toHaveCount(0)
    await page.getByRole('button', { name: /Where I am now/ }).click()
    await expect(page.getByText('your current location')).toBeVisible()
    await expect(page.getByLabel('They speak')).toHaveValue('en')
    expect(await names(page)).toEqual(['Dr. Aysel Məmmədova (demo)'])

    await page.getByRole('button', { name: 'Pharmacy or medicine' }).click()
    await page.getByLabel('They speak').selectOption('')
    await page.getByLabel('Medicine name').fill('panadol')
    expect(await names(page)).toEqual(['Demo Aptek №3 (demo)', 'Demo Aptek №1 (demo)'])
    await expect(page.locator('#care-ph3')).toContainText('3.90 AZN')
    await page.getByLabel('Medicine name').fill('nurofen')
    await expect(page.locator('#care-ph1')).toContainText('Sold out')
    await page.getByLabel('Medicine name').fill('aspirin')
    await expect(page.locator('#care-ph1')).toContainText('Not known — call the pharmacy')

    expect(asked).toEqual([]) // nothing goes to the map service before the visitor asks for the map
    await page.getByLabel('Medicine name').fill('panadol')
    await page.getByRole('button', { name: /Show the map/ }).click()
    await expect(page.getByText('OpenStreetMap, which will see')).toBeVisible() // the notice stays while the map is open
    await page.getByRole('button', { name: /Demo Aptek №3.*In stock: Panadol 500 mg.*3\.90 AZN/ }).click()
    await expect(page.locator('#care-ph3')).toHaveClass(/on/)
    expect(asked.length).toBeGreaterThan(0)
    expect(errors).toEqual([]) // before axe: it fetches the font style sheet itself, which the policy refuses
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations.map((v) => v.id)).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  })
})

test('location refused: own address works by area or by tapping the map', async ({ page }) => {
  await tiles(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Yaxınlıqda kömək' }).click()
  await page.getByRole('button', { name: /İndi olduğum yer/ }).click()
  await expect(page.getByText('Yeriniz müəyyən olunmadı')).toBeVisible()
  await page.getByRole('button', { name: /Öz ünvanım/ }).click()
  await page.getByLabel('Ərazi').selectOption('Bakı · Nərimanov')
  await page.getByRole('button', { name: 'Aptek və ya dərman' }).click()
  expect((await names(page))[0]).toBe('Demo Aptek №3 (demo)')
  await page.getByRole('button', { name: /Xəritəni göstər/ }).click()
  const map = page.locator('.caremap-view'); await map.scrollIntoViewIfNeeded()
  await map.click({ position: { x: 40, y: 200 } })
  await expect(page.getByText('xəritədə seçdiyiniz nöqtə')).toBeVisible()
})

test('pharmacist: PDF rows are checked before they are published, then visitors see the new price', async ({ page }) => {
  await page.route('**/api/pharmacy/read-stock', (r) => r.fulfill({ json: { cut: false, items: [{ name: 'Panadol 500 mg', qty: 7, price: 2.5 }, { name: 'Vitamin C', qty: null, price: null }] } }))
  await login(page, '1APT001', 'Aptekçi (demo)')
  const pdf = { name: 'stok.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 synthetic') }
  await page.getByLabel(/Stok PDF-i/).setInputFiles(pdf)
  await page.getByLabel('Miqdar 1').fill('çox')
  await page.getByRole('button', { name: 'Yoxladım, dərc et' }).click()
  await expect(page.getByRole('alert')).toContainText('tam ədəd')
  await page.getByLabel('Miqdar 1').fill('6')
  await page.getByRole('button', { name: 'Yoxladım, dərc et' }).click()
  await expect(page.getByText('Stok yalnız bu brauzerdə dərc olundu')).toBeVisible()
  await page.getByRole('button', { name: 'Yaxınlıqda kömək' }).click()
  await page.getByRole('button', { name: 'Aptek və ya dərman' }).click()
  await page.getByLabel('Dərmanın adı').fill('Panadol 500')
  await expect(page.locator('#care-ph1')).toContainText('2.50 AZN, 6 ədəd qalıb')
})

test('pharmacist: after a cut list the next PDF continues it, and nothing can be published while it is read', async ({ page }) => {
  let n = 0, release = () => {}
  const held = new Promise<void>((ok) => { release = ok })
  await page.route('**/api/pharmacy/read-stock', async (r) => {
    if (++n === 1) return r.fulfill({ json: { cut: true, items: [{ name: 'Panadol 500 mg', qty: 7, price: 2.5 }] } })
    await held
    return r.fulfill({ json: { cut: false, items: [{ name: 'Nurofen 400 mg', qty: 3, price: 9 }] } })
  })
  await login(page, '1APT001', 'Aptekçi (demo)')
  const pdf = { name: 'stok.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 synthetic') }
  await page.getByLabel(/Stok PDF-i/).setInputFiles(pdf)
  await expect(page.getByRole('alert')).toContainText('yalnız ilk 1 dərman oxundu')
  await page.getByLabel(/Stok PDF-i/).setInputFiles(pdf)
  const publish = page.getByRole('button', { name: 'Yoxladım, dərc et' })
  await expect(publish).toBeDisabled()
  release()
  await expect(page.getByLabel('Dərman 2')).toHaveValue('Nurofen 400 mg')
  await expect(page.getByLabel('Dərman 1')).toHaveValue('Panadol 500 mg')
  await publish.click()
  await expect(page.getByText(/Son təsdiq: .*, 2 dərman/)).toBeVisible()
})

test('a pharmacy that is not verified cannot publish stock', async ({ page }) => {
  await login(page, '1APT002', 'Aptekçi (demo)')
  await expect(page.getByText('stok dərc oluna bilməz')).toBeVisible()
  await expect(page.locator('#su-f')).toHaveCount(0)
})
