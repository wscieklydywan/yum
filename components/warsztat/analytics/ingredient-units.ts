import type { Ingredient } from '@/lib/analytics'

export const BUY_UNITS = {
  kg: { base: 'g', factor: 1000 },
  g: { base: 'g', factor: 1 },
  l: { base: 'ml', factor: 1000 },
  ml: { base: 'ml', factor: 1 },
  szt: { base: 'szt', factor: 1 },
} as const
export type BuyUnit = keyof typeof BUY_UNITS

export const parseAmount = (value: string) => Number(value.replace(',', '.').trim())

export const unitCost = (i: Pick<Ingredient, 'purchase_price' | 'purchase_quantity' | 'waste_percent'>) =>
  (i.purchase_price / i.purchase_quantity) / (1 - i.waste_percent / 100)

export function toBuyUnit(i: Pick<Ingredient, 'unit' | 'purchase_quantity'>): { buy: BuyUnit; quantity: number } {
  if (i.unit === 'g' && i.purchase_quantity % 1000 === 0) return { buy: 'kg', quantity: i.purchase_quantity / 1000 }
  if (i.unit === 'ml' && i.purchase_quantity % 1000 === 0) return { buy: 'l', quantity: i.purchase_quantity / 1000 }
  return { buy: i.unit, quantity: i.purchase_quantity }
}

export function priceLabel(i: Ingredient) {
  const cost = unitCost(i)
  return i.unit === 'szt' ? { value: cost, per: 'szt' } : { value: cost * 1000, per: i.unit === 'g' ? 'kg' : 'l' }
}
