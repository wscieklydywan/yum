import 'server-only'
import { createAdminClient } from '@/lib/supabase/server'
import { loadComplaints, toCustomerComplaint } from '@/lib/order-complaints-server'
import { loadOrderCouponGrants } from '@/lib/order-coupons-server'
import type { CustomerOrder, CustomerOrderStatus } from '@/lib/use-customer-orders'

export async function loadCustomerOrders(userId: string): Promise<CustomerOrder[] | null> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('orders')
    .select('id, number, status, type, items, subtotal, discount, delivery_fee, total, loyalty_points, club_savings, payment_method, preferred_payment, paid_at, note, scheduled_for, created_at, ready_at, handed_off_at, out_for_delivery_at, cancel_reason, cancelled_by')
    .eq('customer_id', userId)
    .order('created_at', { ascending: false })
    .limit(5)

  if (error) return null

  const orders: CustomerOrder[] = (data ?? []).map((order) => ({
    id: order.id as string,
    number: order.number,
    status: order.status as CustomerOrderStatus,
    type: order.type,
    subtotal: Number(order.subtotal ?? 0),
    discount: Number(order.discount ?? 0),
    delivery_fee: Number(order.delivery_fee ?? 0),
    total: Number(order.total ?? 0),
    club_savings: Number(order.club_savings ?? 0),
    loyalty_points: typeof order.loyalty_points === 'number' ? order.loyalty_points : null,
    payment_method: typeof order.payment_method === 'string' && order.paid_at ? order.payment_method.slice(0, 40) : null,
    preferred_payment: order.preferred_payment === 'cash' || order.preferred_payment === 'card' ? order.preferred_payment : null,
    paid_at: typeof order.paid_at === 'string' ? order.paid_at : null,
    note: typeof order.note === 'string' && order.note.trim() ? order.note.slice(0, 300) : null,
    scheduled_for: typeof order.scheduled_for === 'string' ? order.scheduled_for : null,
    created_at: order.created_at,
    ready_at: typeof order.ready_at === 'string' ? order.ready_at : null,
    handed_off_at: typeof order.handed_off_at === 'string' ? order.handed_off_at : null,
    out_for_delivery_at: typeof order.out_for_delivery_at === 'string' ? order.out_for_delivery_at : null,
    cancel_reason: typeof order.cancel_reason === 'string' ? order.cancel_reason : null,
    cancelled_by: order.cancelled_by === 'staff' || order.cancelled_by === 'customer' ? order.cancelled_by : null,
    items: Array.isArray(order.items)
      ? order.items.flatMap((item) => {
          if (!item || typeof item !== 'object') return []
          const line = item as { name?: unknown; quantity?: unknown; options?: unknown; unitPrice?: unknown; set?: unknown; setTitle?: unknown; label?: unknown }
          if (typeof line.name !== 'string') return []
          return [{
            name: line.name.slice(0, 120),
            quantity: Number.isInteger(line.quantity) ? Number(line.quantity) : 1,
            unitPrice: typeof line.unitPrice === 'number' && Number.isFinite(line.unitPrice) ? line.unitPrice : null,
            ...(typeof line.options === 'string' ? { options: line.options.slice(0, 160) } : {}),
            ...(typeof line.set === 'string' ? { set: line.set.slice(0, 40) } : {}),
            ...(typeof line.setTitle === 'string' ? { setTitle: line.setTitle.slice(0, 80) } : {}),
            ...(typeof line.label === 'string' ? { label: line.label.slice(0, 120) } : {}),
          }]
        })
      : [],
  }))

  const orderIds = orders.map((order) => order.id)
  if (!orderIds.length) return orders

  const [complaints, earnedCoupons] = await Promise.all([
    loadComplaints(orderIds),
    loadOrderCouponGrants(admin, orderIds),
  ])

  return orders.map((order) => {
    const row = complaints.get(order.id)
    return {
      ...order,
      complaint: row ? toCustomerComplaint(row) : null,
      earned_coupons: earnedCoupons.get(order.id) ?? [],
    }
  })
}
