import { expect, test } from '@playwright/test'
import { login } from './helpers'

test.setTimeout(90_000)

test('psychologist chat: help numbers appear at once, before the AI answers and also when it refuses', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((ok) => { release = ok })
  let n = 0
  await page.route('**/api/psych/turn', async (r) => {
    if (++n === 1) { await held; return r.fulfill({ status: 429, json: { error: 'Çox sorğu göndərildi. 5 dəqiqə sonra yenidən cəhd edin. Təcili haldırsa, dərhal 103-ə zəng edin.' } }) }
    return r.fulfill({ json: { reply: 'Sizi eşidirəm.', evidenceQuestion: null, explore: null, crisis: n === 2 ? 'child' : null } })
  })
  await login(page, '5ABC123')
  await page.getByRole('button', { name: 'Psixoloq', exact: true }).click()
  await page.getByRole('button', { name: 'Yeni seans başlat' }).click()
  const say = async (text: string) => { await page.getByLabel('Mesaj', { exact: true }).fill(text); await page.getByRole('button', { name: 'Göndər', exact: true }).click() }
  const self = page.locator('.wachat a[href="tel:103"].callbtn'), child = page.locator('.wachat a[href="tel:116111"]')

  await say('Yaşamaq istəmirəm')
  await expect(page.getByText('Psixoloq düşünür…')).toBeVisible() // the AI has not answered yet
  await expect(self).toBeVisible()
  release()
  await expect(page.getByRole('alert')).toContainText('103')
  await expect(self).toBeVisible()

  await say('Dünən uşağımı vurdum')
  await expect(page.getByText('Sizi eşidirəm.')).toBeVisible()
  await expect(child).toHaveCount(1) // the answer carries the same warning: shown once

  await say('Bu gün yaxşı yatdım')
  await expect(page.getByText('Sizi eşidirəm.')).toHaveCount(2)
  await expect(page.locator('.wachat .alertbox')).toHaveCount(2) // an ordinary message adds no warning
})

test('psychologist chat: help stays visible when a photo is sent with crisis words and cannot be read', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((ok) => { release = ok })
  await page.route('**/api/evidence/read-file', async (r) => { await held; return r.fulfill({ status: 502, json: { error: 'Xidmət cavab vermədi.' } }) })
  await login(page, '5ABC123')
  await page.getByRole('button', { name: 'Psixoloq', exact: true }).click()
  await page.getByRole('button', { name: 'Yeni seans başlat' }).click()
  const help = page.locator('.wahelp a[href="tel:116111"]')
  await page.getByLabel('Mesaj', { exact: true }).fill('Salam')
  await expect(help).toHaveCount(0)
  await page.getByLabel('Mesaj', { exact: true }).fill('uşağımı döyürəm')
  await expect(help).toBeVisible()
  await page.locator('label[aria-label="Şəkil əlavə et"] input').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('synthetic') })
  await expect(page.getByText('Şəkil təsvir olunur…')).toBeVisible()
  await expect(help).toBeVisible()
  release()
  await expect(page.getByText('Xidmət cavab vermədi.')).toBeVisible()
  await expect(help).toBeVisible()
})
