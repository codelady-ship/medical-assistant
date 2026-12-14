import { expect, test, type Locator, type Page } from '@playwright/test'
import { login } from './helpers'

// #69 the elderly main user picks the largest text size: on a 360 px phone the session form and the
// main buttons stay visible, do not overlap and cause no horizontal scrolling. Synthetic demo data.
test.use({ viewport: { width: 360, height: 740 } })

async function largest(page: Page) {
  await page.getByRole('button', { name: 'Yazı ölçüsü və kontrast' }).click()
  await page.getByRole('button', { name: 'Yazı ölçüsü 3' }).click()
  await page.getByRole('button', { name: 'Yazı ölçüsü və kontrast' }).click()
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('30px')
}

const noHorizontalScroll = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)

async function insideWidth(l: Locator, label: string) {
  await l.scrollIntoViewIfNeeded()
  const b = (await l.boundingBox())!
  expect(b.x, `${label} left edge`).toBeGreaterThanOrEqual(-1)
  expect(b.x + b.width, `${label} right edge`).toBeLessThanOrEqual(361)
  await expect(l, `${label} reachable`).toBeInViewport()
}

function overlap(a: { x: number; y: number; width: number; height: number }, b: typeof a) {
  return a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1
}

test('largest text, 360 px: session form and main buttons fit, do not overlap, no horizontal scroll', async ({ page }) => {
  await login(page, '7XYZ789')
  await largest(page)
  await noHorizontalScroll(page)
  await insideWidth(page.getByRole('button', { name: 'Çıxış' }), 'logout')
  await insideWidth(page.getByRole('button', { name: 'Yazı ölçüsü və kontrast' }), 'Aa')

  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  const form = page.locator('.card', { has: page.getByRole('heading', { name: 'Bugünkü dializ nəticəsini yaz' }) })
  await expect(form).toBeVisible()
  await noHorizontalScroll(page)

  const controls: [string, Locator][] = [
    ['date', page.locator('#d')],
    ...['weightBefore', 'weightAfter', 'sysBefore', 'diaBefore', 'sysAfter', 'diaAfter', 'pulse', 'ufLiters'].map((id) => [id, page.locator('#' + id)] as [string, Locator]),
    ['copy', form.getByRole('button', { name: /son seansın rəqəmlərini köçür/ })],
    ['feels unwell', page.locator('#fb')],
    ['note', page.locator('#nt')],
    ['save', form.getByRole('button', { name: 'Yadda saxla' })],
  ]
  const boxes: [string, NonNullable<Awaited<ReturnType<Locator['boundingBox']>>>][] = []
  for (const [name, l] of controls) {
    await insideWidth(l, name)
    // page coordinates (independent of scroll) for the overlap check
    const b = await l.evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height } })
    boxes.push([name, b])
  }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    expect(overlap(boxes[i][1], boxes[j][1]), `${boxes[i][0]} overlaps ${boxes[j][0]}`).toBe(false)
  }
  // touch targets stay large
  for (const name of ['copy', 'save']) expect(boxes.find(([n]) => n === name)![1].height).toBeGreaterThanOrEqual(44)
  // labels do not spill over the field next to them
  const labelOverflow = await form.locator('label').evaluateAll((ls) => ls.filter((l) => l.scrollWidth > l.clientWidth + 1).map((l) => l.textContent))
  expect(labelOverflow).toEqual([])

  // the save button can be pressed at this size: a real save works
  for (const [id, v] of Object.entries({ weightBefore: '63', weightAfter: '61', sysBefore: '150', diaBefore: '85', sysAfter: '130', diaAfter: '75', pulse: '78' })) await page.locator('#' + id).fill(v)
  await form.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(page.locator('#weightBefore')).toHaveValue('')
  await noHorizontalScroll(page)
})

test('largest text, 360 px: landing and login stay usable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('medasist.size', '30') })
  await page.reload()
  await noHorizontalScroll(page)
  await insideWidth(page.locator('#fin'), 'FIN input')
  await insideWidth(page.getByRole('button', { name: 'Davam et' }), 'continue')
})
