import { expect, test, type Page } from '@playwright/test'
import { inner, INNER_KEYS } from '../src/i18n/inner'
import { STRINGS, translate } from '../src/i18n/strings'
import { check } from './a11y-check'
import { enterPin, noServerCopy } from './helpers'

// #40 English mode. A screen is either translated, or marked lang="az" (WCAG 3.1.2) with a note that it is only in Azerbaijani.
// Synthetic demo data only; names of demo people and pharmacies stay as they are.
test.setTimeout(120_000)

const NAMES = ['Nənə (demo)', 'Leyla Həsənova (demo)', 'Qızı (demo)', 'Dr. Aysel Məmmədova (demo)', 'Azərbaycanca']
/** Short texts without Azerbaijani letters ("Qeyd", "Doza") are found by the dictionary. */
const SHORT = INNER_KEYS.filter((k) => inner('en', k).toLowerCase() !== k.toLowerCase())

/** Azerbaijani text (also in labels and placeholders) that a screen reader would read as English. */
const azAsEnglish = (page: Page) => page.evaluate(([names, short]) => {
  const known = new Set(short); const bad = new Set<string>()
  const test = (el: Element, s: string | null) => {
    let x = (s ?? '').trim(); if (!x || !el.getClientRects().length || el.closest('[lang]')?.getAttribute('lang') !== 'en') return
    const whole = known.has(x); for (const n of names) x = x.replaceAll(n, '')
    if (whole || /[əğıöüşçƏĞİÖÜŞÇ]/.test(x)) bad.add(`${el.tagName.toLowerCase()}: ${x.slice(0, 80)}`)
  }
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('script, style')) continue
    if (el.tagName !== 'TEXTAREA') for (const n of el.childNodes) if (n.nodeType === 3) test(el, n.textContent) // a textarea holds what a person typed, like an input
    for (const a of ['aria-label', 'placeholder', 'alt', 'title']) test(el, el.getAttribute(a))
  }
  return [...bad]
}, [NAMES, SHORT] as const)

/** The reverse: translated text inside a part marked as Azerbaijani (bilingual parts must carry their own lang). */
const STARTS = [...INNER_KEYS.map((k) => inner('en', k)), ...Object.values(STRINGS.en)].map((s) => s.split('{')[0].trim()).filter((s) => s.length > 14)
const englishAsAz = (page: Page) => page.evaluate((starts) => {
  const bad = new Set<string>()
  for (const el of document.querySelectorAll('[lang="az"] *')) {
    if (!el.getClientRects().length || el.closest('[lang]')?.getAttribute('lang') !== 'az') continue
    for (const n of el.childNodes) { const x = n.nodeType === 3 ? n.textContent!.trim() : ''; if (x && starts.some((s) => x.startsWith(s))) bad.add(x.slice(0, 80)) }
  }
  return [...bad]
}, STARTS)
const allEnglish = async (page: Page, label: string) => {
  expect.soft(await azAsEnglish(page), `${label}: Azerbaijani read as English`).toEqual([])
  expect.soft(await englishAsAz(page), `${label}: English read as Azerbaijani`).toEqual([])
}
const notes = (page: Page) => page.locator('.azonly:visible')
const translated = async (page: Page, label: string) => { await expect.soft(notes(page), label).toHaveCount(0); await allEnglish(page, label); await check(page, label + ' (EN)') }
const marked = async (page: Page, label: string) => {
  await expect.soft(notes(page), label).toHaveCount(1)
  await expect.soft(notes(page), label).toHaveText('This part is only in Azerbaijani for now.')
  await allEnglish(page, label); await check(page, label + ' (EN)')
}

