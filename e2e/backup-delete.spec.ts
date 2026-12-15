import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { collectErrors, enterPin, login, switchUser } from './helpers'

// #80 the signed-in person deletes the encrypted server copy; automatic saving stays off until they
// turn it on again. Synthetic 7-char values, unique per run so desktop/mobile/retries never collide.
const fin = () => 'SY' + Math.random().toString(36).slice(2, 7).toUpperCase().padEnd(5, '0')

async function noSeriousA11y(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id), label).toEqual([])
}

test('delete the server copy, it stays deleted after a new sign-in, then turn saving back on', async ({ page }) => {
  const errors = collectErrors(page)
  const f = fin()
  await login(page, f)
  const chip = page.locator('.cloud')
  await expect(chip).toContainText('✓', { timeout: 15_000 })
  await chip.click()

  // cancel changes nothing
  await page.getByRole('button', { name: 'Serverdəki nüsxəni sil' }).click()
  await expect(page.getByText('geri qaytarmaq olmayacaq', { exact: false })).toBeVisible()
  await expect(page.getByText('indiki PIN lazım olacaq', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ləğv et' })).toBeFocused()
  await noSeriousA11y(page, 'delete confirmation')
  await page.getByRole('button', { name: 'Ləğv et' }).click()
  await expect(page.getByRole('button', { name: 'Serverdəki nüsxəni sil' })).toBeFocused()
  await expect(chip).toContainText('✓')

  await page.getByRole('button', { name: 'Serverdəki nüsxəni sil' }).click()
  await page.getByRole('button', { name: 'Bəli, nüsxəni sil' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Serverdəki nüsxə silinib' })).toBeFocused()
  await expect(chip).toContainText('–')
  await noSeriousA11y(page, 'after deletion')

  // signing in again tries to save: the server refuses and the app shows that saving is off
  await page.getByRole('button', { name: 'Çıxış' }).click()
  await page.locator('#fin').fill(f)
  await page.getByRole('button', { name: 'Davam et' }).click()
  await enterPin(page, '2580')
  await expect(chip).toContainText('–', { timeout: 15_000 })

  await chip.click()
  await page.getByRole('button', { name: 'Serverdə saxlamanı yenidən aç' }).click()
  await expect(page.getByText('Serverdə saxlama yenidən açıldı.')).toBeVisible()
  await expect(chip).toContainText('✓')
  // back returns to the sign it was opened from
  await page.getByRole('button', { name: '← Geri' }).click()
  await expect(chip).toBeFocused()
  expect(errors).toEqual([])
})

test('a failed deletion says so and does not pretend the copy is gone', async ({ page }) => {
  await login(page, fin())
  await expect(page.locator('.cloud')).toContainText('✓', { timeout: 15_000 })
  await page.route('**/api/backup/delete', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"x"}' }))
  await page.locator('.cloud').click()
  await page.getByRole('button', { name: 'Serverdəki nüsxəni sil' }).click()
  await page.getByRole('button', { name: 'Bəli, nüsxəni sil' }).click()
  await expect(page.getByRole('alert')).toContainText('Alınmadı')
  await expect(page.getByRole('button', { name: 'Serverdəki nüsxəni sil' })).toBeVisible()
  await expect(page.locator('.cloud')).not.toContainText('–')
})

test('signing out during a deletion does not switch off the next person\'s backup', async ({ page }) => {
  await login(page, fin())
  const chip = page.locator('.cloud')
  await expect(chip).toContainText('✓', { timeout: 15_000 })
  let release = () => {}
  const held = new Promise<void>((r) => { release = r })
  await page.route('**/api/backup/delete', async (r) => { await held; await r.continue() })
  await chip.click()
  await page.getByRole('button', { name: 'Serverdəki nüsxəni sil' }).click()
  const sent = page.waitForRequest('**/api/backup/delete')
  await page.getByRole('button', { name: 'Bəli, nüsxəni sil' }).click()
  await sent
  await switchUser(page, fin(), 'Ailə / pasiyent')
  const answered = page.waitForResponse('**/api/backup/delete')
  release()
  await answered
  await expect(chip).toContainText('✓', { timeout: 15_000 })
})

test('a copy made with another PIN: the message says so', async ({ page }) => {
  await login(page, fin())
  await page.route('**/api/backup/delete', (r) => r.fulfill({ status: 403, contentType: 'application/json', body: '{"error":"x"}' }))
  await page.locator('.cloud').click()
  await page.getByRole('button', { name: 'Serverdəki nüsxəni sil' }).click()
  await page.getByRole('button', { name: 'Bəli, nüsxəni sil' }).click()
  await expect(page.getByRole('alert')).toContainText('başqa PIN')
})

test('linking a computer works while server saving is off and says the data did not move', async ({ page, request }) => {
  await login(page, fin())
  await expect(page.locator('.cloud')).toContainText('✓', { timeout: 15_000 })
  await page.locator('.cloud').click()
  await page.getByRole('button', { name: 'Serverdəki nüsxəni sil' }).click()
  await page.getByRole('button', { name: 'Bəli, nüsxəni sil' }).click()
  await expect(page.locator('.cloud')).toContainText('–')
  const pub = await page.evaluate(async () => {
    const k = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey'])
    return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey))))
  })
  const { code } = await (await request.post('/api/link/new', { data: { pub } })).json()
  await page.getByRole('navigation', { name: 'Menyu' }).getByRole('button', { name: '💻 Web' }).click()
  await page.locator('#lc').fill(code)
  await page.getByRole('button', { name: 'Təsdiqlə' }).click()
  await expect(page.getByText('məlumat kompüterə köçmədi', { exact: false })).toBeVisible()
})

test('signed out, the note has no delete button', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Məlumatlarınız: kim görür, harada saxlanır?' }).click()
  await expect(page.getByRole('heading', { level: 3, name: 'Silmə tələbi' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Serverdəki nüsxəni sil' })).toHaveCount(0)
})
