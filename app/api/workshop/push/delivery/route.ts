import { after, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles } from '@/lib/workshop-auth'
import { isUuid } from '@/lib/order-chat'
import { orderOnRoutePush, sendCustomerOrderPush } from '@/lib/push'

/** Called right after a driver starts delivery; the server verifies the order is on route before notifying the customer. */
export async function POST(request: Request) {
  const auth = await authorizeRoles(['admin', 'szef', 'kelner', 'kierowca'])
  if ('response' in auth) return auth.response
  const body = (await request.json().catch(() => null)) as { orderId?: string } | null
  if (!body?.orderId || typeof body.orderId !== 'string' || !isUuid(body.orderId)) {
    return NextResponse.json({ error: 'Brak zamówienia.' }, { status: 400 })
  }

  const { data: order } = await createAdminClient()
    .from('orders')
    .select('id, number, status, customer_id, out_for_delivery_at')
    .eq('id', body.orderId)
    .maybeSingle()

  if (order && order.status === 'ready' && Boolean(order.out_for_delivery_at)) {
    after(() =>
      sendCustomerOrderPush(
        { userId: (order.customer_id as string | null) ?? null, orderId: order.id as string },
        orderOnRoutePush(order.number, order.id as string),
      ),
    )
  }
  return NextResponse.json({ ok: true })
}
