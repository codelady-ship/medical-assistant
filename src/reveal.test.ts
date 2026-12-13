import { describe, expect, it } from 'vitest'
import { REVEAL_SELECTOR, inView, revealEnabled, staggerIndex } from './reveal'

const media = (reduce: boolean) => ((q: string) => ({ matches: reduce && q.includes('reduce') })) as unknown as Window['matchMedia']

describe('scroll reveal', () => {
  it('is off for reduced motion and without IntersectionObserver', () => {
    expect(revealEnabled({ matchMedia: media(false), IntersectionObserver: function IO() {} })).toBe(true)
    expect(revealEnabled({ matchMedia: media(true), IntersectionObserver: function IO() {} })).toBe(false)
    expect(revealEnabled({ matchMedia: media(false) })).toBe(false)
  })

  it('staggers same-kind siblings and caps the delay', () => {
    const parent = { children: [] as unknown[] }
    const mk = (tag: string, cls: string) => ({ tagName: tag, className: cls, parentElement: parent })
    const kids = [mk('ARTICLE', 'step'), mk('ARTICLE', 'step'), mk('DIV', 'trust'), ...Array.from({ length: 8 }, () => mk('ARTICLE', 'step'))]
    parent.children = kids
    expect(staggerIndex(kids[0] as unknown as Element)).toBe(0)
    expect(staggerIndex(kids[1] as unknown as Element)).toBe(1)
    expect(staggerIndex(kids[2] as unknown as Element)).toBe(0)
    expect(staggerIndex(kids[10] as unknown as Element)).toBe(5)
    expect(staggerIndex({ tagName: 'P', className: '', parentElement: null } as unknown as Element)).toBe(0)
  })

  it('covers landing cards and dashboard cards', () => {
    for (const s of ['.who article', '.steps .step', 'main .card']) expect(REVEAL_SELECTOR).toContain(s)
  })

  it('treats any overlap with the viewport as in view', () => {
    expect(inView({ top: 100, bottom: 400 }, 800)).toBe(true)
    expect(inView({ top: 790, bottom: 2000 }, 800)).toBe(true)
    expect(inView({ top: -500, bottom: 1 }, 800)).toBe(true)
    expect(inView({ top: 800, bottom: 900 }, 800)).toBe(false)
    expect(inView({ top: -300, bottom: 0 }, 800)).toBe(false)
  })
})
