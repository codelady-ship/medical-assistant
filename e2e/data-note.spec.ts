import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { collectErrors, login } from './helpers'

// #64 data note: reachable from the login area and from the consent (research participation) card.
// Synthetic 7-char values only, never real FINs.

async function noSeriousA11y(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  expect(bad.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`), label).toEqual([])
}

test('login area link opens the data note (AZ → EN), back returns to landing', async ({ page }) => {
  const errors = collectErrors(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await page.getByRole('button', { name: 'Məlumatlarınız: kim görür, harada saxlanır?' }).click()

  const title = page.getByRole('heading', { level: 2, name: 'Məlumatlarınız: kim görür, harada saxlanır' })
  await expect(title).toBeVisible()
  await expect(title).toBeFocused()
  for (const h of ['Kim nəyi görür', 'Harada saxlanır', 'Razılığı necə geri götürmək olar', 'Silmə tələbi']) {
    await expect(page.getByRole('heading', { level: 3, name: h })).toBeVisible()
  }
  await expect(page.getByText('Admin tibbi qeydləri görmür', { exact: false })).toBeVisible()
  await expect(page.getByText('Bu hüquqi sənəd deyil', { exact: false })).toBeVisible()
  // landing content is not shown behind the page
  await expect(page.locator('#login')).toHaveCount(0)
  await noSeriousA11y(page, 'data note AZ')

  await page.getByRole('button', { name: 'EN — English' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Your data: who sees it, where it is stored' })).toBeVisible()
  await expect(page.getByText('Admins do not see medical records', { exact: false })).toBeVisible()
  await expect(page.getByText('This is not a legal document', { exact: false })).toBeVisible()

  await page.getByRole('button', { name: '← Back' }).click()
  await expect(page.locator('#login')).toBeVisible()
  expect(errors).toEqual([])
})

test('data note in high contrast and at the largest text size has no serious a11y violations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.evaluate(() => { localStorage.setItem('medasist.contrast', '1'); localStorage.setItem('medasist.size', '30') })
  await page.reload()
  await page.getByRole('button', { name: 'Məlumatlarınız: kim görür, harada saxlanır?' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Məlumatlarınız: kim görür, harada saxlanır' })).toBeVisible()
  await noSeriousA11y(page, 'data note contrast + large text')
  const back = page.getByRole('button', { name: '← Geri' })
  await expect(back).toBeInViewport()
})

test('consent card links to the data note; keyboard works', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, 'SYNDN01')
  await page.getByRole('button', { name: '+ Ailə üzvü əlavə et' }).click()
  await page.locator('#n').fill('Demo Üzv')
  await page.locator('#f').fill('SYNDN02')
  const addForm = page.locator('section', { has: page.getByRole('heading', { name: 'Ailə üzvü əlavə et' }) })
  await addForm.getByRole('button', { name: 'Yadda saxla' }).click()

  const consent = page.locator('section', { has: page.getByRole('heading', { name: 'Tədqiqatda iştirak (könüllü)' }) })
  const link = consent.getByRole('button', { name: 'Məlumatlarınız: kim görür, harada saxlanır?' })
  await link.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 2, name: 'Məlumatlarınız: kim görür, harada saxlanır' })).toBeFocused()
  // signed-in home panels are hidden while the note is open
  await expect(consent).toHaveCount(0)
  await page.getByRole('button', { name: '← Geri' }).click()
  await expect(page.locator('section', { has: page.getByRole('heading', { name: 'Tədqiqatda iştirak (könüllü)' }) })).toBeVisible()
  expect(errors).toEqual([])
})
