import { describe, expect, it } from 'vitest'
import { parseLinkCode } from './linkCode'

describe('parseLinkCode', () => {
  it('keeps digits only (regression: was /D/g, which stripped the letter D)', () => {
    expect(parseLinkCode('?link=1234-5678')).toBe('12345678')
    expect(parseLinkCode('?link=1234 5678')).toBe('12345678')
    expect(parseLinkCode('?link=D1234D5678')).toBe('12345678')
  })
  it('caps at 8 digits and handles a missing parameter', () => {
    expect(parseLinkCode('?link=123456789999')).toBe('12345678')
    expect(parseLinkCode('')).toBe('')
    expect(parseLinkCode('?other=1')).toBe('')
  })
})
