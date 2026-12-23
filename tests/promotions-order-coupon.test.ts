import { describe, expect, it } from 'vitest'
import {
  describeReward,
  describeScope,
  discountLabel,
  nextOrderCouponPromo,
  normalizePromotion,
  parsePromotionInput,
  promotionBadgeLines,
  promotionDiscount,
  promotionsFor,
  qualifyingOrderCoupons,
  type Promotion,
} from '../lib/promotions'

const weeklyPromo = normalizePromotion({
  id: 'promo-100-20',
  title: 'Kupon 20 zł na kolejne zakupy',
  headline: 'Zamów za min. 100 zł',
  description: 'Kupon 20 zł ważny 7 dni',
  kind: 'order_coupon',
  discount_percent: 0,
  buy_quantity: 1,
  reward_price: null,
  min_order_amount: 100,
  coupon_amount: 20,
  coupon_days: 7,
  excluded_product_ids: [],
  scope: 'all',
  category_ids: [],
  product_ids: [],
  days: [1, 2, 3, 4, 5, 6, 7],
  start_time: null,
  end_time: null,
  valid_from: '2026-12-15',
  valid_to: '2026-12-20',
  online: true,
  online_pickup_only: false,
  in_store: true,
  members_only: true,
  active: true,
  sort: 0,
} as Promotion)

describe('order_coupon promotions', () => {
  it('parses valid order_coupon payloads, forces full-menu scope, and enforces members_only', () => {
    const parsed = parsePromotionInput({
      title: 'Kupon 20 zł od 100 zł',
      kind: 'order_coupon',
      min_order_amount: '100',
      coupon_amount: '20',
      coupon_days: '7',
      valid_from: '2026-12-15',
      valid_to: '2026-12-20',
      online: true,
      in_store: true,
      members_only: false,
      scope: 'categories',
      category_ids: ['cat-1'],
    })

    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.value.kind).toBe('order_coupon')
    expect(parsed.value.min_order_amount).toBe(100)
    expect(parsed.value.coupon_amount).toBe(20)
    expect(parsed.value.coupon_days).toBe(7)
    expect(parsed.value.discount_percent).toBe(0)
    expect(parsed.value.scope).toBe('all')
    expect(parsed.value.category_ids).toEqual([])
    expect(parsed.value.members_only).toBe(true)
  })

  it('excludes order_coupon from guests via promotionsFor while keeping it for members', () => {
    expect(promotionsFor([weeklyPromo], false)).toEqual([])
    expect(promotionsFor([weeklyPromo], true)).toEqual([weeklyPromo])
  })

  it('rejects out-of-range thresholds, coupon values, or validity days', () => {
    expect(parsePromotionInput({ title: 'Bad', kind: 'order_coupon', min_order_amount: '0', coupon_amount: '20', coupon_days: '7' }).ok).toBe(false)
    expect(parsePromotionInput({ title: 'Bad', kind: 'order_coupon', min_order_amount: '100', coupon_amount: '0', coupon_days: '7' }).ok).toBe(false)
    expect(parsePromotionInput({ title: 'Bad', kind: 'order_coupon', min_order_amount: '100', coupon_amount: '20', coupon_days: '400' }).ok).toBe(false)
  })

  it('formats labels, badges, and descriptions cleanly', () => {
    expect(discountLabel(weeklyPromo)).toBe('Kupon 20 zł')
    expect(promotionBadgeLines(weeklyPromo)).toEqual(['+20 zł', 'KUPON'])
    expect(describeReward(weeklyPromo)).toBe('Zamówienie od 100 zł - kupon 20 zł (ważny 7 dni)')
    expect(describeScope(weeklyPromo)).toBe('Zamówienie od 100 zł')
  })

  it('never applies an instant discount on the qualifying order itself', () => {
    const result = promotionDiscount([{ productId: 'p1', amount: 120, quantity: 2 }], [weeklyPromo], 'online_delivery', new Date('2026-12-16T14:00:00Z'))
    expect(result.discount).toBe(0)
    expect(result.applied).toEqual([])
  })

  it('matches qualifying orders by threshold, date window, and channel', () => {
    const insideWeek = new Date('2026-12-16T14:00:00Z')
    const afterWeek = new Date('2026-12-21T14:00:00Z')

    expect(qualifyingOrderCoupons([weeklyPromo], 99.99, insideWeek, 'online_delivery')).toHaveLength(0)
    expect(qualifyingOrderCoupons([weeklyPromo], 100, insideWeek, 'online_delivery')).toHaveLength(1)
    expect(qualifyingOrderCoupons([weeklyPromo], 150, insideWeek, 'in_store')).toHaveLength(1)
    expect(qualifyingOrderCoupons([weeklyPromo], 150, afterWeek, 'online_delivery')).toHaveLength(0)

    const upcoming = nextOrderCouponPromo([weeklyPromo], 75, insideWeek, 'online_delivery')
    expect(upcoming?.missing).toBe(25)
    expect(nextOrderCouponPromo([weeklyPromo], 100, insideWeek, 'online_delivery')).toBeNull()
  })
})