type Role = 'family' | 'doctor' | 'psychologist' | 'admin' | 'researcher' | 'pharmacist' | 'nurse'
async function loginEn(page: Page, fin: string, role: Role = 'family') {
  await noServerCopy(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('medasist.langChoice', 'en') })
  await page.reload()
  await page.getByRole('tab', { name: translate('en', `login.role.${role}`) }).click()
  await allEnglish(page, `login, ${role}`)
  await page.locator('#fin').fill(fin)
  await page.getByRole('button', { name: 'Continue' }).click()
  await enterPin(page, '2580')
  await enterPin(page, '2580')
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible({ timeout: 15_000 })
}
const menu = (page: Page, name: string) => page.getByRole('navigation', { name: 'Menu' }).getByRole('button', { name }).click()
const openMember = async (page: Page) => {
  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  await expect(page.getByRole('heading', { name: 'Enter today’s dialysis result' })).toBeVisible()
}

test('login in English: wrong FIN, two different PINs, wrong PIN', async ({ page }) => {
  await noServerCopy(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('medasist.langChoice', 'en'))
  await page.reload()
  await page.locator('#fin').fill('12')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('alert')).toContainText('A FIN has 7 characters')
  await page.locator('#fin').fill('5ABC123')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'Create a new 4-digit PIN' })).toBeFocused()
  await translated(page, 'PIN')
  await enterPin(page, '2580')
  await enterPin(page, '1111')
  await expect(page.getByRole('alert')).toHaveText('The PINs are not the same. Create a new one.')
  await enterPin(page, '2580')
  await enterPin(page, '2580')
  await page.getByRole('button', { name: 'Sign out' }).click({ timeout: 15_000 })
  await page.locator('#fin').fill('5ABC123')
  await page.getByRole('button', { name: 'Continue' }).click()
  await enterPin(page, '1111')
  await expect(page.getByRole('alert')).toHaveText('Wrong PIN. Attempts left: 4')
  await allEnglish(page, 'wrong PIN')
})

test('family home, subscription and a new family member', async ({ page }) => {
  await loginEn(page, '5ABC123')
  await expect(page.getByRole('heading', { name: 'Family members' })).toBeVisible()
  await expect(page.locator('.alertbox.danger').first()).toContainText('Dangerous values: Nənə (demo)')
  await expect(page.locator('.alertbox.danger').first()).toContainText('Blood pressure before dialysis is very high (demo)')
  await translated(page, 'family home')
  await page.getByRole('button', { name: 'Subscribe (monthly / yearly)' }).click()
  await page.getByRole('button', { name: 'Choose' }).first().click()
  await expect(page.getByText('Active: Monthly family subscription')).toBeVisible()
  await translated(page, 'plans')
  await page.getByRole('button', { name: '← Back' }).click()
  await page.getByRole('button', { name: '+ Add a family member' }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('Enter the name')
  await translated(page, 'add a member')
})

test('member page: a dangerous session is explained and saved in English; stored data stays Azerbaijani', async ({ page }) => {
  await loginEn(page, '5ABC123')
  await openMember(page)
  await page.getByRole('button', { name: '+ Diabetes' }).click()
  await translated(page, 'member page')
  const form = { 'Weight BEFORE dialysis (kg)': '64', 'Weight AFTER dialysis (kg)': '61', 'Pressure before — upper': '80', 'Pressure before — lower': '95', 'Pressure after — upper': '140', 'Pressure after — lower': '80', Pulse: '90' }
  for (const [k, v] of Object.entries(form)) await page.getByLabel(k, { exact: true }).fill(v)
  const save = page.locator('.card', { has: page.getByRole('heading', { name: 'Enter today’s dialysis result' }) }).getByRole('button', { name: 'Save', exact: true })
  await save.click()
  await expect(page.getByText('The upper pressure number must be higher than the lower one')).toBeVisible()
  await page.getByLabel('Pressure before — upper', { exact: true }).fill('190')
  await save.click()
  await expect(page.getByRole('heading', { name: '🚨 Dangerous result: an alert was sent' })).toBeVisible()
  await expect(page.getByText('To: Qızı (demo) (daughter).')).toBeVisible()
  await expect(page.getByText('Latest status: Contact a doctor')).toBeVisible()
  await expect(page.getByText('Blood pressure is high (before: 190)').first()).toBeVisible()
  await translated(page, 'after a dangerous session')
  const stored = await page.evaluate(() => (JSON.parse(localStorage.getItem('medasist.v5')!) as { notices: { text: string }[] }).notices.map((n) => n.text).join('|'))
  expect(stored).toContain('Təzyiq yüksəkdir (əvvəl: 190)')
})

test('member page: mood check uses the original PHQ-4 wording; switching the language keeps what was typed', async ({ page }) => {
  await loginEn(page, '5ABC123')
  await openMember(page)
  const q = page.locator('.card', { has: page.getByRole('heading', { name: 'Mood check (every 2 weeks)' }) })
  await expect(q.locator('legend')).toHaveText(['1. Little interest or pleasure in doing things', '2. Feeling down, depressed, or hopeless', '3. Feeling nervous, anxious or on edge', '4. Not being able to stop or control worrying'])
  await expect(q.locator('fieldset').first().getByRole('button')).toHaveText(['Not at all', 'Several days', 'More than half the days', 'Nearly every day'])
  await page.getByLabel('Pulse', { exact: true }).fill('77')
  await page.getByRole('button', { name: /Azərbaycanca/ }).click()
  await expect(page.getByLabel('Nəbz', { exact: true })).toHaveValue('77')
  await expect(page.locator('.azonly')).toHaveCount(0)
})

test('family screens that are not translated yet say so and carry lang="az"', async ({ page }) => {
  await loginEn(page, '5ABC123')
  for (const name of ['AI advice', 'Evidence review', 'Psychologist', '💻 Web']) {
    await menu(page, name)
    await expect(page.locator('main').getByRole('heading').first()).toBeVisible()
    await marked(page, name)
  }
})

for (const [topic, sign] of [['Pregnancy', 'Waters breaking too early'], ['New mother (after birth)', 'MOTHER: heavy bleeding (a pad is soaked through in one hour)'], ['First aid', 'Unconscious and not breathing normally → 103 + chest compressions']]) {
  test(`guides in English: ${topic}`, async ({ page }) => {
    await page.route('https://www.youtube-nocookie.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="en"><title>video</title></html>' }))
    await loginEn(page, '5ABC123')
    await menu(page, 'Guides')
    await expect(page.getByRole('heading', { name: 'Support and guides' })).toBeVisible()
    await page.locator('.topicbtn', { hasText: topic }).click()
    await expect(page.locator('.section-danger').getByRole('heading')).toHaveText('Emergency signs: call 103 or a doctor at once')
    await expect(page.locator('.section-danger')).toContainText(sign)
    await translated(page, `guide, ${topic}`)
  })
}

