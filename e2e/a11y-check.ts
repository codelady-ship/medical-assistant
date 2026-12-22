import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'

// The accessibility check used on every screen (#40), in Azerbaijani (a11y-modes.spec.ts) and in English (en-screens.spec.ts).
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

/** The same two switches the "Aa" menu sets (a class and the root font size), without leaving the screen. */
export const view = (page: Page, contrast: boolean, size: number) => page.evaluate(([c, s]) => {
  document.documentElement.classList.toggle('contrast', !!c)
  document.documentElement.style.fontSize = s + 'px'
}, [contrast, size] as const)

/** Everything reachable by keyboard shows a thick outline when it gets the focus. */
const noFocusRing = (page: Page) => page.evaluate(() => {
  const bad = new Set<string>()
  const back = document.activeElement as HTMLElement | null
  for (const el of document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary, [tabindex="0"]')) {
    if ((el as HTMLButtonElement).disabled || !el.getClientRects().length) continue
    if (document.activeElement === el) el.blur() // focused by a click: ask for the ring again
    el.focus({ focusVisible: true, preventScroll: true } as FocusOptions)
    if (document.activeElement !== el) continue
    const cs = getComputedStyle(el.matches('label input') && el.getBoundingClientRect().width < 2 ? el.closest('label')! : el)
    if (cs.outlineStyle === 'none' || cs.outlineStyle === 'auto' || parseFloat(cs.outlineWidth) < 3) bad.add(`${el.tagName.toLowerCase()}#${el.id}.${el.className}`)
  }
  if (back && back !== document.body) back.focus({ preventScroll: true }); else (document.activeElement as HTMLElement | null)?.blur()
  return [...bad].slice(0, 12)
})

/** Text cut off by its own box (overflow hidden/clip), or outside the right edge of the screen. Shortened names ("…") are meant. */
const cutText = (page: Page) => page.evaluate(() => {
  const bad = new Set<string>()
  const W = document.documentElement.clientWidth
  for (const el of document.querySelectorAll<HTMLElement>('main *')) {
    if (!(el instanceof HTMLElement) || !el.textContent?.trim() || el.clientWidth < 3 || el.closest('.hero, .caremap-view, .sr-only')) continue
    const cs = getComputedStyle(el)
    if (cs.textOverflow === 'ellipsis') continue
    const name = `${el.tagName.toLowerCase()}.${el.className} "${el.textContent.trim().slice(0, 30)}"`
    if (/hidden|clip/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 2) bad.add(`${name}: ${el.scrollHeight} px in ${el.clientHeight}`)
    let scroller: Element | null = el
    while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowX)) scroller = scroller.parentElement
    if (!scroller && el.getBoundingClientRect().right > W + 1) bad.add(`${name}: past the right edge`)
  }
  return [...bad].slice(0, 12)
})

export async function check(page: Page, label: string) {
  for (const [name, contrast, size] of [['normal', false, 24], ['contrast, largest text', true, 30]] as const) {
    await view(page, contrast, size)
    const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze()
    const report = violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 6).map((n) => `${n.target.join(' ')} ${(n.any[0]?.message ?? '').slice(0, 140)}`).join(' | ')}`)
    expect.soft(report, `${label}, ${name}`).toEqual([])
    expect.soft(await cutText(page), `${label}, ${name}: text cut off`).toEqual([])
    expect.soft(await noFocusRing(page), `${label}, ${name}: no visible focus`).toEqual([])
  }
  await view(page, false, 24)
}
