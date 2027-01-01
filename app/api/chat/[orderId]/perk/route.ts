import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { BAR_CHAT_ROLES, chatError, loadChatAccess } from '@/lib/order-chat-server'
import { createOrderPerk, formatPerkMessageBody } from '@/lib/order-perks-server'
import { formatOrderNumber } from '@/lib/order-number'
import { sendChatPush } from '@/lib/push'
import type { ChatMessage } from '@/lib/order-chat'
import type { PerkKind } from '@/lib/order-complaints'

const noStore = { 'Cache-Control': 'private, no-store' }
type Params = { params: Promise<{ orderId: string }> }

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim().slice(0, max) : '')

/** Bar sends a proactive perk (Stars, discount code or free item) directly inside the order chat. */
export async function POST(request: Request, { params }: Params) {
  const access = await loadChatAccess((await params).orderId, request)
  if ('response' in access) return access.response
  const { order, side, open, viewer } = access
  if (!viewer || side !== 'bar' || !(BAR_CHAT_ROLES as readonly string[]).includes(viewer.role)) {
    return chatError('Brak uprawnień.', 403)
  }
  if (!open) return chatError('Rozmowa jest już zamknięta.', 409)

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const kind = payload?.kind as PerkKind
  if (kind !== 'points' && kind !== 'discount' && kind !== 'free_item') {
    return chatError('Wybierz rodzaj bonusu.', 400)
  }
  const messageText = text(payload?.message, 600)

  const admin = createAdminClient()
  const result = await createOrderPerk({
    admin,
    order,
    actorId: viewer.userId,
    resolution: kind,
    productId: text(payload?.productId, 80),
    discountType: payload?.discountType === 'percent' ? 'percent' : 'amount',
    discountValue: Number(String(payload?.discountValue ?? '').replace(',', '.')),
    points: Number(payload?.points),
    reasonLabel: 'Bonus od baru',
  })
  if ('error' in result) return chatError(result.error, result.status)

  const body = formatPerkMessageBody(result.summary, messageText, result.detail.code, result.codeExpiresAt)
  const { data: inserted, error } = await admin
    .from('order_messages')
    .insert({ order_id: order.id, sender_id: viewer.userId, sender_side: 'bar', sender_name: 'Yummy', body, kind: 'resolution' })
    .select('id, sender_side, sender_name, body, created_at, kind')
    .single()
  if (error || !inserted) return chatError('Nie udało się wysłać wiadomości.', 503)

  await admin.from('order_chat_reads').upsert({ order_id: order.id, side: 'bar', read_at: inserted.created_at }, { onConflict: 'order_id,side' })
  await sendChatPush({ kind: 'customer', userId: order.customer_id ?? null, orderId: order.id }, order.id, {
    title: `Yummy · zamówienie ${formatOrderNumber(order.number)}`,
    body: result.summary ?? 'Przyznaliśmy bonus do Twojego konta.',
  })

  const message: ChatMessage = {
    id: inserted.id,
    side: 'bar',
    name: inserted.sender_name,
    body: inserted.body,
    at: inserted.created_at,
    kind: 'resolution',
  }
  return NextResponse.json(message, { status: 201, headers: noStore })
}
