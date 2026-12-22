import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { collectErrors, login, switchUser } from './helpers'

test.setTimeout(60_000)
const ok = async (page: Page) => {
  expect((await new AxeBuilder({ page }).include('.paincard').withTags(['wcag2a', 'wcag2aa']).analyze()).violations.map((v) => v.id)).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
}

test('a relative shows where it hurts for a patient who cannot speak; the doctor and the nurse see it', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, '3QZD456', 'Ailə / pasiyent')
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  const card = page.locator('.paincard')
  await card.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(card.getByRole('alert')).toContainText('Ağrıyan yerə toxunun')

  await card.locator('[data-place="front:lower"]').click()
  // seen from the front, the patient's right shoulder is on the left of the picture; from behind it is on the right
  const x = async (k: string) => (await card.locator(`[data-place="${k}"]`).boundingBox())!.x
  expect(await x('front:shoulder:R')).toBeLessThan(await x('front:shoulder:L'))
  await card.getByRole('button', { name: 'Arxa', exact: true }).click()
  expect(await x('back:shoulder:R')).toBeGreaterThan(await x('back:shoulder:L'))
  await card.getByText('Yerlər siyahı ilə').click()
  await card.getByRole('button', { name: 'sol diz (arxa)' }).press('Enter') // the same without the picture
  await expect(card.getByText('Seçilib:')).toContainText('qarnın aşağısı, sol diz (arxa)')
  await card.getByRole('button', { name: 'Deyə bilmir' }).click()
  await card.getByLabel('inildəyir').check()
  await expect(card.getByRole('link', { name: /103/ })).toHaveCount(0)
  await ok(page)
  await card.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(card.locator('.painlog li')).toContainText(['qarnın aşağısı, sol diz (arxa) · Deyə bilmir'])
  await expect(card.locator('.painlog')).toContainText('yaxını: Qızı (demo)')
  await expect(card.getByText('Saxlanıldı.')).toBeVisible()
  await card.getByLabel(/öz sözləri/).fill('nəfəsi daralır')
  await expect(card.getByText('Saxlanıldı.')).toHaveCount(0) // not beside something unsaved
  await expect(card.getByRole('link', { name: /103/ }).last()).toBeInViewport()
  await card.getByLabel(/öz sözləri/).fill('')

  await card.getByRole('button', { name: 'Dözülməz' }).click()
  await expect(card.getByRole('link', { name: /103/ }).first()).toBeVisible()
  await card.getByRole('button', { name: 'Ön', exact: true }).click()
  await card.locator('[data-place="front:head"]').click()
  await card.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(card.getByRole('link', { name: /103/ }).last()).toBeInViewport()
  await card.locator('[data-place="front:hand:L"]').click()
  await card.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(card.locator('.painlog li').first()).toContainText('sol əl · gücü qeyd edilməyib') // not the same as "cannot say"
  await expect(card.getByRole('link', { name: /103/ }).last()).toBeInViewport() // an ordinary note does not remove it
  await card.locator('.painlog li').first().getByRole('button', { name: 'Səhv yazılıb: sol əl' }).click()
  await expect(card.getByRole('button', { name: 'Xeyr, saxla' })).toBeFocused() // a double tap keeps the note
  await card.getByRole('button', { name: 'Xeyr, saxla' }).click()
  await expect(card.locator('.painlog .off')).toHaveCount(0)
  await card.locator('.painlog li').first().getByRole('button', { name: 'Səhv yazılıb: sol əl' }).click()
  await card.getByRole('button', { name: 'Bəli, səhv kimi işarələ' }).click()
  await expect(card.locator('.painlog .off')).toContainText('səhv kimi işarələnib')
  await ok(page)

  await switchUser(page, 'SYNDOC1', 'Həkim')
  await page.locator('#pf').fill('5ABC123'); await page.locator('#pf').press('Enter')
  await expect(card.locator('.painlog')).toContainText('inildəyir')
  await expect(card.getByRole('button')).toHaveCount(0) // read only
  await switchUser(page, '5ABC123', 'Ailə / pasiyent') // a relative on the patient's own phone
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  await expect(card.getByLabel('inildəyir')).toHaveCount(0)
  await card.locator('[data-place="front:neck"]').click()
  await card.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(card.getByRole('alert')).toContainText('Bunu kimin doldurduğunu seçin')
  await expect(card.locator('#pain-who')).toBeFocused() // #106: the question is at the top of the card, off the screen on a phone
  await expect(card.locator('#pain-who')).toBeInViewport()
  await expect(card.getByLabel(/Adınız/)).toHaveCount(0) // the patient fills it in: no name to ask
  await card.getByRole('button', { name: 'Yaxını', exact: true }).click()
  await card.getByLabel(/Adınız/).fill('Oğlu (demo)') // #106: a relative on the patient's login can say who they are
  await card.getByLabel('inildəyir').check()
  await ok(page)
  await card.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(card.locator('.painlog li').first()).toContainText('yaxını: Oğlu (demo)')
  await expect(card.getByLabel(/Adınız/)).toHaveCount(0) // cleared with the form; the next note asks again
  await switchUser(page, '4NRS004', 'Tibb bacısı (demo)')
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  await expect(card.locator('.painlog')).toContainText('qarnın aşağısı')
  // #103 the nurse's self-typed name: no mark for her, a mark for the doctor
  await card.locator('[data-place="front:head"]').click()
  await card.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(card.locator('.painlog li').first()).toContainText('tibb bacısı: Nigar demo')
  await expect(card.locator('.painlog')).not.toContainText('ad yoxlanmayıb')
  await switchUser(page, 'SYNDOC1', 'Həkim', true)
  await page.locator('#pf').fill('5ABC123'); await page.locator('#pf').press('Enter')
  await expect(card.locator('.painlog li').first()).toContainText('tibb bacısı: Nigar demo ad yoxlanmayıb')
  await ok(page)
  await switchUser(page, '4NRS004', 'Tibb bacısı (demo)', true)
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  await page.locator('.navright button', { hasText: /^EN$/ }).click()
  await expect(card.getByRole('heading', { name: 'Where does it hurt?' })).toBeVisible()
  await expect(card.locator('.painlog')).toContainText('left knee (back)')
  await ok(page)
  expect(errors).toEqual([])
})
