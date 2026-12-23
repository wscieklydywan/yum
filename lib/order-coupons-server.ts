import 'server-only'
import type { createAdminClient } from './supabase/server'
import {
  qualifyingOrderCoupons,
  type EarnedOrderCoupon,
  type Promotion,
  type PromotionChannel,
} from './promotions'

type Admin = ReturnType<typeof createAdminClient>

export type PendingCouponSummary = {
  promotionTitle: string
  minOrderAmount: number
  couponAmount: number
  couponDays: number
}

/**
 * Records pending coupon grants for every active "spend >= X -> get Y zł coupon" promotion
 * matched by the order. Coupons become active once the order is marked `handed_off`.
 */
export async function recordOrderCouponGrants(options: {
  admin: Admin
  orderId: string
  customerId: string | null
  activePromotions: Promotion[]
  orderAmountNetOfDelivery: number
  channel: PromotionChannel
  date?: Date
}): Promise<PendingCouponSummary[]> {
  const { admin, orderId, customerId, activePromotions, orderAmountNetOfDelivery, channel, date = new Date() } = options
  if (!customerId) return []
  const matched = qualifyingOrderCoupons(activePromotions, orderAmountNetOfDelivery, date, channel)
  if (!matched.length) return []

  const rows = matched.map((promotion) => ({
    order_id: orderId,
    promotion_id: promotion.id,
    promotion_title: promotion.title,
    min_order_amount: Number(promotion.min_order_amount),
    coupon_amount: Number(promotion.coupon_amount),
    coupon_days: promotion.coupon_days || 7,
    customer_id: customerId,
    status: 'pending',
  }))

  const { error } = await admin
    .from('order_coupon_grants')
    .upsert(rows, { onConflict: 'order_id,promotion_id', ignoreDuplicates: true })
  if (error) {
    console.error('[order-coupons] failed to insert grants', error)
    return []
  }

  return matched.map((promotion) => ({
    promotionTitle: promotion.title,
    minOrderAmount: Number(promotion.min_order_amount),
    couponAmount: Number(promotion.coupon_amount),
    couponDays: promotion.coupon_days || 7,
  }))
}

/** Loads pending/issued/used coupon grants keyed by order ID for tracking cards. */
export async function loadOrderCouponGrants(admin: Admin, orderIds: string[]) {
  const map = new Map<string, EarnedOrderCoupon[]>()
  if (!orderIds.length) return map

  const { data, error } = await admin
    .from('order_coupon_grants')
    .select('id, order_id, promotion_id, promotion_title, min_order_amount, coupon_amount, coupon_days, status, code, expires_at')
    .in('order_id', orderIds)
    .in('status', ['pending', 'issued', 'used'])
    .order('created_at', { ascending: true })

  if (error || !data) return map

  for (const row of data) {
    const orderId = row.order_id as string
    const list = map.get(orderId) ?? []
    list.push({
      id: row.id as string,
      promotionId: (row.promotion_id as string | null) ?? null,
      promotionTitle: String(row.promotion_title ?? ''),
      minOrderAmount: Number(row.min_order_amount ?? 0),
      couponAmount: Number(row.coupon_amount ?? 0),
      couponDays: Number(row.coupon_days ?? 7),
      status: row.status as EarnedOrderCoupon['status'],
      code: (row.code as string | null) ?? null,
      expiresAt: (row.expires_at as string | null) ?? null,
    })
    map.set(orderId, list)
  }

  return map
}
