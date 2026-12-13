import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { collectErrors } from './helpers'

// Newborn cry helper (#46). Public screen, no login, no patient data. Audio analysed on-device only.

async function open(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Menyu' }).getByRole('button', { name: '👶 Körpə ağlaması' }).click()
  await expect(page.getByRole('heading', { name: '👶 Körpə niyə ağlayır?' })).toBeVisible()
}

/** Any request that does not go to the app itself. Audio never leaves the device; videos load only on click. */
function watchUploads(page: Page) {
  const sent: string[] = []
  // page fonts (Google Fonts, GET) are the only allowed outside requests
  page.on('request', (r) => { if (!r.url().startsWith('http://localhost') && !/^GET https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(`${r.method()} ${r.url()}`)) sent.push(`${r.method()} ${r.url()}`) })
  return sent
}

test('synthetic sample + answers → hunger first, with why, tips, official video; nothing uploaded', async ({ page }) => {
  const errors = collectErrors(page)
  await open(page)
  const sent = watchUploads(page)
  await expect(page.getByRole('note')).toContainText('diaqnoz deyil')
  await page.getByRole('button', { name: 'Sintetik nümunə səslə sına' }).click()
  await expect(page.getByText('ritmik, təkrarlanan ağlama')).toBeVisible()

  await page.getByRole('group', { name: 'Son qidalanmadan nə qədər keçib?' }).getByText('3 saatdan çox').click()
  await page.getByText('Əlini sorur, ağzını açıb döş axtarır').click()
  await page.getByRole('button', { name: 'Nəticəni göstər' }).click()

  const first = page.locator('.cryreasons > li').first()
  await expect(first.getByRole('heading')).toHaveText('🍼 Aclıq')
  await expect(first).toContainText('Son qidalanmadan 3 saatdan çox keçib')
  await expect(first).toContainText('Səs ritmik və təkrarlanan idi (zəif ipucu)')
  await expect(page.getByText(/Körpəni heç vaxt silkələməyin/)).toBeVisible()
  await expect(page.locator('.cryresult')).not.toContainText('%')
  // nothing at all left the device — not even YouTube — until the parent asks for the video
  await expect(first.locator('iframe')).toHaveCount(0)
  expect(sent).toEqual([])
  await first.getByRole('button', { name: '▶ Videonu aç (YouTube)' }).click()
  await expect(first.locator('iframe')).toHaveAttribute('src', /youtube-nocookie\.com\/embed\/hKVxVfCGHqw/)
  expect(errors).toEqual([])
})

test('wind: not burped + legs up → burping, cycling legs and the UNICEF burping video', async ({ page }) => {
  await open(page)
  await page.getByRole('group', { name: 'Son qidalanmadan nə qədər keçib?' }).getByText('1 saatdan az').click()
  await page.getByRole('group', { name: 'Qidalanmadan sonra gəyirdibmi?' }).getByText('Xeyr').click()
  await page.getByText('Ayaqlarını qarnına çəkir, qarnı bərkdir, qızarır').click()
  await page.getByRole('button', { name: 'Nəticəni göstər' }).click()
  const first = page.locator('.cryreasons > li').first()
  await expect(first.getByRole('heading')).toHaveText('💨 Qaz / köp (hava udub)')
  await expect(first).toContainText('velosiped')
  await first.getByRole('button', { name: '▶ Videonu aç (YouTube)' }).click()
  await expect(first.locator('iframe')).toHaveAttribute('src', /d8tJimekFGo/)
})

test('an emergency sign shows 103 and no reasons or tips', async ({ page }) => {
  await open(page)
  await page.getByText('Nəfəs almaqda çətinlik').click()
  // the 103 alert appears immediately, before the rest of the form
  await expect(page.getByRole('alert')).toContainText('sualların qalanını gözləməyin')
  await expect(page.getByRole('link', { name: '📞 103-ə zəng et' })).toHaveAttribute('href', 'tel:103')
  await page.getByRole('group', { name: 'Son qidalanmadan nə qədər keçib?' }).getByText('3 saatdan çox').click()
  await page.getByRole('button', { name: 'Nəticəni göstər' }).click()
  await expect(page.getByRole('alert')).toContainText('103')
  await expect(page.getByRole('link', { name: '📞 103-ə zəng et' })).toHaveAttribute('href', 'tel:103')
  await expect(page.locator('.cryreasons')).toHaveCount(0)
  await page.getByRole('button', { name: 'Yenidən başla' }).click()
  await expect(page.getByRole('button', { name: 'Nəticəni göstər' })).toBeVisible()
})

test('English mode is fully translated', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByRole('button', { name: 'EN — English' }).click()
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('button', { name: '👶 Baby crying' }).click()
  await expect(page.getByRole('heading', { name: '👶 Why is my baby crying?' })).toBeVisible()
  await expect(page.getByRole('note')).toContainText('not a diagnosis')
  await page.getByRole('button', { name: 'Try with a synthetic sample' }).click()
  await expect(page.getByText('rhythmic, repeating cry')).toBeVisible()
  await page.getByRole('group', { name: 'Time since the last feed?' }).getByText('over 3 hours').click()
  await page.getByRole('button', { name: 'Show result' }).click()
  const first = page.locator('.cryreasons > li').first()
  await expect(first.getByRole('heading')).toHaveText('🍼 Hunger')
  await expect(first).toContainText('More than 3 hours since the last feed')
  await expect(first.getByRole('button', { name: '▶ Open video (YouTube)' })).toBeVisible()
  await expect(page.getByText(/Never shake a baby/)).toBeVisible()
  await page.getByRole('button', { name: 'Start again' }).click()
  await page.getByText('Stiff neck').click()
  await expect(page.getByRole('alert')).toContainText('103 (emergency number in Azerbaijan)')
  await expect(page.locator('main')).not.toContainText(/[əğıöüşç]/i)
})

test('no serious a11y violations; no horizontal overflow', async ({ page }) => {
  await open(page)
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([])
  await page.getByRole('button', { name: 'Nəticəni göstər' }).click()
  const r2 = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('iframe').analyze()
  expect(r2.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
})
