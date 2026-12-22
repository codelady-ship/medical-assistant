import { useEffect, useRef } from 'react'

/** Focuses something that is not a control. It is focusable only until it loses the focus, so later clicks on plain content focus nothing. */
export function focusOnce(el: HTMLElement | null) {
  if (!el) return
  if (!el.hasAttribute('tabindex')) { el.tabIndex = -1; el.addEventListener('blur', () => el.removeAttribute('tabindex'), { once: true }) }
  el.focus({ preventScroll: true })
}

/** Moves the focus to the start of a new screen: its marked start, else its first heading, else the box itself. */
export function focusHeading(box: HTMLElement | null) {
  focusOnce(box?.querySelector<HTMLElement>('[data-start]') ?? box?.querySelector<HTMLElement>('h1, h2, h3') ?? box)
}

/** #40: for a page that opens inside a screen (a profile, a topic, a chat): `key` changes when another page is shown. */
export function useStartOnChange(key: string | null) {
  const last = useRef(key)
  useEffect(() => {
    if (last.current === key) return
    last.current = key
    window.scrollTo({ top: 0 })
    focusHeading(document.getElementById('main'))
  }, [key])
}