test('specialists in English: search, profile and booking; the booking is stored in Azerbaijani', async ({ page }) => {
  await loginEn(page, '5ABC123')
  await menu(page, 'Find a doctor')
  await expect(page.getByRole('heading', { name: 'Doctors and psychologists' })).toBeVisible()
  await translated(page, 'specialists')
  await page.getByLabel('Search', { exact: true }).fill('child psychologist')
  await expect(page.locator('.post')).toHaveCount(1)
  await page.getByRole('button', { name: 'See the profile and book' }).click()
  await expect(page.getByText('Demo profile: an invented person')).toBeVisible()
  await translated(page, 'specialist profile')
  await page.getByRole('tab', { name: 'reviews' }).click()
  await allEnglish(page, 'specialist reviews')
  await page.getByRole('tab', { name: 'details' }).click()
  await allEnglish(page, 'specialist details')
  await page.getByRole('tab', { name: 'appointment' }).click()
  await page.locator('.opts button').first().click()
  await page.getByLabel(/^I confirm the payment of 50 ₼ \(demo/).check()
  await translated(page, 'booking')
  await page.getByRole('button', { name: 'Pay and confirm' }).click()
  await expect(page.getByRole('heading', { name: '✓ The appointment is confirmed' })).toBeVisible()
  await allEnglish(page, 'booked')
  const stored = () => page.evaluate(() => (JSON.parse(localStorage.getItem('medasist.v5')!) as { appointments: { status: string; mode: string }[] }).appointments.map((a) => `${a.status} ${a.mode}`))
  expect(await stored()).toEqual(['ödənilib onlayn'])
  await page.getByRole('button', { name: 'Home' }).click()
  await expect(page.getByRole('heading', { name: 'My appointments' })).toBeVisible()
  await translated(page, 'home with an appointment')
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'My appointments' })).toHaveCount(0)
  expect(await stored()).toEqual(['ləğv edilib onlayn'])
})

