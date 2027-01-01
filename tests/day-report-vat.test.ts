import { describe, expect, it, vi } from 'vitest'

import { buildVatSummary } from '../lib/day-report'

vi.mock('server-only', () => ({}))

type Order = Parameters<typeof buildVatSummary>[0][number]

function summarize(...args: Parameters<typeof buildVatSummary>) {
  const { vat, tax, net } = buildVatSummary(...args)
  if (!vat || tax === undefined || net === undefined) throw new Error('buildVatSummary returned an incomplete summary')
  return { vat, tax, net }
}

const order = (items: NonNullable<Order['items']>, extra: Partial<Order> = {}): Order => ({
  status: 'handed_off',
  items,
  discount: 0,
  delivery_fee: 0,
  created_at: '2026-12-01T12:00:00Z',
  ...extra,
})

const cents = (value: number) => Math.round(value * 100)

function expectBalanced(summary: ReturnType<typeof summarize>, gross: number) {
  const groupsGross = summary.vat.reduce((sum, group) => sum + cents(group.gross), 0)
  expect(groupsGross).toBe(cents(gross))
  expect(cents(summary.net) + cents(summary.tax)).toBe(cents(gross))
  for (const group of summary.vat) expect(cents(group.net) + cents(group.tax)).toBe(cents(group.gross))
}

describe('buildVatSummary', () => {
  it('computes 8% VAT on food', () => {
    const summary = summarize([order([{ name: 'Burger', quantity: 1, unitPrice: 10, vat: 'B' }])], 10)
    expect(summary.vat).toEqual([{ vat: 'B', rate: 8, gross: 10, tax: 0.74, net: 9.26 }])
    expectBalanced(summary, 10)
  })

  it('splits a discount proportionally across VAT rates', () => {
    const rows = [order([
      { name: 'Burger', quantity: 1, unitPrice: 30, vat: 'B' },
      { name: 'Napój', quantity: 1, unitPrice: 10, vat: 'A' },
    ], { discount: 4 })]
    const summary = summarize(rows, 36)
    expect(summary.vat.map((group) => [group.vat, group.gross])).toEqual([['A', 9], ['B', 27]])
    expect(cents(summary.tax)).toBe(Math.round(900 * 23 / 123) + Math.round(2700 * 8 / 108))
    expectBalanced(summary, 36)
  })

  it('clamps a discount larger than the order', () => {
    const summary = summarize([order([{ name: 'Frytki', quantity: 1, unitPrice: 5, vat: 'B' }], { discount: 50 })], 0)
    expect(summary.vat).toEqual([])
    expect(summary.tax).toBe(0)
    expect(summary.net).toBe(0)
  })

  it('excludes refunded quantities and cancelled lines from the VAT weights', () => {
    const rows = [order([
      { name: 'Burger', quantity: 2, unitPrice: 30, vat: 'B', refunded: 2 },
      { name: 'Piwo', quantity: 1, unitPrice: 12, vat: 'A' },
      { name: 'Wrap', quantity: 1, unitPrice: 25, vat: 'B', cancelled: true },
    ])]
    const summary = summarize(rows, 12)
    expect(summary.vat.map((group) => group.vat)).toEqual(['A'])
    expectBalanced(summary, 12)
  })

  it('ignores free add-ons and does not create an empty VAT group', () => {
    const rows = [order([
      { name: 'Burger', quantity: 1, unitPrice: 30, vat: 'B' },
      { name: 'Sos (zestaw)', quantity: 3, unitPrice: 0, vat: 'A' },
    ])]
    const summary = summarize(rows, 30)
    expect(summary.vat.map((group) => group.vat)).toEqual(['B'])
    expectBalanced(summary, 30)
  })

  it('assigns packaging with food to 8% and standalone packaging to 23%', () => {
    const withFood = summarize([order([
      { name: 'Napój', quantity: 1, unitPrice: 10, vat: 'A' },
      { name: 'Opakowanie', quantity: 2, unitPrice: 0.6, packaging: 'box' as never },
    ])], 11.2)
    expect(withFood.vat.map((group) => [group.vat, group.gross])).toEqual([['A', 10], ['B', 1.2]])
    expectBalanced(withFood, 11.2)

    const standalone = summarize([order([{ name: 'Torba', quantity: 1, unitPrice: 1, packaging: 'bag' as never }])], 1)
    expect(standalone.vat.map((group) => group.vat)).toEqual(['A'])
  })

  it('splits delivery by product rates and treats products without VAT as food', () => {
    const rows = [order([
      { name: 'Burger', quantity: 1, unitPrice: 30 },
      { name: 'Napój', quantity: 1, unitPrice: 10, vat: 'A' },
    ], { delivery_fee: 8 })]
    const summary = summarize(rows, 48)
    expect(summary.vat.map((group) => [group.vat, group.gross])).toEqual([['A', 12], ['B', 36]])
    expectBalanced(summary, 48)
  })

  it('skips cancelled orders', () => {
    const rows = [
      order([{ name: 'Burger', quantity: 1, unitPrice: 30, vat: 'B' }]),
      order([{ name: 'Piwo', quantity: 1, unitPrice: 12, vat: 'A' }], { status: 'cancelled' }),
    ]
    expect(summarize(rows, 30).vat.map((group) => group.vat)).toEqual(['B'])
  })

  it('stays balanced to the grosz across many odd amounts', () => {
    const rows = Array.from({ length: 137 }, (_, index) => order([
      { name: 'Burger', quantity: 1 + (index % 3), unitPrice: 19.99 + index / 100, vat: 'B' },
      { name: 'Napój', quantity: 1, unitPrice: 7.33, vat: 'A' },
      { name: 'Sok', quantity: 1, unitPrice: 4.01, vat: 'C' },
    ], { discount: (index % 7) * 1.13, delivery_fee: index % 2 ? 6.99 : 0 }))
    const gross = rows.reduce((sum, row) => {
      const items = (row.items ?? []).reduce((total, item) => total + cents(Number(item.unitPrice)) * Number(item.quantity), 0)
      return sum + items + cents(Number(row.delivery_fee)) - cents(Number(row.discount))
    }, 0) / 100
    const summary = summarize(rows, gross - 17.45)
    expectBalanced(summary, gross - 17.45)
  })
})
