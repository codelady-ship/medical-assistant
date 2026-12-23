import { expect, test } from '@playwright/test'

// Day 8 — server sign-in panel against a MOCKED core API (https://core.e2e.test, see .env.e2e). Synthetic data only.
const API = 'https://core.e2e.test'

test('server sign-in: phone → demo code → JWT → own dialysis sessions; token only in the header', async ({ page }) => {
  const seen: { url: string; auth?: string }[] = []
  await page.route(`${API}/**`, async (route) => {
    const req = route.request()
    seen.push({ url: req.url(), auth: req.headers()['authorization'] })
    const path = new URL(req.url()).pathname
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' }
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors })
    const body = (status: number, json: unknown) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(json) })
    if (path === '/api/v1/auth/otp/start') return body(202, { challengeId: 'c-1', expiresIn: 300, demoCode: true })
    if (path === '/api/v1/auth/otp/verify') {
      return JSON.parse(req.postData() ?? '{}').code === '246810'
        ? body(200, { accessToken: 'e2e.jwt.token', tokenType: 'Bearer', expiresIn: 900 })
        : body(401, { detail: 'Invalid or expired code' })
    }
    if (path === '/api/v1/me') return body(200, { id: 'u-1', roles: ['patient'], displayName: 'Demo Pasiyent Bir', phoneMasked: '+994 ••• •• 001' })
    if (path === '/api/v1/patients/me') return body(200, { id: 'p-1' })
    if (path === '/api/v1/patients/p-1/dialysis-sessions') return body(200, [
      // #68: a session entered by partner dialysis-centre staff (with the patient's dialysis-entry consent)
      { id: 's2', patientId: 'p-1', date: '2026-12-10', preWeightKg: 65, postWeightKg: 63, symptoms: [], source: 'CENTRE', verification: 'UNVERIFIED', version: 0 },
      { id: 's1', patientId: 'p-1', date: '2026-12-09', preWeightKg: 64, postWeightKg: 62, symptoms: [], source: 'CLINIC', verification: 'UNVERIFIED', version: 0 }])
    return body(404, {})
  })

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const panel = page.locator('section.core-login')
  await panel.scrollIntoViewIfNeeded()
  await expect(panel.getByRole('heading', { name: 'Server girişi (beta)' })).toBeVisible()

  await panel.getByLabel('Telefon nömrəsi').fill('+994 50 123 45 67')   // a real-looking number is refused locally
  await panel.getByRole('button', { name: 'Kod göndər' }).click()
  await expect(panel.getByRole('alert')).toContainText('+994000000xxx')
  expect(seen).toHaveLength(0)

  await panel.getByLabel('Telefon nömrəsi').fill('+994000000001')
  await panel.getByRole('button', { name: 'Kod göndər' }).click()
  await expect(panel.getByText('Demo rejimi: kod 246810')).toBeVisible()
  await panel.getByLabel('6 rəqəmli kod').fill('111111')
  await panel.getByRole('button', { name: 'Təsdiqlə' }).click()
  await expect(panel.getByRole('alert')).toContainText('Kod səhvdir')
  await panel.getByLabel('6 rəqəmli kod').fill('246810')
  await panel.getByRole('button', { name: 'Təsdiqlə' }).click()

  await expect(panel.getByText('Demo Pasiyent Bir kimi daxil olmusunuz (patient)')).toBeVisible()
  await expect(panel.getByText('2026-12-09: 64 → 62 kg · klinika')).toBeVisible()
  await expect(panel.getByText('2026-12-10: 65 → 63 kg · mərkəz')).toBeVisible()   // #68 source shown as centre
  await page.getByRole('button', { name: /English/ }).click()
  await expect(panel.getByText('2026-12-10: 65 → 63 kg · centre')).toBeVisible()
  await page.getByRole('button', { name: /Azərbaycanca/ }).click()
  const authed = seen.filter((s) => s.auth)
  expect(authed.length).toBeGreaterThan(0)
  expect(authed.every((s) => s.auth === 'Bearer e2e.jwt.token')).toBe(true)
  expect(seen.every((s) => !s.url.includes('e2e.jwt.token'))).toBe(true)

  await page.reload() // the session of this tab stays
  await expect(panel.getByText('Demo Pasiyent Bir kimi daxil olmusunuz (patient)')).toBeVisible()
  await panel.getByRole('button', { name: 'Serverdən çıx' }).click()
  await expect(panel.getByLabel('Telefon nömrəsi')).toBeVisible()
  expect(await page.evaluate(() => sessionStorage.getItem('core.session'))).toBeNull()
})
