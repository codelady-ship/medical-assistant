import { expect, type Page } from '@playwright/test'

export async function enterPin(page: Page, pin: string) {
  for (const d of pin) await page.locator('.keypad').getByRole('button', { name: d, exact: true }).click()
}

/** Prototype login (to be replaced by server auth in #2). FIN values are synthetic. */
export async function login(page: Page, fin: string, role: 'Ailə / pasiyent' | 'Həkim' | 'Psixoloq' | 'Admin (demo)' | 'Tədqiqatçı (demo)' | 'Aptekçi (demo)' | 'Tibb bacısı (demo)' = 'Ailə / pasiyent') {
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
