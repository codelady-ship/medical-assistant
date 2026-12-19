import { describe, expect, it } from 'vitest'
import { deviceLang, initialLang } from './deviceLang'

const store = (v: Record<string, string> = {}) => ({ getItem: (k: string) => v[k] ?? null })

describe('device language', () => {
  it('follows the device order and knows regional codes', () => {
    expect(deviceLang(['az-Latn-AZ', 'en-US'])).toBe('az')
    expect(deviceLang(['en-GB', 'az'])).toBe('en')
    expect(deviceLang(['ru-RU', 'en-US'])).toBe('en')
  })
  it('falls back to Azerbaijani when the app has none of the languages', () => {
    expect(deviceLang(['ru-RU', 'tr'])).toBe('az')
    expect(deviceLang([])).toBe('az')
  })
  it('a language picked by the user wins over the device', () => {
    expect(initialLang(store({ 'medasist.langChoice': 'az' }), ['en-US'])).toBe('az')
    expect(initialLang(store({ 'medasist.langChoice': 'en' }), ['az'])).toBe('en')
  })
  it('old versions: a saved "en" was picked, a saved "az" was only the default', () => {
    expect(initialLang(store({ 'medasist.lang': 'en' }), ['az'])).toBe('en')
    expect(initialLang(store({ 'medasist.lang': 'az' }), ['en-US'])).toBe('en')
  })
})
