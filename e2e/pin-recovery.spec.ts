import { createHash } from 'node:crypto'
import { readFile, rm } from 'node:fs/promises'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { collectErrors, login } from './helpers'

// #80 PIN recovery by e-mail. The E2E server writes mails to server/data/outbox; nothing is sent. Synthetic values.
const fin = () => 'SY' + Math.random().toString(36).slice(2, 7).toUpperCase().padEnd(5, '0')
const box = (f: string) => `server/data/outbox/${createHash('sha256').update(`medasist-backup:${f}`).digest('hex')}.json`
async function codeFor(f: string) {
  let code = ''
  await expect(async () => { code = /\d{6}/.exec(JSON.parse(await readFile(box(f), 'utf8')).text)![0] }).toPass({ timeout: 10_000 })
  await rm(box(f))
  return code
}
async function noSeriousA11y(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id), label).toEqual([])
}

test('turn recovery on, lose the device and the PIN, get the data back with an e-mailed code', async ({ page }) => {
  test.setTimeout(60_000)
  const errors = collectErrors(page)
  const f = fin()
  await login(page, f)
  const chip = page.locator('.cloud')
  await page.getByRole('button', { name: '+ Ailə üzvü əlavə et' }).click()
  await page.locator('#n').fill('Bərpa Demo')
  await page.locator('#f').fill(fin())
  const saved = page.waitForResponse('**/api/backup/put')
  await page.locator('section', { has: page.getByRole('heading', { name: 'Ailə üzvü əlavə et' }) }).getByRole('button', { name: 'Yadda saxla' }).click()
  await saved
  await expect(chip).toContainText('✓', { timeout: 15_000 })
  await page.waitForTimeout(2500) // the save made after the new member

  await chip.click()
  await expect(page.getByText('server texniki olaraq nüsxəni aça bilər. Söndürmək üçün', { exact: false })).toBeVisible()
  await page.getByLabel('E-poçt ünvanınız').fill(`d${f}@example.test`)
  await page.getByRole('button', { name: 'Razıyam, kod göndər' }).click()
  await page.getByLabel('E-poçtdakı 6 rəqəmli kod').fill(await codeFor(f))
  await noSeriousA11y(page, 'turning recovery on')
  await page.getByRole('button', { name: 'Kodu təsdiqlə' }).click()
  await expect(page.getByText('PIN bərpası qoşuludur: d•••@example.test')).toBeVisible()

  // a new phone: nothing is stored here
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await page.locator('#fin').fill(f)
  await page.getByRole('button', { name: 'Davam et' }).click()
  await page.getByRole('button', { name: 'PIN-i unutmusunuz?' }).click()
  await expect(page.getByRole('heading', { name: 'PIN-i unutmusunuz?' })).toBeFocused()
  await page.getByRole('button', { name: 'E-poçtuma kod göndər' }).click()
  await page.getByLabel('E-poçtdakı 6 rəqəmli kod').fill(await codeFor(f))
  await noSeriousA11y(page, 'reset code')
  await page.getByRole('button', { name: 'Kodu təsdiqlə' }).click()
  await page.getByLabel('Yeni 4 rəqəmli PIN').fill('1379')
  await page.getByLabel('PIN-i təkrarlayın').fill('1378')
  await page.getByRole('button', { name: 'Yeni PIN ilə daxil ol' }).click()
  await expect(page.getByRole('alert')).toContainText('PIN-lər eyni deyil')
  await page.getByLabel('PIN-i təkrarlayın').fill('1379')
  await noSeriousA11y(page, 'new PIN')
  await page.getByRole('button', { name: 'Yeni PIN ilə daxil ol' }).click()
  await expect(page.locator('.memberrow', { hasText: 'Bərpa Demo' })).toBeVisible({ timeout: 15_000 })
  await expect(chip).toContainText('✓', { timeout: 15_000 })

  // turn it off again
  await chip.click()
  await page.getByRole('button', { name: 'PIN bərpasını söndür' }).click()
  await page.getByLabel('E-poçtdakı 6 rəqəmli kod').fill(await codeFor(f))
  await page.getByRole('button', { name: 'Kodu təsdiqlə' }).click()
  await expect(page.getByText('PIN bərpası söndürüldü', { exact: false })).toBeVisible()
  expect(errors).toEqual([])
})

