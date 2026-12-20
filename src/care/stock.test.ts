import { describe, expect, it } from 'vitest'
import { availability, confirmStock, matches, type StockList } from './stock'

const now = new Date('2026-12-19T12:00:00Z')
const list = (over: Partial<StockList> = {}): StockList => ({ pharmacyId: 'ph1', confirmedAt: '2026-12-19T09:00:00Z', items: [{ name: 'Panadol 500 mg', qty: 12, price: 4.5 }, { name: 'Nurofen 400 mg', qty: 0, price: null }, { name: 'İbuprofen 200 mq', qty: null, price: null }], ...over })

describe('pharmacy stock', () => {
  it('in stock, sold out, and unknown when the quantity is not given', () => {
    expect(availability(list(), 'panadol', now).status).toBe('in')
    expect(availability(list(), 'Nurofen', now).status).toBe('out')
    expect(availability(list(), 'ibuprofen', now).status).toBe('unknown')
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
  it('a pack size, a part of a combination or another product is not the strength asked for', () => {
    for (const [name, query] of [['Omeprazol 40 mg №20', 'Omeprazol 20'], ['Omeprazol 40 mg №20', 'Omeprazol 20 mg'], ['Omeprazol 40 mg N20', 'Omeprazol 20'], ['Omeprazol 40 mg 20 tablet', 'Omeprazol 20'],
      ['Amoksiklav 875 mg/125 mg', 'Amoksiklav 125 mg'], ['Amoksiklav 875/125 mg', 'Amoksiklav 875'], ['Exforge 5 mg/160 mg', 'Exforge 160 mg/5 mg'],
      ['Panadol Extra 500 mg', 'Panadol 500 mg'], ['Panadol Extra 500 mg', 'Panadol 500'], ['Voltaren Retard 100 mg', 'Voltaren 100 mg'], ['Drug 1,000 mg', 'Drug 1 mg'], ['Panadol 500 mg', '500 mg'], ['Panadol 120 mg/5 ml', 'Panadol 120 mg'],
      ['Omeprazol 40 mg 20 kapsul', 'Omeprazol 20 kapsul'], ['Omeprazol 40 mg №20 kaps', 'Omeprazol 20 kaps'], ['Vitamin Complex 500 mg', 'Vitamin C 500 mg'], ['Vitamin Complex', 'Vitamin C'], ['Vitamin B12 500 mkg', 'Vitamin B 500 mkg'], ['Vitamin Complex 500 mg', '500 mg vitamin c'],
      ['Lorazepam 5 mg', 'Lorazepam .5 mg'], ['Mixtard 30 100 IU', 'Mixtard 100 IU'], ['Concor 10 №30', 'Concor 5'], ['Concor 10 №5', 'Concor 5'],
      ['Nurofen şərbət 200 ml', 'Nurofen 200'], ['Voltaren gel 50 q', 'Voltaren 50'], ['Omeprazol 20 həb', 'Omeprazol 20'], ['Omeprazol 20 şam', 'Omeprazol 20']]) expect(matches(name, query), name + ' ← ' + query).toBe(false)
  })
  it('the same medicine written another way is found', () => {
    for (const [name, query] of [['Omeprazol 20 mg №28', 'Omeprazol 20'], ['Omeprazol 20 mg №28', 'omeprazol 20 mg №28'], ['Panadol, 500 mg.', 'Panadol 500 mg'], ['Panadol 500 mg tablet', 'Panadol 500 mg'], ['Drug 2,5 mg', 'Drug 2.5 mg'], ['Amoksiklav 875 mg/125 mg', 'Amoksiklav 875/125 mg'],
      ['Amoksiklav 875 mg/125 mg', 'Amoksiklav 875/125'], ['Amoksiklav 1 q', 'Amoksiklav 1000 mg'], ['L-Tiroksin 50 mkg', 'L-Tiroksin 0.05 mg'], ['Vitamin D3 2000 BV', 'vitamin d3 2000 IU'], ['Panadol Extra 500 mg', 'Panadol'], ['Panadol Extra 500 mg', 'panadol ext'], ['Omeprazol 20 mg kapsul', 'Omeprazol 20 kapsul'], ['Omeprazol 20 mg həb', 'Omeprazol 20 mg'], ['Panadol 500 mg tablet', 'Panadol 500 tab'],
      ['Concor 5 №30', 'Concor 5'], ['Omega-3 1000 mg', 'Omega-3'], ['5-NOK 50 mg', '5-NOK'], ['Omeprazol 20 мг', 'Omeprazol 20 mg'], ['Lorazepam 0.5 mg', 'Lorazepam .5 mg'], ['Omeprazol-20 mg', 'Omeprazol 20'], ['Vitamin C 500 mg', 'vitamin c']]) expect(matches(name, query), name + ' ← ' + query).toBe(true)
  })
  it('the pharmacist confirms: blank rows are ignored, wrong rows are named', () => {
    expect(confirmStock('ph1', [{ name: ' Panadol 500 mg ', qty: '3', price: '4,50' }, { name: 'Vitamin C', qty: '', price: '' }, { name: '', qty: '', price: '' }], now).items).toEqual([{ name: 'Panadol 500 mg', qty: 3, price: 4.5 }, { name: 'Vitamin C', qty: null, price: null }])
    expect(() => confirmStock('ph1', [{ name: 'Panadol', qty: '-1', price: '' }], now)).toThrow('tam ədəd')
    expect(() => confirmStock('ph1', [{ name: '', qty: '4', price: '' }], now)).toThrow('adını yazın')
    expect(() => confirmStock('ph1', [{ name: 'Panadol 500 mg', qty: '1', price: '' }, { name: 'panadol, 500mq.', qty: '0', price: '' }], now)).toThrow('iki dəfə')
    for (const price of ['0', '-2', '4.555', 'abc']) expect(() => confirmStock('ph1', [{ name: 'Panadol', qty: '1', price }], now)).toThrow('manatla')
    expect(() => confirmStock('ph1', [], now)).toThrow('boşdur')
  })
})
