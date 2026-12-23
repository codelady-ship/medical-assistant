import { expect, test, type Locator, type Page } from '@playwright/test'
import { login, switchUser } from './helpers'

// #69 the elderly main user picks the largest text size: on a 360 px phone the session form and the
// main buttons stay visible, do not overlap and cause no horizontal scrolling. Synthetic demo data.
test.use({ viewport: { width: 360, height: 740 } })

async function largest(page: Page) {
  await page.getByRole('button', { name: 'Yazı ölçüsü və kontrast' }).click()
  await page.getByRole('button', { name: 'Yazı ölçüsü 3' }).click()
  await page.getByRole('button', { name: 'Yazı ölçüsü və kontrast' }).click()
  await expect(page.getByRole('dialog', { name: 'Görünüş' })).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('30px')
}

/**
 * html/body use overflow-x: clip, so scrollWidth can never show overflow (content would be cut off
 * instead). Check every visible element: its right edge must stay inside the screen, except inside
 * intended horizontal scrollers (tables, the menu bar, story strips, any overflow-x auto/scroll box).
 */
async function nothingCutOff(page: Page, label: string) {
  const off = await page.evaluate(() => {
    const W = document.documentElement.clientWidth
    const inScroller = (el: Element) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const o = getComputedStyle(p).overflowX
        if (o === 'auto' || o === 'scroll') return true
      }
      return false
    }
    return [...document.querySelectorAll('header *, main *')].filter((el) => {
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      // shapes inside an SVG are clipped by the SVG itself; the <svg> element is checked instead
      if (el instanceof SVGElement && !(el instanceof SVGSVGElement)) return false
      if (!r.width || !r.height || cs.visibility === 'hidden' || cs.display === 'contents') return false
      return r.right > W + 1 && !inScroller(el)
    }).slice(0, 8).map((el) => `${el.tagName.toLowerCase()}.${(el as HTMLElement).className || ''} "${(el.textContent || '').trim().slice(0, 30)}" right=${Math.round(el.getBoundingClientRect().right)}`)
  })
  expect(off, `${label}: cut off at the right edge`).toEqual([])
}

/** Not hidden under the fixed bottom menu (or anything else): the element itself is on top at its centre. */
async function notCovered(l: Locator, label: string) {
  const top = await l.evaluate((el) => {
    el.scrollIntoView({ block: 'end' })
    const r = el.getBoundingClientRect()
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    return !!hit && (hit === el || el.contains(hit))
  })
  expect(top, `${label} covered by another element`).toBe(true)
}

