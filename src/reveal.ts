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

/** True when any part of the rect is inside the viewport height. */
export function inView(r: Pick<DOMRect, 'top' | 'bottom'>, vh: number): boolean {
  return r.bottom > 0 && r.top < vh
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
    }, { threshold: 0 })
    const seen = new WeakSet<Element>()
    const scan = () => {
      const vh = window.innerHeight
      document.querySelectorAll(REVEAL_SELECTOR).forEach((el) => {
        if (seen.has(el)) return
        seen.add(el)
        // Already on screen (first paint, tab switch): show at once — dashboards and alerts never wait.
        if (inView(el.getBoundingClientRect(), vh)) return
        ;(el as HTMLElement).style.setProperty('--rv-i', String(staggerIndex(el)))
        el.classList.add('rv')
        io.observe(el)
      })
    }
    scan()
    const mo = new MutationObserver((records) => {
      if (records.some((r) => Array.from(r.addedNodes).some((n) => n.nodeType === 1))) scan()
    })
    mo.observe(document.body, { childList: true, subtree: true })
    // Keyboard / screen-reader focus inside a card that is not revealed yet: show it now.
    const onFocus = (e: FocusEvent) => {
      // Reveal every hidden ancestor (e.g. a member row and the card around it).
      for (let el = (e.target as Element | null)?.closest?.('.rv'); el; el = el.parentElement?.closest('.rv') ?? null) el.classList.add('is-in')
    }
    document.addEventListener('focusin', onFocus)
    return () => { mo.disconnect(); io.disconnect(); document.removeEventListener('focusin', onFocus); root.classList.remove('reveal-on') }
  }, [])
}
