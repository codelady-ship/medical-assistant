import { expect, test, type Page } from '@playwright/test'
import { login } from './helpers'

// B240: vite preview serves the headers of vercel.json (see vite.config.ts), so this checks the production policy.
async function cspViolations(page: Page) {
  const seen: string[] = []
  await page.exposeFunction('__csp', (v: string) => { seen.push(v) })
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) =>
    (window as unknown as { __csp: (v: string) => void }).__csp(`${e.effectiveDirective} ${e.blockedURI}`)))
  return seen
}

test('pages are served with the security headers', async ({ request }) => {
  const h = (await request.get('/')).headers()
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'")
  expect(h['content-security-policy']).not.toMatch(/unsafe-(inline|eval)/)
  expect(h['x-content-type-options']).toBe('nosniff')
  expect(h['x-frame-options']).toBe('DENY')
})

test('the app itself never violates the policy, and an injected inline script does not run', async ({ page }) => {
  const seen = await cspViolations(page)
  await login(page, 'SYNCSP1')
  const nav = page.getByRole('navigation', { name: 'Menyu' })
  for (const name of ['Təlimlər', 'Psixoloq', 'Həkim tap', 'Elmi analiz', '💻 Web', 'AI məsləhət']) {
    if (await nav.getByRole('button', { name }).isHidden()) await page.getByRole('button', { name: 'Ana səhifə' }).click()
    await nav.getByRole('button', { name }).click()
    await expect(page.locator('main').getByRole('heading').first(), name).toBeVisible()
  }
  expect(seen).toEqual([])

  await page.evaluate(() => {
    const s = document.createElement('script')
    s.textContent = 'window.__pwned = true'
    document.body.append(s)
  })
  await expect.poll(() => seen.some((v) => v.startsWith('script-src'))).toBe(true)
  expect(await page.evaluate(() => '__pwned' in window)).toBe(false)
})
