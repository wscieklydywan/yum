import 'server-only'
import { NextResponse } from 'next/server'
import { createAdminClient, createClient } from '@/lib/supabase/server'
import { chatClosesAt, isUuid, type ChatBlock, type ChatSide } from '@/lib/order-chat'
import { GUEST_TOKEN_HEADER, verifyGuestOrderToken } from '@/lib/guest-order-token'
import { loadComplaint } from '@/lib/order-complaints-server'

export const BAR_CHAT_ROLES = ['admin', 'szef', 'kelner'] as const

export type ChatOrder = {
  id: string
  number: number | string
  status: string
  type: string
  customer: string | null
  customer_id: string | null
  driver_id: string | null
  created_at: string
  ready_at: string | null
  handed_off_at: string | null
  cancelled_at: string | null
  cancelled_by: string | null
  cancel_reason: string | null
  out_for_delivery_at: string | null
  scheduled_for: string | null
  phone: string | null
  address: string | null
  items: unknown
  subtotal: number | null
  discount: number | null
  delivery_fee: number | null
  total: number | null
  payment_method: string | null
  preferred_payment: string | null
  paid_at: string | null
  note: string | null
  is_test: boolean
}

const ORDER_FIELDS = 'id, number, status, type, customer, customer_id, driver_id, created_at, ready_at, handed_off_at, cancelled_at, cancelled_by, cancel_reason, out_for_delivery_at, scheduled_for, phone, address, items, subtotal, discount, delivery_fee, total, payment_method, preferred_payment, paid_at, note, is_test'

const noStore = { 'Cache-Control': 'private, no-store' }
export const chatError = (error: string, status: number) => NextResponse.json({ error }, { status, headers: noStore })

/** Signed-in user and their role (fresh from profiles, so revoked staff lose access at once). */
export async function chatViewer() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  const userId = typeof data?.claims?.sub === 'string' ? data.claims.sub : null
  if (!userId) return null
  const { data: profile } = await createAdminClient().from('profiles').select('role, full_name').eq('id', userId).maybeSingle()
  return { userId, role: (profile?.role as string | undefined) ?? 'klient', name: (profile?.full_name as string | undefined)?.trim() ?? '' }
}

export type ChatViewer = NonNullable<Awaited<ReturnType<typeof chatViewer>>>

/** Which side of the conversation this user is on for the order, or null when they have no access. */
export function chatSide(viewer: ChatViewer, order: ChatOrder, asCustomer = false): ChatSide | null {
  if (order.is_test && viewer.role !== 'admin' && order.customer_id !== viewer.userId) return null
  if (asCustomer && order.customer_id && order.customer_id === viewer.userId) return 'customer'
  if ((BAR_CHAT_ROLES as readonly string[]).includes(viewer.role)) return 'bar'
  if (viewer.role === 'kierowca' && order.driver_id === viewer.userId) return 'driver'
  if (order.customer_id && order.customer_id === viewer.userId) return 'customer'
  return null
}

/**
 * Every order has a chat while its window is open. A guest proves ownership with the signed token
 * stored in their browser (no account, no Realtime).
 */
export async function loadChatAccess(orderId: string, request?: Request) {
  if (!isUuid(orderId)) return { response: chatError('Nie znaleziono rozmowy.', 404) }
  const asCustomer = Boolean(request && new URL(request.url).searchParams.get('as') === 'customer')
  const isGuest = verifyGuestOrderToken(request?.headers.get(GUEST_TOKEN_HEADER)) === orderId
  const viewer = isGuest ? null : await chatViewer()
  if (!isGuest && !viewer) return { response: chatError('Zaloguj się ponownie.', 401) }
  const [{ data: order }, complaint, blockRow, { data: lastMessage }] = await Promise.all([
    createAdminClient().from('orders').select(ORDER_FIELDS).eq('id', orderId).maybeSingle<ChatOrder>(),
    loadComplaint(orderId),
    loadChatBlock(orderId),
    createAdminClient().from('order_messages').select('created_at').eq('order_id', orderId).order('created_at', { ascending: false }).limit(1).maybeSingle<{ created_at: string }>(),
  ])
  if (!order) return { response: chatError('Nie znaleziono rozmowy.', 404) }
  if (isGuest && order.customer_id) return { response: chatError('Nie znaleziono rozmowy.', 404) }
  const side: ChatSide | null = viewer ? chatSide(viewer, order, asCustomer) : 'customer'
  if (!side) return { response: chatError('Brak dostępu do tej rozmowy.', 403) }
  const closesAt = chatClosesAt(order, complaint?.expires_at, lastMessage?.created_at)
  const closedByStaff = Boolean(blockRow?.closed_at)
  return { viewer, order, side, closesAt, open: !closedByStaff && Date.now() < closesAt, closedByStaff, complaint, guest: isGuest, blockRow }
}

export type ChatBlockRow = { blocked_at: string | null; blocked_by_side: 'bar' | 'driver' | null; muted_until: string | null; strikes: number; closed_at: string | null }

export async function loadChatBlock(orderId: string) {
  const { data } = await createAdminClient().from('order_chat_blocks').select('blocked_at, blocked_by_side, muted_until, strikes, closed_at').eq('order_id', orderId).maybeSingle<ChatBlockRow>()
  return data ?? null
}

/** Manual block wins over an active anti-spam mute; an expired mute is no block at all. */
export function activeChatBlock(row: ChatBlockRow | null, now = Date.now()): ChatBlock | null {
  if (!row) return null
  if (row.blocked_at) return { kind: 'blocked', by: row.blocked_by_side ?? 'bar' }
  if (row.muted_until && new Date(row.muted_until).getTime() > now) return { kind: 'muted', until: row.muted_until }
  return null
}

export const isOnRoute = (order: ChatOrder) => order.status === 'ready' && Boolean(order.out_for_delivery_at) && Boolean(order.driver_id)
