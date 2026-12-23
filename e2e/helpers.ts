import { expect, type Page } from '@playwright/test'

export async function enterPin(page: Page, pin: string) {
  for (const d of pin) await page.locator('.keypad').getByRole('button', { name: d, exact: true }).click()
}

/** Tests share the demo FINs and one server, so a copy saved by another test would look like another device's newer data.
 *  They run as production does now: no server storage. Tests about the server copy use a new FIN each time, starting with SX. */
export async function noServerCopy(page: Page, fin = '') {
  if (!fin.startsWith('SX')) await page.route('**/api/backup/**', (r) => r.fulfill({ status: 503, json: { error: 'Server yaddaşı hələ qoşulmayıb' } }))
}
export const newFin = () => 'SX' + Math.random().toString(36).slice(2, 7).toUpperCase().padEnd(5, '0')

/** Prototype login (to be replaced by server auth in #2). FIN values are synthetic. */
export async function login(page: Page, fin: string, role: 'Ailə / pasiyent' | 'Həkim' | 'Psixoloq' | 'Admin (demo)' | 'Tədqiqatçı (demo)' | 'Aptekçi (demo)' | 'Tibb bacısı (demo)' = 'Ailə / pasiyent') {
  await noServerCopy(page, fin)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await page.getByRole('tab', { name: role }).click()
  await page.locator('#fin').fill(fin)
  await page.getByRole('button', { name: 'Davam et' }).click()
  await enterPin(page, '2580')
  await enterPin(page, '2580')
  await expect(page.getByRole('button', { name: 'Çıxış' })).toBeVisible({ timeout: 15_000 })
}

/** Switch user in the same browser, keeping this browser's local data (logout → login as another FIN). */
/** `known`: this FIN already has a PIN in this browser, so it is entered once (no confirmation step). */
export async function switchUser(page: Page, fin: string, role: 'Ailə / pasiyent' | 'Həkim' | 'Psixoloq' | 'Admin (demo)' | 'Tədqiqatçı (demo)' | 'Aptekçi (demo)' | 'Tibb bacısı (demo)', known = false) {
  await page.getByRole('button', { name: 'Çıxış' }).click()
  await page.getByRole('tab', { name: role }).click()
  await page.locator('#fin').fill(fin)
  await page.getByRole('button', { name: 'Davam et' }).click()
  await enterPin(page, '2580')
  if (!known) await enterPin(page, '2580')
  await expect(page.getByRole('button', { name: 'Çıxış' })).toBeVisible({ timeout: 15_000 })
}

export function collectErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  return errors
}
