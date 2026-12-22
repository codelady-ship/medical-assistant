import { expect, test, type Page } from '@playwright/test'
import { check, view } from './a11y-check'
import { login } from './helpers'

// #40 (B243) accessibility audit for elderly users: every main screen of every role is checked in the normal view and in
// high contrast with the largest text. Synthetic demo data only.
test.setTimeout(120_000)

async function menu(page: Page, name: string) {
  const b = page.getByRole('navigation', { name: 'Menyu' }).getByRole('button', { name })
  await b.click()
  await expect(page.locator('main').getByRole('heading').first()).toBeVisible()
}

test('landing and login', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await check(page, 'landing')
  await page.getByRole('tab', { name: /Kompüter|Web/ }).click()
  await check(page, 'web login')
})

test('family: menu screens', async ({ page }) => {
  await login(page, '5ABC123')
  await check(page, 'family home')
  for (const name of ['Yaxınlıqda kömək', 'Təlimlər', 'AI məsləhət', 'Elmi analiz', '💻 Web']) { await menu(page, name); await check(page, name) }
})

test('family: member, hub, plans, data note', async ({ page }) => {
  await login(page, '5ABC123')
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  await expect(page.getByRole('heading', { name: 'Trendlər' })).toBeVisible()
  await page.getByRole('region', { name: 'Xroniki xəstəlik izləmə' }).getByRole('button', { name: '+ Diabet' }).click()
  await check(page, 'member page')
  await page.getByRole('button', { name: 'Ana səhifə' }).click()
  await page.getByRole('button', { name: /Ailə paneli/ }).click()
  await check(page, 'family hub')
  await page.getByRole('button', { name: 'Ana səhifə' }).click()
  await page.getByRole('button', { name: /Abunə ol|Abunəni idarə et/ }).click()
  await check(page, 'plans')
  await page.locator('#dn-link-cloud').click()
  await check(page, 'data note')
})

test('family: specialists and booking', async ({ page }) => {
  await login(page, '5ABC123')
  await menu(page, 'Həkim tap')
  await check(page, 'specialists')
  await page.getByRole('button', { name: 'Profilə bax və görüş təyin et' }).first().click()
  await check(page, 'specialist profile')
  await page.locator('.igcell').first().click()
  await check(page, 'specialist work')
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'məlumat' }).click()
  await check(page, 'specialist details')
  await page.getByRole('tab', { name: 'görüş' }).click()
  await check(page, 'booking')
})

test('family: psychologist sessions and the chat', async ({ page }) => {
  await login(page, '5ABC123')
  await menu(page, 'Psixoloq')
  await check(page, 'psychologist sessions')
  await page.getByRole('button', { name: /Ailə psixoloqu/ }).click()
  await check(page, 'family psychology')
  await menu(page, 'Psixoloq')
  await page.getByRole('button', { name: 'Yeni seans başlat' }).click()
  await check(page, 'chat')
  // the crisis help and the messages stay on the page with the largest text
  await view(page, true, 30)
  await page.getByLabel('Mesaj', { exact: true }).fill('Yaşamaq istəmirəm')
  await expect(page.locator('.wahelp').getByRole('link').first()).toBeInViewport()
  await check(page, 'chat with crisis help')
  await view(page, true, 30)
  expect((await page.locator('.wachat').boundingBox())!.height).toBeGreaterThan(250)
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(page.getByRole('button', { name: 'Seanslara qayıt' })).toBeInViewport()
  await expect(page).toHaveTitle('Ailə Sağlıq Köməkçisi') // the psychologist is never named in the tab
  await page.getByRole('button', { name: 'Göndər', exact: true }).click()
  await expect(page.locator('.wachat a[href="tel:103"].callbtn').first()).toBeInViewport()
  await expect(page.locator('.wabubble.typing')).toHaveCount(0, { timeout: 20_000 }) // also after the answer or the failure
  await expect(page.locator('.wachat a[href="tel:103"].callbtn').first()).toBeInViewport()
})

test('doctor and psychologist', async ({ page }) => {
  await login(page, '1DOC001', 'Həkim')
  await check(page, 'doctor home')
  await page.locator('#pf').fill('5ABC123')
  await page.locator('section', { has: page.getByRole('heading', { name: 'Pasiyenti tap' }) }).getByRole('button', { name: 'Göstər' }).click()
  await expect(page.getByRole('region', { name: 'E-resept' })).toBeVisible()
  await check(page, 'doctor patient')
  await login(page, '1PSY002', 'Psixoloq')
  await check(page, 'psychologist')
})

test('camera consent box: it opens on request only, and nothing starts without the consent', async ({ page }) => {
  await login(page, '5ABC123')
  await menu(page, 'Psixoloq')
  await page.getByRole('button', { name: 'Yeni seans başlat' }).click()
  await page.getByRole('button', { name: 'Kameranı aç' }).click()
  const box = page.getByRole('dialog', { name: 'Kamera razılığı' })
  await expect(box.getByRole('button', { name: 'Kameranı aç' })).toBeDisabled()
  await check(page, 'camera consent')
  await box.getByRole('checkbox').check()
  await expect(box.getByRole('button', { name: 'Kameranı aç' })).toBeEnabled()
  await check(page, 'camera consent given')
  await box.getByRole('button', { name: 'İmtina' }).click()
  await expect(box).toHaveCount(0)
})

