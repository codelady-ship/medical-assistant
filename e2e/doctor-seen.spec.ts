import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { collectErrors, login, switchUser } from './helpers'

// #66 doctor-seen status and empty states. Synthetic demo: patient 5ABC123 ("Nənə (demo)"),
// owner 7XYZ789, doctor SYNDOC6. The seeded danger notice is used; clinical logic is unchanged.
test.setTimeout(120_000)

test('family sees "no doctor" → doctor acknowledges → family sees "seen by doctor"; limits gap explained', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, '7XYZ789')

  // before any doctor: explained empty state, and the alert says no doctor is connected
  await page.getByRole('button', { name: /Ailə paneli/ }).click()
  const hubAlerts = page.locator('.card.hub-alerts')
  await expect(hubAlerts).toContainText('Həkim hələ qoşulmayıb')
  await page.getByRole('button', { name: '← Geri' }).first().click()
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  const gap = page.getByRole('note').filter({ hasText: 'Həkim hələ qoşulmayıb' })
  await expect(gap).toBeVisible()
  await expect(gap).toContainText('yalnız sizə və yaxınlarınıza')
  await expect(gap.locator('a[href="tel:103"]')).toBeVisible()
  const a11y = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(a11y.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([])

  // doctor opens the patient and acknowledges the alert
  await switchUser(page, 'SYNDOC6', 'Həkim')
  await page.locator('#pf').fill('5ABC123')
  await page.locator('section', { has: page.getByRole('heading', { name: 'Pasiyenti tap' }) }).getByRole('button', { name: 'Göstər' }).click()
  await page.locator('.card.doctoralerts').getByRole('button', { name: 'Qəbul etdim' }).click()
  // the doctor does not get the family's empty-state card
  await expect(page.getByRole('note').filter({ hasText: 'Həkim hələ' })).toHaveCount(0)

  // family: "seen by doctor" with a time, and the gap is now "no limits yet"
  await switchUser(page, '7XYZ789', 'Ailə / pasiyent', true)
  await page.getByRole('button', { name: /Ailə paneli/ }).click()
  await expect(hubAlerts).toContainText('Həkim gördü (')
  await page.getByRole('button', { name: '← Geri' }).first().click()
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  await expect(page.getByRole('note').filter({ hasText: 'Həkim hələ hədd təyin etməyib' })).toBeVisible()
  await expect(page.getByRole('note').filter({ hasText: 'Həkim hələ qoşulmayıb' })).toHaveCount(0)

  // the patient's unread banner also shows it, and EN translates it
  await switchUser(page, '5ABC123', 'Ailə / pasiyent')
  await expect(page.locator('.alertbox.alarm')).toContainText('Həkim gördü (')
  await page.getByRole('button', { name: 'EN — English' }).click()
  await expect(page.locator('.alertbox.alarm')).toContainText('Seen by doctor (')
  expect(errors).toEqual([])
})