for (const keep of ['server', 'local'] as const) {
  test(`on a device that already has data the person chooses which copy stays: ${keep}`, async ({ page }) => {
    test.setTimeout(60_000)
    const f = fin()
    await login(page, f)
    const chip = page.locator('.cloud')
    await expect(chip).toContainText('✓', { timeout: 15_000 })
    await chip.click()
    await page.getByLabel('E-poçt ünvanınız').fill(`d${f}@example.test`)
    await page.getByRole('button', { name: 'Razıyam, kod göndər' }).click()
    await page.getByLabel('E-poçtdakı 6 rəqəmli kod').fill(await codeFor(f))
    await page.getByRole('button', { name: 'Kodu təsdiqlə' }).click()
    await expect(page.getByText('PIN bərpası qoşuludur', { exact: false })).toBeVisible()
    await page.getByRole('button', { name: '← Geri' }).click()
    // a member that exists only on this device
    await page.route('**/api/backup/put', (r) => r.abort())
    await page.getByRole('button', { name: '+ Ailə üzvü əlavə et' }).click()
    await page.locator('#n').fill('Yalnız Cihazda')
    await page.locator('#f').fill(fin())
    await page.locator('section', { has: page.getByRole('heading', { name: 'Ailə üzvü əlavə et' }) }).getByRole('button', { name: 'Yadda saxla' }).click()
    await expect(page.locator('.memberrow', { hasText: 'Yalnız Cihazda' })).toBeVisible()
    await page.getByRole('button', { name: 'Çıxış' }).click()
    await page.locator('#fin').fill(f)
    await page.getByRole('button', { name: 'Davam et' }).click()
    await page.getByRole('button', { name: 'PIN-i unutmusunuz?' }).click()
    await page.getByRole('button', { name: 'E-poçtuma kod göndər' }).click()
    await page.getByLabel('E-poçtdakı 6 rəqəmli kod').fill(await codeFor(f))
    await page.getByRole('button', { name: 'Kodu təsdiqlə' }).click()
    await expect(page.getByRole('heading', { name: 'Hansı məlumat qalsın?' })).toBeFocused()
    await noSeriousA11y(page, 'copy choice')
    await page.getByRole('button', { name: keep === 'server' ? 'Serverdəki məlumat' : 'Bu cihazdakı məlumat' }).click()
    await page.getByLabel('Yeni 4 rəqəmli PIN').fill('1379')
    await page.getByLabel('PIN-i təkrarlayın').fill('1379')
    await page.getByRole('button', { name: 'Yeni PIN ilə daxil ol' }).click()
    await expect(page.getByRole('button', { name: 'Çıxış' })).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('.memberrow', { hasText: 'Yalnız Cihazda' })).toHaveCount(keep === 'server' ? 0 : 1)
  })
}

test('a device whose PIN was changed elsewhere stops saving and says why', async ({ page }) => {
  let puts = 0
  await page.route('**/api/backup/put', (r) => { puts++; return r.fulfill({ status: 403, json: { error: 'x' } }) })
  await login(page, fin())
  await expect(page.locator('.cloud')).toContainText('✕', { timeout: 15_000 })
  await expect(page.locator('.cloud')).toHaveAccessibleName(/PIN başqadır/)
  await page.getByRole('button', { name: '+ Ailə üzvü əlavə et' }).click()
  await page.locator('#n').fill('Demo')
  await page.locator('#f').fill(fin())
  await page.locator('section', { has: page.getByRole('heading', { name: 'Ailə üzvü əlavə et' }) }).getByRole('button', { name: 'Yadda saxla' }).click()
  await page.waitForTimeout(3000)
  expect(puts).toBe(1)
})

test('a wrong code is refused with a clear message', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.locator('#fin').fill(fin())
  await page.getByRole('button', { name: 'Davam et' }).click()
  await page.getByRole('button', { name: 'PIN-i unutmusunuz?' }).click()
  await page.getByRole('button', { name: 'E-poçtuma kod göndər' }).click()
  await page.getByLabel('E-poçtdakı 6 rəqəmli kod').fill('000000')
  await page.getByRole('button', { name: 'Kodu təsdiqlə' }).click()
  await expect(page.getByRole('alert')).toContainText('Kod səhvdir')
})

test('without an e-mail provider (as in production now) there is no reset button and the page says so', async ({ page }) => {
  await page.route('**/api/recovery/status', (r) => r.fulfill({ json: { enabled: false } }))
  await login(page, fin())
  await page.locator('.cloud').click()
  await expect(page.getByText('hələ qoşulmayıb. PIN-i unutmayın', { exact: false })).toBeVisible()
  await expect(page.getByLabel('E-poçt ünvanınız')).toHaveCount(0)
})
