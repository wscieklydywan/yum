import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { verifyGuestOrderToken } from '@/lib/guest-order-token'
import { loadComplaints, toCustomerComplaint } from '@/lib/order-complaints-server'
import { loadOrderCouponGrants } from '@/lib/order-coupons-server'
import { chatClosesAt, lastMessageTimes } from '@/lib/order-chat'

const noStore = { 'Cache-Control': 'private, no-store' }
const MAX_TOKENS = 5
/** A guest browser only tracks recent orders or ones carrying an active earned coupon. */
const GUEST_WINDOW_MS = 14 * 24 * 60 * 60 * 1000

/** Orders placed without an account, readable only with the signed tokens this browser received. */
export async function POST(request: Request) {
  const payload = (await request.json().catch(() => null)) as { tokens?: unknown } | null
  const tokens = Array.isArray(payload?.tokens) ? payload.tokens.slice(0, MAX_TOKENS) : []
  const ids = [...new Set(tokens.map((token) => verifyGuestOrderToken(typeof token === 'string' ? token : null)).filter((id): id is string => Boolean(id)))]
  if (!ids.length) return NextResponse.json({ orders: [] }, { headers: noStore })

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('orders')
    .select('id, number, status, type, items, total, note, preferred_payment, scheduled_for, created_at, ready_at, handed_off_at, out_for_delivery_at, cancelled_at, cancel_reason, cancelled_by')
    .in('id', ids)
    .is('customer_id', null)
    .gte('created_at', new Date(Date.now() - GUEST_WINDOW_MS).toISOString())
  if (error) return NextResponse.json({ error: 'unavailable' }, { status: 503, headers: noStore })

  const orderIds = (data ?? []).map((order) => order.id as string)
  const [complaints, { data: messages }, { data: reads }, { data: closed }, earnedCoupons] = orderIds.length
    ? await Promise.all([
        loadComplaints(orderIds),
        admin.from('order_messages').select('order_id, sender_side, created_at').in('order_id', orderIds),
        admin.from('order_chat_reads').select('order_id, read_at').in('order_id', orderIds).eq('side', 'customer'),
        admin.from('order_chat_blocks').select('order_id').in('order_id', orderIds).not('closed_at', 'is', null),
        loadOrderCouponGrants(admin, orderIds),
      ])
    : [new Map(), { data: [] }, { data: [] }, { data: [] }, new Map()]
  const readAt = new Map((reads ?? []).map((read) => [read.order_id as string, read.read_at as string]))
  const closedIds = new Set((closed ?? []).map((row) => row.order_id as string))
  const unread = new Map<string, number>()
  const hasMsgOrders = new Set<string>()
  const lastMessageAt = lastMessageTimes(messages as { order_id: string; created_at: string }[] | null)
  for (const message of messages ?? []) {
    hasMsgOrders.add(message.order_id as string)
    if (message.sender_side === 'customer') continue
    const read = readAt.get(message.order_id as string)
    if (!read || (message.created_at as string) > read) unread.set(message.order_id as string, (unread.get(message.order_id as string) ?? 0) + 1)
  }

  const now = Date.now()
  const orders = (data ?? []).map((order) => {
    const row = complaints.get(order.id as string)
    const chatOpen = !closedIds.has(order.id as string) && now < chatClosesAt(order as { status: string; created_at: string }, row?.expires_at, lastMessageAt.get(order.id as string))
    return {
      id: order.id as string,
      number: order.number,
      status: order.status,
      type: order.type,
      total: Number(order.total ?? 0),
      note: typeof order.note === 'string' && order.note.trim() ? order.note.slice(0, 500) : null,
      preferred_payment: order.preferred_payment === 'cash' || order.preferred_payment === 'card' ? order.preferred_payment : null,
      scheduled_for: typeof order.scheduled_for === 'string' ? order.scheduled_for : null,
      created_at: order.created_at,
      ready_at: order.ready_at ?? null,
      handed_off_at: order.handed_off_at ?? null,
      out_for_delivery_at: order.out_for_delivery_at ?? null,
      cancel_reason: order.cancelled_by === 'staff' ? order.cancel_reason ?? null : null,
      cancelled_by: order.cancelled_by ?? null,
      items: Array.isArray(order.items)
        ? order.items.flatMap((item) => {
            const line = item as { name?: unknown; quantity?: unknown; options?: unknown; unitPrice?: unknown; set?: unknown; setTitle?: unknown; label?: unknown } | null
            if (!line || typeof line.name !== 'string') return []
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
      complaint: row ? toCustomerComplaint(row) : null,
      chat: chatOpen ? { unread: unread.get(order.id as string) ?? 0, hasMessages: hasMsgOrders.has(order.id as string) } : null,
      earned_coupons: earnedCoupons.get(order.id as string) ?? [],
    }
  })
  return NextResponse.json({ orders }, { headers: noStore })
}
