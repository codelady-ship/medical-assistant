import { expect, test } from '@playwright/test'
import { collectErrors, login, switchUser } from './helpers'

// several user switches per test (each derives keys from the PIN)
test.setTimeout(120_000)

// #12 — psychology workspace: explicit patient grant, note tiers, homework, crisis protocol, chronic templates.
// Synthetic FINs: patient 5ABC123 ("Nənə (demo)"), owner 7XYZ789, psychologist 1PSY002, doctor 1DOC001.

test('patient grants a psychologist; tiers decide what the patient, family and doctor see', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, '5ABC123')
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  const card = page.getByRole('region', { name: 'Psixoloji dəstək (məxfi)' })
  await card.getByLabel('Mütəxəssisin FİN kodu').fill('1DOC001')
  await card.getByRole('button', { name: 'Psixoloqa giriş ver' }).click()
  await expect(card.getByRole('alert')).toContainText('yalnız psixoloqla')
  await card.getByLabel('Mütəxəssisin FİN kodu').fill('1PSY002')
  await card.getByRole('button', { name: 'Psixoloqa giriş ver' }).click()
  await expect(card.getByRole('list', { name: 'Verilmiş icazələr' })).toContainText('Leyla Həsənova (demo) — psixoloji qeydlər')

  await switchUser(page, '1PSY002', 'Psixoloq')
  const ws = page.getByRole('region', { name: 'Psixoloq iş sahəsi' })
  await expect(ws.getByLabel('Pasiyent')).toContainText('Nənə (demo)')
  await ws.getByLabel('Qeyd', { exact: true }).fill('Demo şəxsi klinik müşahidə')
  await ws.getByRole('button', { name: 'Qeydi saxla' }).click()
  await ws.getByLabel('Qeydin səviyyəsi').selectOption('shared-summary')
  await ws.getByLabel('Qeyd', { exact: true }).fill('Demo paylaşılan xülasə: yuxu rejimi üzərində işləyirik')
  await ws.getByRole('button', { name: 'Qeydi saxla' }).click()
  // crisis words in a note → the protocol appears immediately, independent of AI
  await ws.getByLabel('Qeyd', { exact: true }).fill('pasiyent dedi ki yaşamaq istəmirəm')
  await expect(ws.getByRole('alert')).toContainText('Böhran protokolu')
  await expect(ws.getByRole('link', { name: /112/ })).toHaveAttribute('href', 'tel:112')
  await ws.getByLabel('Qeyd', { exact: true }).fill('')
  await ws.getByLabel('Ev tapşırığı').fill('Demo yuxu gündəliyi')
  await ws.getByRole('button', { name: 'Tapşırıq ver' }).click()
  await expect(ws.getByRole('list', { name: 'Psixoloji qeydlər' }).getByRole('listitem')).toHaveCount(2)

  await switchUser(page, '5ABC123', 'Ailə / pasiyent', true)
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  const shared = page.getByRole('list', { name: 'Paylaşılan psixoloji qeydlər' })
  await expect(shared).toContainText('Demo paylaşılan xülasə')
  await expect(shared).not.toContainText('şəxsi klinik')
  await page.getByRole('list', { name: 'Ev tapşırıqlarım' }).getByRole('button', { name: 'Edildi' }).click()
  await expect(page.getByRole('list', { name: 'Ev tapşırıqlarım' })).toContainText('edildi')

  // the family account owner and an ungranted doctor see nothing — not even that it exists
  await switchUser(page, '7XYZ789', 'Ailə / pasiyent')
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  await expect(page.getByRole('region', { name: 'Psixoloji dəstək (məxfi)' })).toHaveCount(0)
  await expect(page.locator('main')).not.toContainText('yuxu rejimi')
  expect(errors).toEqual([])
})

test('chronic template shows latest values and keeps risk calculators off', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, '7XYZ789')
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  const card = page.getByRole('region', { name: 'Xroniki xəstəlik izləmə' })
  await card.getByRole('button', { name: '+ Hipertoniya' }).click()
  const table = card.getByRole('table', { name: 'Hipertoniya' })
  await expect(table).toContainText('Sistolik təzyiq')
  await expect(table).toContainText('mmHg')
  await expect(card.getByRole('button', { name: '+ Hipertoniya' })).toHaveCount(0)
  await expect(card.getByRole('note')).toContainText('SCORE2, FINDRISC, KDIGO')
  await expect(card.getByRole('note')).toContainText('söndürülüb')
  expect(errors).toEqual([])
})
