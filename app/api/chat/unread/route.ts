import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { BAR_CHAT_ROLES, chatError, chatViewer } from '@/lib/order-chat-server'
import { autoResolveExpiredComplaints } from '@/lib/order-complaints-server'
import { chatClosesAt, chatPreviewText, lastMessageTimes, type ChatSide, type ChatUnread } from '@/lib/order-chat'
import { purgeExpiredChatAttachments } from '@/lib/order-chat-attachments'

const noStore = { 'Cache-Control': 'private, no-store' }

/** Open conversations of the signed-in user with the number of messages they have not read yet. */
export async function GET(request: Request) {
  const viewer = await chatViewer()
  if (!viewer) return chatError('Zaloguj się ponownie.', 401)
  const asCustomer = new URL(request.url).searchParams.get('as') === 'customer'
  const side: ChatSide = asCustomer ? 'customer' : (BAR_CHAT_ROLES as readonly string[]).includes(viewer.role) ? 'bar' : viewer.role === 'kierowca' ? 'driver' : 'customer'

  const admin = createAdminClient()
  // Staff also see guest orders (they only have messages after a problem report); 72 h covers the 48 h report window.
  let orders = admin.from('orders').select('id, number, status, customer, created_at, handed_off_at, cancelled_at, is_test')
    .gte('created_at', new Date(Date.now() - (side === 'customer' ? 30 * 24 : 72) * 60 * 60 * 1000).toISOString())
  if (side !== 'customer' && viewer.role !== 'admin') orders = orders.eq('is_test', false)
  if (side === 'customer') orders = orders.eq('customer_id', viewer.userId)
  if (side === 'driver') orders = orders.eq('driver_id', viewer.userId)
  const { data: rows } = await orders.limit(300)
  const candidateIds = (rows ?? []).map((order) => order.id as string)
  await autoResolveExpiredComplaints(candidateIds)
  void purgeExpiredChatAttachments().catch(() => {})
  const [{ data: complaints }, { data: closed }, { data: messageTimes }] = candidateIds.length
    ? await Promise.all([
        admin.from('order_complaints').select('order_id, expires_at').in('order_id', candidateIds),
        admin.from('order_chat_blocks').select('order_id').in('order_id', candidateIds).not('closed_at', 'is', null),
        admin.from('order_messages').select('order_id, created_at').in('order_id', candidateIds),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }]
  const complaintExpiry = new Map((complaints ?? []).map((row) => [row.order_id as string, row.expires_at as string]))
  const closedIds = new Set((closed ?? []).map((row) => row.order_id as string))
  const lastMessageAt = lastMessageTimes(messageTimes as { order_id: string; created_at: string }[] | null)
  const now = Date.now()
  const openOrders = (rows ?? [])
    .filter((order) => !closedIds.has(order.id) && now < chatClosesAt(order, complaintExpiry.get(order.id), lastMessageAt.get(order.id)))
    .map((order) => order.is_test ? { ...order, number: `${String(order.number).padStart(4, '0')} TEST` } : order)
  if (!openOrders.length) return NextResponse.json({ chats: [] }, { headers: noStore })

  const ids = openOrders.map((order) => order.id)
  const [{ data: messages }, { data: reads }] = await Promise.all([
    admin.from('order_messages').select('order_id, sender_side, body, created_at').in('order_id', ids).order('created_at', { ascending: true }),
    admin.from('order_chat_reads').select('order_id, read_at').in('order_id', ids).eq('side', side),
  ])
  const readAt = new Map((reads ?? []).map((read) => [read.order_id as string, read.read_at as string]))
  const byOrder = new Map<string, ChatUnread>()
  for (const message of messages ?? []) {
    const order = openOrders.find((candidate) => candidate.id === message.order_id)!
    const entry: ChatUnread = byOrder.get(message.order_id) ?? { orderId: message.order_id, number: order.number, unread: 0, hasMessages: true, lastAt: message.created_at, lastFrom: message.sender_side as ChatSide, status: order.status }
    entry.hasMessages = true
    entry.lastAt = message.created_at
    entry.lastFrom = message.sender_side as ChatSide
    if (side !== 'customer') {
      entry.customer = (order.customer as string | null)?.trim() || 'Klient'
      entry.preview = chatPreviewText(String(message.body ?? '')).slice(0, 120)
    }
    const read = readAt.get(message.order_id)
    if (message.sender_side !== side && (!read || message.created_at > read)) entry.unread += 1
    byOrder.set(message.order_id, entry)
  }
  // Customers also get open chats without messages, so the history can offer "Napisz do nas".
  if (side === 'customer') for (const order of openOrders) if (!byOrder.has(order.id)) byOrder.set(order.id, { orderId: order.id, number: order.number, unread: 0, hasMessages: false, lastAt: order.created_at, lastFrom: 'customer' })

  return NextResponse.json({ chats: [...byOrder.values()] }, { headers: noStore })
}
