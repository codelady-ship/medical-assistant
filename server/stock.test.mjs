import { beforeEach, expect, it, vi } from 'vitest'

const geminiMock = vi.fn()
vi.mock('./gemini.mjs', () => ({ gemini: (...a) => geminiMock(...a), hasKey: () => true, modelName: () => 'mock' }))
const { readStock } = await import('./stock.mjs')
beforeEach(() => geminiMock.mockReset())

it('copies rows; an unclear quantity is unknown, never zero', async () => {
  geminiMock.mockResolvedValue({ items: [{ name: ' Panadol 500 mg ', qty: 12, price: 4.5 }, { name: 'A-drug', qty: '7', price: '3,20' }, { name: 'B-drug', qty: 0 }, { name: 'C-drug', qty: '12.50 AZN' }, { name: 'D-drug', qty: -3 }, { name: 'E-drug' }, null, { name: { x: 1 }, qty: 2 }, { name: '' }] })
  expect(await readStock({ data: 'x' })).toEqual({ cut: false, items: [{ name: 'Panadol 500 mg', qty: 12, price: 4.5 }, { name: 'A-drug', qty: 7, price: 3.2 }, { name: 'B-drug', qty: 0, price: null }, { name: 'C-drug', qty: null, price: null }, { name: 'D-drug', qty: null, price: null }, { name: 'E-drug', qty: null, price: null }] })
})

it('says when a long list was cut and survives an odd reply', async () => {
  geminiMock.mockResolvedValue({ items: Array.from({ length: 501 }, (_, i) => ({ name: 'Drug ' + i, qty: 1 })) })
  const r = await readStock({ data: 'x' })
  expect(r.cut).toBe(true); expect(r.items).toHaveLength(200)
  geminiMock.mockResolvedValue({ items: [{ name: 'Drug', qty: 1 }], more: true })
  expect((await readStock({ data: 'x' })).cut).toBe(true)
  geminiMock.mockResolvedValue(null)
  expect(await readStock({ data: 'x' })).toEqual({ items: [], cut: false })
})

it('a PDF over 3 MB is refused before the AI is asked', async () => {
  await expect(readStock({ data: 'x'.repeat(4_000_001) })).rejects.toMatchObject({ code: 413 })
  expect(geminiMock).not.toHaveBeenCalled()
})
