// Regenerates the README screenshots from a LOCAL build (never production): npm run build, then
// `npx vite preview --port 4173` in another terminal, then `node scripts/readme-screenshots.mjs`.
// Synthetic demo logins only.
import { chromium } from '@playwright/test'

const BASE = process.env.SHOT_BASE ?? 'http://localhost:4173'
const OUT = 'docs/screenshots'

async function pin(page) {
  for (let i = 0; i < 2; i++) for (const d of '2580') await page.locator('.keypad').getByRole('button', { name: d, exact: true }).click()
}

async function login(page, fin, role) {
  await page.goto(BASE)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await page.getByRole('tab', { name: role }).click()
  await page.locator('#fin').fill(fin)
  await page.getByRole('button', { name: 'Davam et' }).click()
  await pin(page)
  await page.getByRole('button', { name: 'Çıxış' }).waitFor({ timeout: 15000 })
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(800)
}

const browser = await chromium.launch()
const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' })

let p = await desktop.newPage()
await p.goto(BASE); await p.waitForTimeout(1500)
await p.screenshot({ path: `${OUT}/landing-desktop.png` })
await p.locator('#login').scrollIntoViewIfNeeded(); await p.waitForTimeout(500)
await p.locator('#login').screenshot({ path: `${OUT}/login.png` })
await login(p, '7XYZ789', 'Ailə / pasiyent')
await p.screenshot({ path: `${OUT}/family-dashboard.png` })
await login(p, 'DOC1234', 'Həkim')
await p.screenshot({ path: `${OUT}/doctor-dashboard.png` })
await login(p, 'ADM0001', 'Admin (demo)')
await p.screenshot({ path: `${OUT}/admin-dashboard.png` })

p = await mobile.newPage()
await p.goto(BASE); await p.waitForTimeout(1500)
await p.screenshot({ path: `${OUT}/landing-mobile.png` })
await login(p, '7XYZ789', 'Ailə / pasiyent')
await p.screenshot({ path: `${OUT}/family-mobile.png` })

await browser.close()
console.log('screenshots written to', OUT)
