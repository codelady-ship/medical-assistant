import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { collectErrors, login, switchUser } from './helpers'

test.setTimeout(120_000)
const axe = async (page: Page) => expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations.map((v) => v.id)).toEqual([])
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
/** The whole mark is on the screen: nothing is cut off at the side (html clips overflow, so fits() cannot tell). */
const markFits = async (page: Page) => {
  const b = (await page.locator('.cancelmark').first().boundingBox())!
  expect(b.x).toBeGreaterThanOrEqual(0)
  expect(b.x + b.width).toBeLessThanOrEqual(page.viewportSize()!.width)
}
const give = async (page: Page, drug: string, dose: string) => {
  await page.getByLabel('Dərman', { exact: true }).fill(drug)
  await page.getByLabel('Verilən doza').fill(dose)
}

test('nurse: FIN opens an allowed patient, medicines are recorded, deleting needs the PIN, and the family and the doctor see it', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, '4NRS004', 'Tibb bacısı (demo)')
  await page.getByLabel('Xəstənin FİN kodu').fill('9ZZZ999')
  await page.getByRole('button', { name: 'Aç', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('xəstə sizə icazə verməyib')
  await axe(page); await fits(page)
  await page.getByLabel('Xəstənin FİN kodu').fill('5abc123')
  await page.getByRole('button', { name: 'Aç', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Nənə (demo)' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Dializ qeydləri' })).toContainText('2026-11-28')

  await give(page, 'Varfarin', '5 mq')
  await page.getByRole('button', { name: 'Qeyd et', exact: true }).click()
  await expect(page.locator('.doselog li')).toHaveCount(1)
  await give(page, 'varfarin', '5 mq')
  await page.getByRole('button', { name: 'Qeyd et', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('artıq qeyd olunub: ' + new Date().getFullYear())
  await expect(page.getByRole('alert')).toContainText('Nigar demo')
  await expect(page.locator('.badge', { hasText: 'ad yoxlanmayıb' })).toHaveCount(0) // #103 her own entries carry no mark
  await expect(page.locator('.doselog li')).toHaveCount(1)
  await page.getByRole('button', { name: 'Bəli, yenidən verilib' }).click()
  await expect(page.locator('.doselog li')).toHaveCount(2)

  await page.getByRole('button', { name: /^Sil: varfarin/ }).click()
  await expect(page.getByText('SİMA hələ qoşulmayıb')).toBeVisible()
  const sign = page.getByRole('button', { name: 'İmzala və sil' })
  await expect(sign).toBeDisabled()
  await page.getByLabel('Niyə silinir?').fill('iki dəfə yazılıb')
  await page.getByLabel('PIN kodunuz').fill('1111')
  await sign.click()
  await expect(page.getByRole('alert')).toHaveText('PIN səhvdir')
  await expect(page.getByLabel('PIN kodunuz')).toBeFocused()
  await axe(page); await fits(page)
  await page.getByLabel('PIN kodunuz').fill('2580')
  await page.evaluate(() => { const c = crypto.subtle; const d = c.digest.bind(c); c.digest = async (...a) => { await new Promise((ok) => setTimeout(ok, 3000)); return d(...a) } })
  await sign.click()
  // recorded while the PIN is still being checked: must not be lost
  await give(page, 'Dəmir', '1 ampula')
  await page.getByRole('button', { name: 'Qeyd et', exact: true }).click()
  await expect(page.locator('.doselog')).toContainText('Dəmir')
  await expect(page.locator('.doselog .off')).toHaveCount(0)
  await page.getByLabel('Qeyd (istəyə görə)').focus()
  await expect(page.locator('.doselog .off')).toContainText('Silinib: iki dəfə yazılıb')
  await expect(page.getByText('Qeyd “silinib” kimi işarələndi')).toBeVisible()
  await expect(page.getByLabel('Qeyd (istəyə görə)')).toBeFocused() // not taken from the nurse
  await expect(page.locator('.doselog li')).toHaveCount(3)
  await expect(page.locator('.doselog')).toContainText('Dəmir')

  await page.getByText('Xəstənin yerinə seans yaz').click()
  for (const [l, v] of [['Çəki əvvəl (kq)', '62'], ['Çəki sonra (kq)', '60'], ['Təzyiq əvvəl, yuxarı', '190'], ['Təzyiq əvvəl, aşağı', '85'], ['Təzyiq sonra, yuxarı', '125'], ['Təzyiq sonra, aşağı', '75'], ['Nəbz', '76']]) await page.getByLabel(l, { exact: true }).fill(v)
  await page.getByRole('button', { name: 'Seansı saxla' }).click()
  await expect(page.getByText('Artıq xəstənin profilindədir')).toBeVisible()
  await expect(page.getByText('Təhlükəli göstərici')).toBeVisible() // 190 was a typo for 140: the family is warned
  await expect(page.getByRole('region', { name: 'Dializ qeydləri' })).toContainText('tibb bacısı')
  // #103 a mistyped session: only its nurse cancels it, with a reason and the PIN; it stays, marked
  await page.getByRole('button', { name: /^Bu seansı sil \(yazı səhvi\): .*62 \/ 60/ }).click()
  await page.getByLabel('Niyə silinir?').fill('çəki səhv yazılıb')
  await page.getByLabel('PIN kodunuz').fill('1111')
  await page.getByRole('button', { name: 'İmzala və sil' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'PIN səhvdir' })).toBeVisible()
  await expect(page.getByLabel('PIN kodunuz')).toBeFocused() // its own box, not the medicines' one
  await expect(page.getByRole('region', { name: 'Dializ qeydləri' })).not.toContainText('Silinib')
  await page.getByLabel('PIN kodunuz').fill('2580')
  await page.getByRole('button', { name: 'İmzala və sil' }).click()
  await expect(page.getByText('Seans silinmiş kimi işarələndi')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Dializ qeydləri' })).toContainText('Silinib: çəki səhv yazılıb')
  await expect(page.getByRole('button', { name: /^Bu seansı sil/ })).toHaveCount(0) // demo sessions were not entered by this nurse
  await axe(page)

  await page.getByRole('button', { name: /Siyahıya qayıt/ }).click()
  await expect(page.locator('.daylog')).toContainText('Verilən dərman sayı: 2')
  await expect(page.locator('.daylog')).toContainText('Nənə (demo)')
  await page.getByLabel('İşə başladığınız il').fill(String(new Date().getFullYear() - 20))
  await page.getByRole('button', { name: 'Profili saxla' }).click()
  await expect(page.locator('.workstats')).toContainText('20 il')
  await expect(page.locator('.workstats tbody tr')).toHaveText(new RegExp(`${new Date().getFullYear()}12`)) // the cancelled session is not counted
  await axe(page); await fits(page)

  await switchUser(page, 'SYNDOC1', 'Həkim')
  await page.locator('#pf').fill('5ABC123')
  await page.locator('#pf').press('Enter')
  await expect(page.locator('.nursecard')).toContainText('Varfarin')
  await expect(page.locator('li').filter({ hasText: 'Təzyiq yüksəkdir (əvvəl: 190)' })).toContainText('seansı tibb bacısı sonra sildi') // #111 the doctor sees the mark too
  await markFits(page)
  await expect(page.locator('.nursecard .badge', { hasText: 'ad yoxlanmayıb' }).first()).toBeVisible() // #103
  await expect(page.locator('.nursecard').getByRole('button')).toHaveCount(0) // a doctor reads, never deletes or allows

  await switchUser(page, '7XYZ789', 'Ailə / pasiyent')
  // #111 the warning stays for the family, marked: its session was cancelled as a typo
  await expect(page.locator('.alarm').filter({ hasText: 'Təzyiq yüksəkdir (əvvəl: 190)' })).toContainText('seansı tibb bacısı sonra sildi. Səbəb: çəki səhv yazılıb')
  await markFits(page)
  await axe(page)
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  const card = page.locator('.nursecard')
  await expect(card).toContainText('Verən: Nigar demo ad yoxlanmayıb') // #103 a self-typed name
  await expect(card.getByRole('listitem').filter({ hasText: 'FİN 4NRS004' })).toContainText('Nigar demo ad yoxlanmayıb')
  await card.getByRole('button', { name: 'İcazəni geri al' }).click()
  await expect(card).toContainText('Heç bir tibb bacısının icazəsi yoxdur')
  await expect(card).toContainText('Varfarin')
  await axe(page); await fits(page)

  await switchUser(page, '3QZD456', 'Ailə / pasiyent') // another relative: no medicine log
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  await expect(page.getByRole('heading', { name: 'Nənə (demo)' })).toBeVisible()
  await expect(page.locator('body')).not.toContainText('Dəmir')
  await expect(page.locator('.nursecard')).toHaveCount(0)

  await switchUser(page, '4NRS004', 'Tibb bacısı (demo)', true)
  await expect(page.getByText('Hələ heç bir xəstə sizə icazə verməyib.')).toBeVisible()
  await expect(page.locator('.nursedesk')).not.toContainText('Nənə')
  expect(errors).toEqual([])
})

test('psychologist sees the medicines given only after the patient allows it; doctor profile shows years and yearly numbers', async ({ page }) => {
  await login(page, '4NRS004', 'Tibb bacısı (demo)')
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  await give(page, 'Sertralin', '1 tablet')
  await page.getByRole('button', { name: 'Qeyd et', exact: true }).click()
  await expect(page.locator('.doselog li')).toHaveCount(1)
  await give(page, 'Dəmir', '1 ampula')
  await page.getByRole('button', { name: 'Qeyd et', exact: true }).click()
  await page.getByRole('button', { name: /^Sil: Dəmir/ }).click()
  await expect(page.getByLabel('Niyə silinir?')).toBeFocused()
  await page.keyboard.type('səhv yazılıb')
  // a slow check with a wrong PIN, while the nurse already types the next dose
  await page.evaluate(() => { const c = crypto.subtle; const d = c.digest.bind(c); c.digest = async (...a) => { await new Promise((ok) => setTimeout(ok, 1500)); return d(...a) } })
  await page.getByLabel('PIN kodunuz').fill('1111')
  await page.getByRole('button', { name: 'İmzala və sil' }).click()
  await page.getByLabel('Verilən doza').focus()
  await page.keyboard.type('5')
  await expect(page.getByRole('alert')).toHaveText('PIN səhvdir')
  await page.waitForTimeout(200)
  await page.keyboard.type('0 mq')
  await expect(page.getByLabel('Verilən doza')).toHaveValue('50 mq')
  await page.getByLabel('Verilən doza').fill('')
  await page.getByLabel('PIN kodunuz').fill('2580')
  await page.getByRole('button', { name: 'İmzala və sil' }).click()
  await expect(page.getByText('Qeyd “silinib” kimi işarələndi')).toBeFocused()
  await switchUser(page, '1PSY002', 'Psixoloq')
  await expect(page.getByText('Hələ heç bir pasiyent sizə giriş verməyib.')).toBeVisible()
  await expect(page.locator('body')).not.toContainText('Sertralin')
  await switchUser(page, '5ABC123', 'Ailə / pasiyent')
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  await page.locator('#pp-fin').fill('1PSY002')
  await page.getByRole('button', { name: 'Psixoloqa giriş ver' }).click()
  await switchUser(page, '1PSY002', 'Psixoloq', true)
  await expect(page.getByLabel('Pasiyent', { exact: true })).toBeVisible()
  await expect(page.locator('.nursecard')).toHaveCount(0) // notes permission alone does not open the medicines
  await switchUser(page, '5ABC123', 'Ailə / pasiyent', true)
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  await page.locator('#pp-fin').fill('1PSY002')
  await page.getByRole('button', { name: 'Psixoloqa verilən dərmanları göstər' }).click()
  await switchUser(page, '1PSY002', 'Psixoloq', true)
  await expect(page.locator('.nursecard')).toContainText('Sertralin')
  await expect(page.locator('.nursecard .badge', { hasText: 'ad yoxlanmayıb' }).first()).toBeVisible() // #103
  await expect(page.locator('.nursecard').getByRole('button')).toHaveCount(0)
  await page.getByRole('button', { name: 'Profili redaktə et' }).click()
  await page.getByLabel('İşə başladığınız il').fill(String(new Date().getFullYear() - 7))
  await page.getByRole('button', { name: 'Yadda saxla' }).first().click()
  await expect(page.locator('.workstats')).toContainText('7 il')
  await expect(page.locator('.workstats')).toContainText('özü bildirib, yoxlanılmayıb')
})