test('a specialist edits their own profile in English', async ({ page }) => {
  await loginEn(page, '1DOC001', 'doctor')
  await page.getByRole('button', { name: 'Edit the profile' }).click()
  await expect(page.getByLabel('Mon start')).toHaveValue('09:00')
  await page.getByLabel('Sector').selectOption({ label: 'public' })
  await allEnglish(page, 'own profile form')
  await page.locator('.card', { has: page.getByRole('heading', { name: 'My profile' }) }).getByRole('button', { name: 'Save', exact: true }).click()
  const sector = await page.evaluate(() => (JSON.parse(localStorage.getItem('medasist.v5')!) as { pros: { id: string; sector: string }[] }).pros.find((p) => p.id === 'p1')?.sector)
  expect(sector).toBe('dövlət')
})

test('family panel: alerts, calendar and documents in English; the kinds are stored in Azerbaijani', async ({ page }) => {
  await loginEn(page, '5ABC123')
  await page.getByRole('button', { name: /^Family panel/ }).click()
  await expect(page.locator('.hub-alerts')).toContainText('Blood pressure before dialysis is very high (demo)')
  await expect(page.locator('.hub-alerts .badge').first()).toHaveText('Urgent')
  await expect(page.locator('.hub-calendar')).toContainText('Nephrologist appointment (demo) (appointment, Nənə (demo))')
  await translated(page, 'family panel')
  await page.getByRole('button', { name: 'Mark as read' }).first().click()
  await expect(page.locator('.hub-alerts')).toContainText('· read')
  await page.getByRole('group', { name: 'Choose a profile' }).getByRole('button', { name: 'Nənə (demo)' }).click()
  await expect(page.getByRole('button', { name: 'Open the profile of Nənə (demo)' })).toBeVisible()

  const cal = page.locator('.hub-calendar'); const docs = page.locator('.hub-docs')
  await cal.getByLabel('Date', { exact: true }).fill('')
  await cal.getByRole('button', { name: 'Add to the calendar' }).click()
  await expect(cal.getByRole('alert').getByRole('listitem')).toHaveText(['Enter a title (up to 120 characters)', 'Enter a correct date'])
  await cal.getByLabel('Date', { exact: true }).fill('2020-01-01')
  await cal.getByRole('button', { name: 'Add to the calendar' }).click()
  await expect(cal.getByRole('alert')).toContainText('The plan date cannot be in the past')
  await docs.getByLabel('Date', { exact: true }).fill('2099-01-01')
  await docs.getByRole('button', { name: 'Add the document' }).click()
  await expect(docs.getByRole('alert')).toContainText('The document date cannot be in the future')
  await translated(page, 'family panel, errors')

  await cal.getByLabel('Date', { exact: true }).fill(new Date(Date.now() + 6 * 86_400_000).toISOString().slice(0, 10))
  await cal.getByLabel('Title', { exact: true }).fill('Test visit')
  await cal.getByLabel(/^Type/).selectOption({ label: 'appointment' })
  await cal.getByRole('button', { name: 'Add to the calendar' }).click()
  await expect(cal.locator('ul').first()).toContainText('Test visit (appointment, ')
  const planKind = await page.evaluate(() => (JSON.parse(localStorage.getItem('medasist.v5')!) as { calendar: { title: string; kind: string }[] }).calendar.find((c) => c.title === 'Test visit')?.kind)
  expect(planKind).toBe('görüş')

  await docs.getByLabel('Date', { exact: true }).fill('2026-11-01')
  await docs.getByLabel('Name', { exact: true }).fill('Test summary')
  await docs.getByLabel(/^Type/).selectOption({ label: 'discharge summary' })
  await docs.getByRole('button', { name: 'Add the document' }).click()
  await expect(docs.locator('ul').first()).toContainText('Test summary (discharge summary, 2026-11-01')
  const kind = await page.evaluate(() => (JSON.parse(localStorage.getItem('medasist.v5')!) as { docs: { title: string; kind: string }[] }).docs.find((d) => d.title === 'Test summary')?.kind)
  expect(kind).toBe('epikriz')
  await docs.getByRole('button', { name: 'Delete: Test summary' }).click()
  await expect(docs).not.toContainText('Test summary')
  await translated(page, 'family panel, after changes')
})

