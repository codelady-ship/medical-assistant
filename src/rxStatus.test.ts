import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { RxStatus } from './Rx'

const html = (r: Parameters<typeof RxStatus>[0]['r']) => renderToStaticMarkup(createElement(RxStatus, { r }))
const reminder = { severity: 'orta' as const, organ: '', text: '', check: '', history: '', quote: '', section: '', sectionText: '', url: null }

describe('drug check status', () => {
  it('says "nothing found" only after a complete check', () => {
    expect(html({ verified: true, incomplete: null, reminders: [] })).toContain('✓')
    for (const r of [{ verified: true, incomplete: 'AI cavab vermədi', reminders: [] }, { verified: false, incomplete: null, reminders: [] }]) {
      expect(html(r)).not.toContain('✓')
      expect(html(r)).toContain('role="alert"')
      expect(html(r)).toContain('əl ilə yoxlayın')
    }
  })
  it('an incomplete check keeps its warning next to the reminders it did find', () => {
    expect(html({ verified: true, incomplete: 'x', reminders: [reminder] })).toContain('Yoxlama tam deyil')
    expect(html({ verified: true, incomplete: null, reminders: [reminder] })).toBe('')
  })
})
