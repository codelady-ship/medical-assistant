import { expect, test } from '@playwright/test'
import { collectErrors, login, switchUser } from './helpers'

// #70 in-app alerts first; SMS only by choice and only to the sandbox. Synthetic values only.
const values: Record<string, string> = { weightBefore: '62', weightAfter: '60', sysBefore: '190', diaBefore: '95', sysAfter: '150', diaAfter: '85', pulse: '80', ufLiters: '2' }

test('danger alert is in-app by default; SMS sandbox only after opting in', async ({ page }) => {
  const errors = collectErrors(page)
  await login(page, 'SYNSMS1')
  await page.getByRole('button', { name: '+ Ailə üzvü əlavə et' }).click()
  await page.locator('#n').fill('Demo Üzv')
  await page.locator('#f').fill('SYNSMS2')
  const addForm = page.locator('section', { has: page.getByRole('heading', { name: 'Ailə üzvü əlavə et' }) })
  await addForm.getByRole('button', { name: 'Yadda saxla' }).click()
  await page.locator('.memberrow', { hasText: 'Demo Üzv' }).click()

  const contacts = page.locator('.card', { has: page.getByRole('heading', { name: 'Təhlükədə xəbər veriləcək yaxınlar' }) })
  await expect(contacts).toContainText('tətbiqdaxili bildirişdir və pulsuzdur')
  const sms = contacts.getByRole('checkbox', { name: /SMS ilə də xəbər ver/ })
  await expect(sms).not.toBeChecked()
  await page.locator('#cn').fill('Demo Yaxın')
  await page.locator('#cr').fill('qızı')
  await page.locator('#cf').fill('SYNSMS3')
  await page.locator('#cp').fill('+994 00 000 00 00')
  await contacts.getByRole('button', { name: '+ Yaxın əlavə et' }).click()
  await expect(contacts).toContainText('Demo Yaxın')

  const form = page.locator('.card', { has: page.getByRole('heading', { name: 'Bugünkü dializ nəticəsini yaz' }) })
  // two separate sessions with their own values (distinct pulse)
  const enter = async (date: string, pulse = '80') => {
    await page.locator('#d').fill(date)
    for (const [id, v] of Object.entries({ ...values, pulse })) await page.locator('#' + id).fill(v)
    await form.getByRole('button', { name: 'Yadda saxla' }).click()
  }
  await enter('2026-12-01')
  const box = page.locator('.alertbox.danger', { hasText: 'xəbərdarlıq göndərildi' })
  await expect(box).toContainText('tətbiqdaxili bildiriş')
  await expect(box).toContainText('SMS göndərilmədi')

  await sms.check()
  // the already-shown confirmation keeps the status it was saved with
  await expect(box).toContainText('SMS göndərilmədi')
  await enter('2026-12-02', '82')
  await expect(box).toContainText('sandbox rejimində qeyd olundu')
  // and the stored notice really carries it
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('medasist.v5') || '{}').notices?.map((n: { sms: string }) => n.sms))
  expect(stored).toEqual(expect.arrayContaining(['qoşulmayıb', 'sandbox']))
  await expect(box).toContainText('real SMS göndərilmir')
  // the choice is saved with the member: leave and come back
  await page.getByRole('button', { name: '← Geri' }).first().click()
  await page.locator('.memberrow', { hasText: 'Demo Üzv' }).click()
  await expect(page.locator('.card', { has: page.getByRole('heading', { name: 'Təhlükədə xəbər veriləcək yaxınlar' }) }).getByRole('checkbox', { name: /SMS ilə də xəbər ver/ })).toBeChecked()

  // #111 a listed relative sees the warning at once; after being removed, no longer
  await switchUser(page, 'SYNSMS3', 'Ailə / pasiyent')
  await expect(page.locator('.alarm').first()).toContainText('Demo Üzv')
  await switchUser(page, 'SYNSMS1', 'Ailə / pasiyent', true)
  await page.locator('.memberrow', { hasText: 'Demo Üzv' }).click()
  await contacts.getByRole('listitem').filter({ hasText: 'Demo Yaxın' }).getByRole('button', { name: 'Sil' }).click()
  await expect(contacts).not.toContainText('Demo Yaxın')
  await switchUser(page, 'SYNSMS3', 'Ailə / pasiyent', true)
  await expect(page.getByRole('button', { name: '+ Ailə üzvü əlavə et' })).toBeVisible()
  await expect(page.locator('.alarm')).toHaveCount(0)
  expect(errors).toEqual([])
})
