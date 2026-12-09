import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { login } from './helpers'

// Elderly-friendly requirement: no serious/critical WCAG 2 A/AA violations (incl. colour contrast).
async function audit(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  const report = bad.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)
  expect(report, label).toEqual([])
}

test('landing (reduced motion) has no serious a11y violations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await audit(page, 'landing')
})

test('landing in high-contrast mode', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('medasist.contrast', '1'))
  await page.reload()
  await audit(page, 'landing contrast')
})

test('family home and member page', async ({ page }) => {
  await login(page, 'SYNA11Y')
  await audit(page, 'family home')
  await page.getByRole('button', { name: '+ Ailə üzvü əlavə et' }).click()
  await audit(page, 'add member')
})

test('family hub and admin plans (#5)', async ({ page }) => {
  await login(page, '7XYZ789')
  await page.getByRole('button', { name: /Ailə paneli/ }).click()
  await audit(page, 'family hub')
  await login(page, 'SYNADM1', 'Admin (demo)')
  await audit(page, 'admin plans')
})

test('admin specialists/clinics (#17) and researcher panel (#21)', async ({ page }) => {
  await login(page, 'SYNADM1', 'Admin (demo)')
  await expect(page.getByRole('heading', { name: 'Mütəxəssislərin yoxlanışı' })).toBeVisible()
  await audit(page, 'admin specialists')
  await login(page, 'SYNRES1', 'Tədqiqatçı (demo)')
  await expect(page.getByRole('heading', { name: 'Tədqiqat paneli (aqreqat)' })).toBeVisible()
  await audit(page, 'researcher panel')
})

test('doctor thresholds and alerts (#8)', async ({ page }) => {
  await login(page, 'SYNA11D', 'Həkim')
  await page.locator('#pf').fill('5ABC123')
  await page.locator('section', { has: page.getByRole('heading', { name: 'Pasiyenti tap' }) }).getByRole('button', { name: 'Göstər' }).click()
  await expect(page.getByRole('heading', { name: 'Pasiyentə xas hədlər' })).toBeVisible()
  await audit(page, 'doctor thresholds')
})

test('menu screens', async ({ page, isMobile }) => {
  await login(page, 'SYNA11Y')
  const nav = page.getByRole('navigation', { name: 'Menyu' })
  for (const name of ['Təlimlər', 'Psixoloq', 'Həkim tap', 'Elmi analiz', 'AI məsləhət']) {
    if (await nav.getByRole('button', { name }).isHidden()) await page.getByRole('button', { name: 'Ana səhifə' }).click()
    await nav.getByRole('button', { name }).click()
    await audit(page, `${name}${isMobile ? ' (mobile)' : ''}`)
  }
})

test('doctor desk', async ({ page }) => {
  await login(page, 'SYNA11D', 'Həkim')
  await audit(page, 'doctor home')
})

test('dialysis member page with trends, chat entry and preview', async ({ page }) => {
  await login(page, '7XYZ789')
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  await expect(page.getByRole('heading', { name: 'Trendlər' })).toBeVisible()
  await page.locator('.chatentry #chatmsg').fill('çəki əvvəl 64 sonra 62, təzyiq 140/85 sonra 125/78, nəbz 74')
  await page.locator('.chatentry').getByRole('button', { name: 'Oxu' }).click()
  await page.locator('.card.trends').getByText('Cədvəl kimi göstər').click()
  await audit(page, 'dialysis member page')
})

test('psychology patient card, chronic tracking and psychologist workspace (#12)', async ({ page }) => {
  test.setTimeout(90_000) // several logins + axe runs
  await login(page, '5ABC123')
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  await page.getByRole('region', { name: 'Xroniki xəstəlik izləmə' }).getByRole('button', { name: '+ Diabet' }).click()
  await expect(page.getByRole('region', { name: 'Psixoloji dəstək (məxfi)' })).toBeVisible()
  await audit(page, 'psychology patient card + chronic')
  await login(page, '1PSY002', 'Psixoloq')
  await expect(page.getByRole('heading', { name: 'Psixoloq iş sahəsi' })).toBeVisible()
  await audit(page, 'psychologist workspace')
})

test('e-prescription panel, supply request card and pharmacy desk (#13, #18)', async ({ page }) => {
  test.setTimeout(90_000) // several logins + axe runs
  await login(page, '1DOC001', 'Həkim')
  await page.locator('#pf').fill('5ABC123')
  await page.locator('section', { has: page.getByRole('heading', { name: 'Pasiyenti tap' }) }).getByRole('button', { name: 'Göstər' }).click()
  await expect(page.getByRole('region', { name: 'E-resept' })).toBeVisible()
  await audit(page, 'e-prescription panel (doctor)')
  await login(page, '5ABC123')
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  await expect(page.getByRole('region', { name: 'Dərman tapılmır? Aptekdən sorğu' })).toBeVisible()
  await audit(page, 'supply request card')
  await login(page, '1APT001', 'Aptekçi (demo)')
  await expect(page.getByRole('region', { name: 'Aptek paneli' })).toBeVisible()
  await audit(page, 'pharmacy desk')
})