for (const [fin, role] of [['1DOC001', 'doctor'], ['1PSY002', 'psychologist'], ['1APT001', 'pharmacist'], ['SYNADM1', 'admin'], ['SYNRES1', 'researcher']] as const) {
  test(`English mode: ${role}`, async ({ page }) => {
    await loginEn(page, fin, role)
    await marked(page, role)
    if (role !== 'doctor') return
    await page.locator('#pf').fill('5ABC123')
    await page.locator('#pf').locator('xpath=ancestor::section[1]').getByRole('button').first().click()
    await expect(page.getByRole('region', { name: 'E-prescription' })).toBeVisible()
    await marked(page, 'doctor, patient page')
  })
}

test('English mode: nurse', async ({ page }) => {
  await loginEn(page, '4NRS004', 'nurse')
  await translated(page, 'nurse')
  await page.getByLabel('Patient’s FIN').or(page.locator('.nursecard input, main input').first()).first().fill('5ABC123')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Nənə (demo)' })).toBeVisible()
  await translated(page, 'nurse, patient')
})

test('a notice whose session was deleted: the safety note is in English on the family panel', async ({ page }) => {
  await loginEn(page, '5ABC123')
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('medasist.v5')!)
    db.notices[0].sessionCancelled = { reason: 'demo', at: '2026-11-29T10:00' }
    localStorage.setItem('medasist.v5', JSON.stringify(db))
  })
  await page.reload()
  await page.locator('#fin').fill('5ABC123')
  await page.getByRole('button', { name: 'Continue' }).click()
  await enterPin(page, '2580')
  await page.getByRole('button', { name: /^Family panel/ }).click({ timeout: 15_000 })
  await expect(page.locator('.cancelmark').first()).toContainText('A nurse later deleted the session behind this alert. Reason: demo')
  await expect(page.locator('.cancelmark').first()).toHaveAttribute('lang', 'en')
  await allEnglish(page, 'family hub, deleted session')
})

test('permissions: a wrong FIN is refused in English, and the button says that the permission is withdrawn', async ({ page }) => {
  await loginEn(page, '5ABC123')
  await openMember(page)
  const card = page.getByRole('region', { name: 'Psychological support (confidential)' })
  await card.getByLabel('The specialist’s FIN').fill('9ZZZ999')
  await card.getByRole('button', { name: 'Give a psychologist access' }).click()
  await expect(card.getByRole('alert')).toHaveText('No approved specialist was found with this FIN')
  await card.getByLabel('The specialist’s FIN').fill('1PSY002')
  await card.getByRole('button', { name: 'Give a psychologist access' }).click()
  await card.getByRole('button', { name: 'Withdraw permission' }).click()
  await expect(card.getByRole('button', { name: 'Withdraw permission' })).toHaveCount(0)
})

test('lab PDF: a busy AI service is explained in English', async ({ page }) => {
  await page.route('**/api/evidence/read-file', (r) => r.fulfill({ status: 429, json: { error: 'Çox sorğu göndərildi. 2 dəqiqə sonra yenidən cəhd edin. Təcili haldırsa, dərhal 103-ə zəng edin.' } }))
  await loginEn(page, '5ABC123')
  await openMember(page)
  await page.getByLabel('Lab result (PDF, up to 3 MB)').setInputFiles({ name: 'demo.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 demo') })
  await page.getByRole('button', { name: 'Send and read the PDF' }).click()
  await expect(page.getByRole('alert')).toHaveText('Too many requests were sent. Try again in 2 min. If it is an emergency, call 103 at once.')
  await allEnglish(page, 'PDF error')
})
