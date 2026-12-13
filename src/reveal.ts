import { useEffect } from 'react'

// Cards and landing blocks slide in as they scroll into view.
// Progressive: an element is hidden only after JS has given it the `rv` class, and the whole
// effect is off for prefers-reduced-motion or where IntersectionObserver is missing, so content
// is never lost. React only rewrites className when its prop changes; if it does, `rv` is simply
// dropped and the element shows normally.
export const REVEAL_SELECTOR = '.landing h2, .landing .sub, .who article, .steps .step, .trust, main .card, main .memberrow'

export function revealEnabled(win: Pick<Window, 'matchMedia'> & { IntersectionObserver?: unknown } = window): boolean {
  return typeof win.IntersectionObserver === 'function' && !win.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Stagger index among same-kind siblings, capped so long lists don't wait. */
export function staggerIndex(el: Element, cap = 5): number {
  const parent = el.parentElement
  if (!parent) return 0
  const same = Array.from(parent.children).filter((c) => c.tagName === el.tagName && c.className.split(' ')[0] === el.className.split(' ')[0])
  return Math.min(Math.max(same.indexOf(el), 0), cap)
}

export function useReveal(): void {
  useEffect(() => {
    if (!revealEnabled()) return
    const root = document.documentElement
    root.classList.add('reveal-on')
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target) }
      }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 })
    const seen = new WeakSet<Element>()
    const scan = () => {
      document.querySelectorAll(REVEAL_SELECTOR).forEach((el) => {
        if (seen.has(el)) return
        seen.add(el)
        ;(el as HTMLElement).style.setProperty('--rv-i', String(staggerIndex(el)))
        el.classList.add('rv')
        io.observe(el)
      })
    }
    scan()
    const mo = new MutationObserver(scan)
    mo.observe(document.body, { childList: true, subtree: true })
    return () => { mo.disconnect(); io.disconnect(); root.classList.remove('reveal-on') }
  }, [])
}
