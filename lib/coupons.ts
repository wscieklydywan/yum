/**
 * Without `deal` the item is added to the order for free.
 * With `deal` it lowers the price of matching products already in the order (a product or a whole category):
 * `price` = the piece costs `value` zł, `percent` = `value`% off the piece. `quantity` caps the discounted pieces.
 */
export type CouponItem = {
  name: string
  quantity: number
  product_id?: string | null
  category?: string | null
  deal?: 'price' | 'percent' | null
  value?: number | null
  /** Free item: the customer may pick another product of the same category that is not more expensive. */
  choice?: boolean
}

export type ActiveCoupon = {
  id: number
  code: string
  reward: string
  cost: number
  items: CouponItem[]
  expires_at: string
  created_at: string
  discount_type?: 'percent' | 'amount' | null
  discount_value?: number | string | null
}

/** One-line promise of a coupon for the cart: whole-order discount, one discounted piece, or free items. */
export function describeCoupon(coupon: ActiveCoupon) {
  const value = Number(coupon.discount_value)
  if (coupon.discount_type === 'percent' && value > 0) return `${value}% rabatu na całe zamówienie.`
  if (coupon.discount_type === 'amount' && value > 0) return `${value} zł rabatu na całe zamówienie.`
  const deal = coupon.items.find((item) => item.deal && Number(item.value) > 0)
  if (deal) {
    const variants = coupon.items.filter((item) => item.deal).length
    const pick = variants > 1 || deal.category ? ' Smak wybierzesz po dodaniu.' : ''
    const price = deal.deal === 'percent' ? `taniej o ${Number(deal.value)}%` : `za ${Number(deal.value)} zł`
    return `Jedna sztuka ${price}, kolejne w normalnej cenie.${pick}`
  }
  return 'Dodaj go do zamówienia za darmo.'
}

export const COUPON_VALIDITY_HOURS = 24
export const ACTIVE_COUPONS_KEY = 'club-active-coupons'

export function normalizeCouponCode(value: string) {
  return value.toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 6)
}

export function formatCouponExpiry(iso: string) {
  return new Intl.DateTimeFormat('pl-PL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
}