/** Text broken into many short lines is unreadable: a label may wrap, but stay within 4 lines. */
async function labelsReadable(scope: Locator) {
  const tall = await scope.locator('label').evaluateAll((ls) => ls.filter((l) => {
    const lh = parseFloat(getComputedStyle(l).lineHeight) || parseFloat(getComputedStyle(l).fontSize) * 1.4
    return l.getBoundingClientRect().height > lh * 4 + 2
  }).map((l) => (l.textContent || '').trim().slice(0, 40)))
  expect(tall, 'labels wrapped into more than 4 lines').toEqual([])
}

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
  await nothingCutOff(page, 'family home')
  await insideWidth(page.getByRole('button', { name: 'Çıxış' }), 'logout')
  await insideWidth(page.getByRole('button', { name: 'Yazı ölçüsü və kontrast' }), 'Aa')

  await page.locator('.memberrow', { hasText: 'Nənə (demo)' }).click()
  const form = page.locator('.card', { has: page.getByRole('heading', { name: 'Bugünkü dializ nəticəsini yaz' }) })
  await expect(form).toBeVisible()
  await nothingCutOff(page, 'member page')

  const controls: [string, Locator][] = [
    ['date', page.locator('#d')],
    ...['weightBefore', 'weightAfter', 'sysBefore', 'diaBefore', 'sysAfter', 'diaAfter', 'pulse', 'ufLiters'].map((id) => [id, page.locator('#' + id)] as [string, Locator]),
    ['copy', form.getByRole('button', { name: /son seansın rəqəmlərini köçür/ })],
    ['feels unwell', page.locator('#fb')],
    ['note', page.locator('#nt')],
    ['save', form.getByRole('button', { name: 'Yadda saxla' })],
    ['chat read', page.getByRole('button', { name: 'Oxu', exact: true })],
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
  await labelsReadable(form)
  await notCovered(form.getByRole('button', { name: 'Yadda saxla' }), 'save')
  await notCovered(form.getByRole('button', { name: /son seansın rəqəmlərini köçür/ }), 'copy')

  // copy → save shows the confirmation box with a long button label: it must fit too
  await form.getByRole('button', { name: /son seansın rəqəmlərini köçür/ }).click()
  await form.getByRole('button', { name: 'Yadda saxla' }).click()
  const confirmBtn = form.getByRole('button', { name: /Bəli, bugünkü seansda da belədir/ })
  await insideWidth(form.locator('.copyconfirm'), 'copy confirmation')
  await insideWidth(confirmBtn, 'confirm button')
  await notCovered(confirmBtn, 'confirm button')
  await nothingCutOff(page, 'member page with confirmation')
  // the confirm button works at this size (synthetic demo data, local browser store)
  await confirmBtn.click()
  await expect(page.locator('#sysBefore')).toHaveValue('')

  // the save button can be pressed at this size: a real save works
  for (const [id, v] of Object.entries({ weightBefore: '63', weightAfter: '61', sysBefore: '150', diaBefore: '85', sysAfter: '130', diaAfter: '75', pulse: '78' })) await page.locator('#' + id).fill(v)
  await form.getByRole('button', { name: 'Yadda saxla' }).click()
  await expect(page.locator('#weightBefore')).toHaveValue('')
  await nothingCutOff(page, 'member page after save')
})

test('largest text, 360 px: landing and login stay usable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('medasist.size', '30') })
  await page.reload()
  await nothingCutOff(page, 'landing')
  await insideWidth(page.locator('#fin'), 'FIN input')
  await insideWidth(page.getByRole('button', { name: 'Davam et' }), 'continue')
})

test('largest text, 320 px: login roles, family panel and prescription form are not cut off', async ({ page }) => {
  test.setTimeout(60_000) // two sign-ins
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  await page.evaluate(() => { document.documentElement.style.fontSize = '30px' })
  await nothingCutOff(page, 'start page')
  await login(page, '7XYZ789')
  await largest(page)
  await page.getByRole('button', { name: /Ailə paneli/ }).click()
  await expect(page.getByRole('heading', { name: 'Ailə paneli' })).toBeVisible()
  await nothingCutOff(page, 'family panel')
  await switchUser(page, '1DOC001', 'Həkim')
  await page.locator('#pf').fill('5ABC123')
  await page.locator('#pf').locator('xpath=ancestor::section[1]').getByRole('button').first().click()
  await expect(page.getByRole('region', { name: 'E-resept' })).toBeVisible()
  await nothingCutOff(page, 'doctor, patient page')
})

for (const from of ['Təlimlər', 'Yaxınlıqda kömək']) {
  test(`signed out on "${from}": the header buttons open their part of the start page`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    const nav = page.getByRole('navigation', { name: 'Menyu' })
    for (const [link, id] of [['Kimə kömək edirik', 'kime'], ['Necə işləyir', 'nece'], ['Daxil ol', 'login']]) {
      await nav.getByRole('button', { name: from }).click()
      await expect(page.locator('.landing')).toHaveCount(0)
      if (id === 'login') await page.getByRole('banner').getByRole('button', { name: link }).click()
      else await nav.getByRole('link', { name: link }).click()
      await expect(page.locator('#' + id)).toBeInViewport()
    }
  })
}
