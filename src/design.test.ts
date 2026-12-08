// Guards the master-prompt visual system (§04, B063–B068, B098) so it cannot silently drift back.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('./index.css', import.meta.url), 'utf8')
const hero = readFileSync(new URL('./Hero.tsx', import.meta.url), 'utf8')
const root = css.slice(css.indexOf(':root {'), css.indexOf(':root.contrast'))
const normal = css.replace(/:root\.contrast[^{]*\{[^}]*\}/g, '') // high-contrast mode is an accessibility exception

describe('design tokens', () => {
  it.each([
    ['--canvas', '#f8f9fb'], ['--navy', '#0b3558'], ['--blue', '#006bff'], ['--slate', '#476788'],
    ['--hairline', '#d4e0ed'], ['--input-bg', '#f0f3f8'], ['--cyan', '#0099ff'], ['--radius-control', '8px'],
  ])('%s = %s', (name, value) => {
    expect(root).toMatch(new RegExp(`${name}:[ \\t]*${value}`, 'i'))
  })

  it('primary actions are blue, text is navy', () => {
    expect(root).toMatch(/--primary:\s*var\(--blue\)/)
    expect(root).toMatch(/--text:\s*var\(--navy\)/)
  })

  it('shadows are blue-tinted, never black', () => {
    expect(root).toMatch(/--shadow:[^;]*rgba\(0, 107, 255/)
    expect(normal).not.toMatch(/box-shadow:[^;]*rgba\(0,\s*0,\s*0/)
  })

  it('no violet/pink DESIGN (2) brand colours or WhatsApp green remain (B098, B106)', () => {
    for (const c of ['#4541fe', '#fe0f83', '#b06cff', '#d9c6ff', '#25d366', '#d9fdd3', '#f9f0ff']) {
      expect(css.toLowerCase(), c).not.toContain(c)
      expect(hero.toLowerCase(), c).not.toContain(c)
    }
  })

  it('no pure black text outside high-contrast mode (B067)', () => {
    expect(normal).not.toMatch(/(^|[^-])color:\s*#000\b/)
  })

  it('buttons use the 8px control radius, not pills (B064, B069)', () => {
    const base = css.match(/\nbutton \{[^}]*\}/)?.[0] ?? ''
    expect(base).toContain('border-radius: var(--radius-control)')
    expect(css).toMatch(/\.pill \{[^}]*border-radius: var\(--radius-control\)/)
  })

  it('mobile menu is a bottom bar, never hidden (B105)', () => {
    const mobile = css.slice(css.indexOf('@media (max-width: 860px)'))
    expect(mobile).toMatch(/\.navlinks \{[^}]*position: fixed[^}]*bottom: 0/)
    expect(mobile.slice(0, 400)).not.toMatch(/\.navlinks \{\s*display:\s*none/)
  })
})
