import { describe, expect, it } from 'vitest'
import { availability, confirmStock, matches, type StockList } from './stock'

const now = new Date('2026-12-19T12:00:00Z')
const list = (over: Partial<StockList> = {}): StockList => ({ pharmacyId: 'ph1', confirmedAt: '2026-12-19T09:00:00Z', items: [{ name: 'Panadol 500 mg', qty: 12, price: 4.5 }, { name: 'Nurofen 400 mg', qty: 0, price: null }, { name: 'İbuprofen 200 mq', qty: null, price: null }], ...over })

describe('pharmacy stock', () => {
  it('in stock, sold out, and quantity not given', () => {
    expect(availability(list(), 'panadol', now).status).toBe('in')
    expect(availability(list(), 'Nurofen', now).status).toBe('out')
    expect(availability(list(), 'ibuprofen', now).status).toBe('in')
  })
  it('never claims anything from an old, future, missing or incomplete list', () => {
    for (const confirmedAt of ['2026-12-18T11:59:00Z', '2026-12-20T09:00:00Z', 'x']) {
      expect(availability(list({ confirmedAt }), 'Panadol', now).status).toBe('unknown')
      expect(availability(list({ confirmedAt }), 'Nurofen', now).status).toBe('unknown')
    }
    expect(availability(undefined, 'Panadol', now).status).toBe('unknown')
    expect(availability(list(), 'Aspirin', now).status).toBe('unknown')
  })
  it('a different strength or a word inside another name is not a match', () => {
    expect(matches('Panadol 500 mg', 'panadol 500MQ')).toBe(true)
    expect(matches('Panadol 500 mg', 'Panadol 500')).toBe(true)
    expect(matches('Panadol 500 mg', 'Panadol 50')).toBe(false)
    expect(matches('Panadol 500 mg', 'Panadol 50 mg')).toBe(false)
    expect(matches('Panadol 500 mg', 'Panadol 250 mg')).toBe(false)
    expect(matches('Panadol 500 mg', 'nadol')).toBe(false)
    expect(matches('Panadol 500 mg', 'p')).toBe(false)
    expect(matches('Panadol 500 mg', ' ')).toBe(false)
  })
  it('the pharmacist confirms: blank rows are ignored, wrong rows are named', () => {
    expect(confirmStock('ph1', [{ name: ' Panadol 500 mg ', qty: '3', price: '4,50' }, { name: 'Vitamin C', qty: '', price: '' }, { name: '', qty: '', price: '' }], now).items).toEqual([{ name: 'Panadol 500 mg', qty: 3, price: 4.5 }, { name: 'Vitamin C', qty: null, price: null }])
    expect(() => confirmStock('ph1', [{ name: 'Panadol', qty: '-1', price: '' }], now)).toThrow('tam ədəd')
    expect(() => confirmStock('ph1', [{ name: '', qty: '4', price: '' }], now)).toThrow('adını yazın')
    expect(() => confirmStock('ph1', [{ name: 'Panadol 500 mg', qty: '1', price: '' }, { name: 'panadol 500mq', qty: '0', price: '' }], now)).toThrow('iki dəfə')
    for (const price of ['0', '-2', '4.555', 'abc']) expect(() => confirmStock('ph1', [{ name: 'Panadol', qty: '1', price }], now)).toThrow('manatla')
    expect(() => confirmStock('ph1', [], now)).toThrow('boşdur')
  })
})
