import { expect, test } from '@playwright/test'
import { collectErrors, login, switchUser } from './helpers'

test.setTimeout(150_000)

// #18 — approved prescription → patient QR (opaque token) → pharmacist of a verified pharmacy dispenses, never more than allowed.
// Synthetic FINs: doctor 1DOC001, patient 5ABC123 ("Nənə (demo)"), pharmacist 1APT001 (verified), 1APT002 (unverified).

test('QR dispensing is bounded, a FIN opens nothing, an unverified pharmacy cannot dispense', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, '1DOC001', 'Həkim')
  await page.locator('#pf').fill('5ABC123')
  await page.locator('section', { has: page.getByRole('heading', { name: 'Pasiyenti tap' }) }).getByRole('button', { name: 'Göstər' }).click()
  const rx = page.getByRole('region', { name: 'E-resept' })
  await rx.getByLabel('Dərman', { exact: true }).fill('Demo-Metformin')
  await rx.getByLabel('Təsiredici maddə').fill('metformin')
  await rx.getByLabel('Doza').fill('500 mg')
  await rx.getByLabel('Qəbul rejimi').fill('gündə 2 dəfə')
  await rx.getByLabel('Etibarlıdır (tarixədək)').fill(new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10))
  await rx.getByRole('button', { name: 'Qaralamanı saxla' }).click()
  await rx.getByRole('list', { name: 'Reseptlər' }).getByRole('button', { name: 'Təsdiqlə' }).click()
  await expect(rx).toContainText('təsdiqlənib')
  // the prescriber cannot make the patient's QR
  await expect(rx.getByRole('button', { name: /QR/ })).toHaveCount(0)

  await switchUser(page, '5ABC123', 'Ailə / pasiyent')
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  const mine = page.getByRole('region', { name: 'E-resept' })
  await mine.getByRole('button', { name: 'Aptek üçün QR yarat' }).click()
  await expect(mine.getByRole('img', { name: /Resept QR kodu/ })).toBeVisible()
  const code = (await mine.getByTestId('qr-text').textContent())!.trim()
  expect(code).toMatch(/^MA1:[0-9a-z]{32}$/)
  expect(code).not.toContain('5ABC123')

  await switchUser(page, '1APT002', 'Aptekçi (demo)')
  const desk = page.getByRole('region', { name: 'Aptek paneli' })
  await desk.getByLabel('QR kodu').fill(code)
  await desk.getByRole('button', { name: 'Yoxla' }).click()
  await expect(desk.getByRole('alert')).toContainText('Aptek yoxlanmayıb')

  await switchUser(page, '1APT001', 'Aptekçi (demo)')
  await desk.getByLabel('QR kodu').fill('5ABC123')
  await desk.getByRole('button', { name: 'Yoxla' }).click()
  await expect(desk.getByRole('alert')).toContainText('QR tapılmadı')
  await desk.getByLabel('QR kodu').fill(code)
  await desk.getByRole('button', { name: 'Yoxla' }).click()
  const info = desk.getByRole('group', { name: 'Resept məlumatı' })
  await expect(info).toContainText('Demo-Metformin')
  await expect(info).not.toContainText('Nənə')
  const total = Number((await info.textContent())!.match(/Qalıb: (\d+)/)![1])
  await desk.getByLabel('Verilən miqdar').fill(String(total + 1))
  await desk.getByRole('button', { name: 'Burax' }).click()
  await expect(desk.getByRole('status').last()).toContainText(`yalnız ${total}`)
  await desk.getByLabel('Verilən miqdar').fill(String(total))
  await desk.getByRole('button', { name: 'Burax' }).click()
  await expect(desk.getByRole('status').last()).toContainText('Buraxılış qeyd edildi')
  await expect(info).toHaveCount(0) // closed after the dispense: a second press cannot record it again
  await desk.getByRole('button', { name: 'Yoxla' }).click()
  await expect(info).toContainText('Qalıb: 0')

  await switchUser(page, '5ABC123', 'Ailə / pasiyent', true)
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  await expect(page.getByRole('region', { name: 'E-resept' })).toContainText(`Verilib: ${total} / ${total}`)
  expect(errors).toEqual([])
})

test('supply request: patient asks, pharmacy moves it forward, patient sees the status', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, '5ABC123', 'Ailə / pasiyent')
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  const card = page.getByRole('region', { name: 'Dərman tapılmır? Aptekdən sorğu' })
  await expect(card.getByLabel('Aptek')).not.toContainText('Yoxlanmamış')
  await card.getByLabel('Dərman', { exact: true }).fill('Demo-İnsulin')
  await card.getByRole('button', { name: 'Sorğu göndər' }).click()
  await expect(card.getByRole('list', { name: 'Dərman sorğularım' })).toContainText('sorğu göndərilib')

  await switchUser(page, '1APT001', 'Aptekçi (demo)')
  const reqs = page.getByRole('list', { name: 'Aptekə gələn sorğular' })
  await reqs.getByRole('button', { name: 'aptek qəbul etdi' }).click()
  await reqs.getByRole('button', { name: 'aptekdə hazırdır' }).click()
  await expect(reqs).toContainText('aptekdə hazırdır')

  await switchUser(page, '5ABC123', 'Ailə / pasiyent', true)
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  const mine = page.getByRole('list', { name: 'Dərman sorğularım' })
  await expect(mine).toContainText('aptekdə hazırdır')
  await expect(mine.getByRole('button', { name: 'Ləğv et' })).toHaveCount(0)
  expect(errors).toEqual([])
})