test('professional: the own profile form, new and existing', async ({ page }) => {
  await login(page, '1DOC001', 'Həkim')
  await page.getByRole('button', { name: 'Profili redaktə et' }).click()
  await expect(page.getByLabel('Ad, soyad')).toHaveValue(/Aysel/)
  await check(page, 'own profile')
  await login(page, '9DOC009', 'Həkim')
  await expect(page.getByLabel('Ad, soyad')).toHaveValue('')
  await check(page, 'new profile')
})

test('nurse, pharmacist, admin, researcher', async ({ page }) => {
  await login(page, '4NRS004', 'Tibb bacısı (demo)')
  await check(page, 'nurse home')
  await page.getByLabel('Xəstənin FİN kodu').fill('5ABC123')
  await page.getByRole('button', { name: 'Aç', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Nənə (demo)' })).toBeVisible()
  await check(page, 'nurse patient')
  await login(page, '1APT001', 'Aptekçi (demo)')
  await check(page, 'pharmacist')
  await login(page, 'SYNADM1', 'Admin (demo)')
  await check(page, 'admin')
  await login(page, 'SYNRES1', 'Tədqiqatçı (demo)')
  await check(page, 'researcher')
})

const focused = (page: Page) => page.evaluate(() => (document.activeElement?.textContent ?? '').trim())

test('keyboard only: skip link, PIN typed on the keyboard, each new screen starts at its heading', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Əsas hissəyə keç' })
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(page.locator('main')).toBeFocused()

  await page.locator('#fin').fill('5ABC123')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Yeni 4 rəqəmli PIN yaradın' })).toBeFocused()
  await page.keyboard.type('259')
  await page.keyboard.press('Backspace')
  await expect(page.getByRole('img', { name: '2 / 4 rəqəm' })).toBeVisible()
  await page.keyboard.type('80')
  await expect(page.getByRole('heading', { name: 'PIN-i təkrarlayın' })).toBeFocused()
  await page.keyboard.type('2580')
  await expect(page.getByRole('button', { name: 'Çıxış' })).toBeVisible({ timeout: 15_000 })
  await expect(page).toHaveTitle('Ailə Sağlıq Köməkçisi')

  // opened from low on the page: the next screen starts at its top, and its title never carries the person's name
  const row = page.locator('.memberrow', { hasText: 'Nənə (demo)' })
  await row.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveTitle('Ailə üzvünün səhifəsi — Ailə Sağlıq Köməkçisi')
  await expect.poll(() => focused(page)).toContain('Nənə (demo)')
  expect(await page.evaluate(() => window.scrollY)).toBe(0)

  // the display box closes with Escape and gives the focus back
  const aa = page.getByRole('button', { name: 'Yazı ölçüsü və kontrast' })
  await aa.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Yazı ölçüsü 2' })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Görünüş' })).toHaveCount(0)
  await expect(aa).toBeFocused()
})

test('keyboard only: a specialist work opens as a modal, Escape returns to it; the picture button is reachable', async ({ page }) => {
  await login(page, '5ABC123')
  await menu(page, 'Həkim tap')
  await page.getByRole('button', { name: 'Profilə bax və görüş təyin et' }).first().click()
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('H2')
  const work = page.locator('.igcell').first()
  await work.focus()
  await page.keyboard.press('Enter')
  const box = page.locator('dialog.lightbox')
  await expect(box).toBeVisible()
  expect(await box.evaluate((d) => d.contains(document.activeElement))).toBe(true)
  await page.keyboard.press('Escape')
  await expect(box).toHaveCount(0)
  await expect(work).toBeFocused()
  await work.click()
  await box.getByRole('button', { name: 'Bağla' }).click()
  await expect(box).toHaveCount(0)
  await expect(work).toBeFocused()

  await menu(page, 'Psixoloq')
  await page.getByRole('button', { name: 'Yeni seans başlat' }).click()
  await page.getByLabel('Mesaj', { exact: true }).focus()
  await page.keyboard.press('Shift+Tab')
  await expect(page.locator('label[aria-label="Şəkil əlavə et"] input')).toBeFocused()
  expect(await page.locator('label[aria-label="Şəkil əlavə et"]').evaluate((l) => getComputedStyle(l).outlineStyle)).toBe('solid')
})

test('keyboard only: a wrong PIN is refused and counted; leaving the data note by the menu starts the new screen at its top', async ({ page }) => {
  await login(page, '5ABC123')
  await page.getByRole('button', { name: 'Çıxış' }).click()
  await page.locator('#fin').fill('5ABC123')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'PIN-kodu daxil edin' })).toBeFocused()
  await page.keyboard.type('1111')
  await expect(page.getByRole('alert')).toContainText('Qalan cəhd: 4')
  await page.keyboard.type('2580')
  await expect(page.getByRole('button', { name: 'Çıxış' })).toBeVisible({ timeout: 15_000 })

  await page.locator('#dn-link-cloud').click()
  await expect(page.locator('#dn-h')).toBeFocused()
  await page.evaluate(() => window.scrollTo(0, 400))
  await menu(page, 'Təlimlər')
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toMatch(/^H[1-3]$/)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  // plain content does not take the focus
  await page.locator('main').click({ position: { x: 2, y: 2 } })
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
})
