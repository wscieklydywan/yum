import type { CouponItem } from './coupons'

export type ChoiceProduct = { id: string; name: string; category: string; price: number; available?: boolean; disabled?: boolean }

/** Picked product per free coupon item, keyed by the item's index in `freeCouponItems(code.items)`. */
export type CouponChoices = Record<number, string>

const isJunior = (name: string) => /junior/i.test(name)
const orderable = (product: ChoiceProduct) => product.available !== false && product.disabled !== true

/** Products a "flavour of choice" free item can be swapped for: same category, not more expensive. The base product comes first. */
export function freeChoiceOptions<T extends ChoiceProduct>(item: CouponItem & { choice?: boolean }, products: T[]): T[] {
  if (!item.choice || !item.product_id) return []
  const base = products.find((product) => product.id === item.product_id)
  if (!base) return []
  const alternatives = products.filter((product) =>
    product.id !== base.id &&
    orderable(product) &&
    product.category === base.category &&
    product.price <= base.price + 0.001 &&
    isJunior(product.name) === isJunior(base.name),
  )
  return alternatives.length ? [base, ...alternatives] : []
}

/** Price of one piece of `product` after the best matching deal item. */
export function dealPrice(product: ChoiceProduct, items: CouponItem[]) {
  const prices = items
    .filter((item) => (item.product_id ? item.product_id === product.id : Boolean(item.category) && item.category === product.category))
    .map((item) => {
      const value = Number(item.value) || 0
      return item.deal === 'percent' ? product.price * (1 - Math.min(value, 100) / 100) : Math.min(product.price, value)
    })
  return prices.length ? Math.round(Math.min(...prices) * 100) / 100 : product.price
}

/** Products a "product for X zł / -X%" coupon can be used on. */
export function dealOptions<T extends ChoiceProduct>(items: CouponItem[], products: T[]): T[] {
  return products.filter((product) =>
    orderable(product) &&
    items.some((item) => (item.product_id ? item.product_id === product.id : Boolean(item.category) && item.category === product.category)),
  )
}
