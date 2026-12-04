import type { CouponItem } from './coupons'

export const GUEST_PROMO_CODE = 'YUMMY10'
export const GUEST_PROMO_PERCENT = 10

export type CheckoutCode = {
  kind: 'coupon' | 'promo' | 'guest' | 'employee'
  code: string
  reward: string
  items: CouponItem[]
  discountType: 'percent' | 'amount' | null
  discountValue: number | null
}

export const GUEST_CHECKOUT_CODE: CheckoutCode = {
  kind: 'guest',
  code: GUEST_PROMO_CODE,
  reward: `Rabat ${GUEST_PROMO_CODE}`,
  items: [],
  discountType: 'percent',
  discountValue: GUEST_PROMO_PERCENT,
}

export type DealLine = { productId?: string | null; category?: string | null; amount: number; quantity?: number }

export const isDealItem = (item: CouponItem) => (item.deal === 'price' || item.deal === 'percent') && Number(item.value) >= 0

/** Items added to the order for free (deal items only change prices of products already in the order). */
export const freeCouponItems = (items: CouponItem[] | null | undefined) => (items ?? []).filter((item) => !isDealItem(item))

export const hasDeal = (code: Pick<CheckoutCode, 'items'> | null | undefined) => Boolean(code?.items?.some(isDealItem))

/**
 * A code is single-use and its price/percent items are alternatives (e.g. two Bubble Tea flavours):
 * together they discount exactly one piece, regardless of any stored `quantity`.
 */
export function dealPieceLimit(items: CouponItem[] | null | undefined) {
  return (items ?? []).some(isDealItem) ? 1 : 0
}

/** Discount per order line from "product for X zł / -X%" coupon items. The most expensive matching pieces go first. */
export function dealLineDiscounts(lines: DealLine[], items: CouponItem[] | null | undefined) {
  const result = lines.map(() => 0)
  const deals = (items ?? []).filter(isDealItem)
  if (!deals.length) return result
  const pieces = lines.flatMap((line, index) => {
    const quantity = Math.max(1, Math.floor(Number(line.quantity) || 1))
    const unit = Math.max(0, Number(line.amount) || 0) / quantity
    return Array.from({ length: quantity }, () => ({ index, productId: line.productId ?? null, category: line.category ?? null, unit }))
  }).sort((a, b) => b.unit - a.unit)
  let poolLeft = dealPieceLimit(deals)
  for (const piece of pieces) {
    if (poolLeft <= 0) break
    let best = -1
    let bestOff = 0
    deals.forEach((deal, dealIndex) => {
      const matches = deal.product_id ? piece.productId === deal.product_id : Boolean(deal.category) && piece.category === deal.category
      if (!matches) return
      const value = Number(deal.value)
      const off = deal.deal === 'percent' ? (piece.unit * Math.min(value, 100)) / 100 : Math.max(0, piece.unit - value)
      if (off > bestOff) {
        best = dealIndex
        bestOff = off
      }
    })
    if (best < 0) continue
    poolLeft -= 1
    result[piece.index] += bestOff
  }
  return result.map((amount) => Math.round(amount * 100) / 100)
}

export function dealDiscount(lines: DealLine[], items: CouponItem[] | null | undefined) {
  return Math.round(dealLineDiscounts(lines, items).reduce((sum, amount) => sum + amount, 0) * 100) / 100
}

export function codeDiscount(subtotal: number, code: Pick<CheckoutCode, 'discountType' | 'discountValue'> & { items?: CouponItem[] } | null, lines: DealLine[] = []) {
  if (subtotal <= 0 || !code) return 0
  if (!code.discountType || !code.discountValue) return Math.round(Math.min(dealDiscount(lines, code.items), subtotal) * 100) / 100
  const value = Number(code.discountValue)
  const raw = code.discountType === 'percent' ? (subtotal * Math.min(value, 100)) / 100 : value
  return Math.round(Math.min(raw, subtotal) * 100) / 100
}

const plMoney = (value: number) => `${Number(value).toFixed(2).replace('.', ',').replace(',00', '')} zł`

export function describeCouponItem(item: CouponItem) {
  const target = item.category ? `${item.name} do wyboru` : item.name
  if (item.deal === 'price') return `${target} za ${plMoney(Number(item.value))}`
  if (item.deal === 'percent') return `${target} -${Number(item.value)}%`
  return `${item.quantity}× ${item.name} gratis`
}

export function describeCodeBenefit(code: CheckoutCode) {
  if (code.discountType === 'percent') return `-${Number(code.discountValue)}% na zamówienie`
  if (code.discountType === 'amount') return `-${Number(code.discountValue)} zł na zamówienie`
  return code.items.map(describeCouponItem).join(', ')
}

export const CHECKOUT_CODE_ERRORS: Record<string, string> = {
  not_authenticated: 'Zaloguj się do Yummy Club, aby użyć tego kodu.',
  promo_invalid: 'Taki kod nie istnieje, wygasł lub należy do innego konta.',
  promo_expired: 'Ten kod stracił ważność.',
  promo_exhausted: 'Limit użyć tego kodu został wyczerpany.',
  promo_already_used: 'Ten kod został już przez Ciebie wykorzystany.',
  promo_points_only: 'Ten kod dodaje punkty – wpisz go w Yummy Club.',
}

export function checkoutCodeError(message: string | undefined) {
  // Anonymous sessions have no EXECUTE grant on the code RPCs, so PostgREST answers 42501 / "permission denied".
  if (message && (message === '42501' || message.startsWith('permission denied'))) return CHECKOUT_CODE_ERRORS.not_authenticated
  return (message && CHECKOUT_CODE_ERRORS[message]) || 'Nie udało się sprawdzić kodu.'
}
