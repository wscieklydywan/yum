import type { ComplaintStatus, CustomerComplaint, StaffComplaint } from '@/lib/order-complaints'

export type ChatSide = 'customer' | 'bar' | 'driver'

export type ChatMessageKind = 'text' | 'complaint' | 'resolution'

export type ChatMessage = { id: string; side: ChatSide; name: string; body: string; at: string; kind?: ChatMessageKind }

/** `blocked` lasts until the chat closes (or staff unblock); `muted` is the automatic anti-spam pause. */
export type ChatBlock = { kind: 'blocked'; by: 'bar' | 'driver' } | { kind: 'muted'; until: string }

export type ChatThread = {
  orderId: string
  number: number | string
  side: ChatSide
  title: string
  subtitle: string
  open: boolean
  canWrite: boolean
  /** Staff (bar or the driver on route) can block and unblock the customer. */
  canModerate: boolean
  block: ChatBlock | null
  /** Bar can close the conversation and delete its history right away. */
  canClose?: boolean
  closesAt: string
  otherReadAt: string | null
  messages: ChatMessage[]
  /** Guest browsers have no Realtime access and poll the open thread instead. */
  guest?: boolean
  complaint?: StaffComplaint | CustomerComplaint | null
}

export type ChatUnread = { orderId: string; number: number | string; unread: number; lastAt: string; lastFrom: ChatSide; customer?: string; preview?: string; status?: string; complaint?: ComplaintStatus }

export const CHAT_MAX_LENGTH = 1000
export const CHAT_UNREAD_KEY = '/api/chat/unread'
export const chatKey = (orderId: string) => `/api/chat/${orderId}`

/** URL param that marks "this chat is open on screen" – the service worker skips the push for it. */
export const CHAT_PARAM = 'czat'

const CLOSE_AFTER_FINISH_MS = 3 * 60 * 60 * 1000
const CLOSE_AFTER_CREATE_MS = 24 * 60 * 60 * 1000

type ChatWindowOrder = { status: string; created_at: string; handed_off_at?: string | null; cancelled_at?: string | null }

/**
 * Open from placing the order; closes 3 h after hand-off/cancel, or 24 h after creation if it never finished.
 * Every message pushes the close to 3 h after it, but never past 24 h from creation (the nightly purge).
 * A problem report keeps it open until the report expires (48 h).
 */
export function chatClosesAt(order: ChatWindowOrder, complaintExpiresAt?: string | null, lastMessageAt?: string | null) {
  const finishedAt = order.status === 'handed_off' ? order.handed_off_at : order.status === 'cancelled' ? order.cancelled_at : null
  const createdAt = new Date(order.created_at).getTime()
  let regular = finishedAt ? new Date(finishedAt).getTime() + CLOSE_AFTER_FINISH_MS : createdAt + CLOSE_AFTER_CREATE_MS
  if (finishedAt && lastMessageAt) {
    const extended = Math.min(new Date(lastMessageAt).getTime() + CLOSE_AFTER_FINISH_MS, createdAt + CLOSE_AFTER_CREATE_MS)
    regular = Math.max(regular, extended)
  }
  return complaintExpiresAt ? Math.max(regular, new Date(complaintExpiresAt).getTime()) : regular
}

/** Newest message time per order, from rows sorted in any order. */
export function lastMessageTimes(rows: { order_id: string; created_at: string }[] | null | undefined) {
  const latest = new Map<string, string>()
  for (const row of rows ?? []) if ((latest.get(row.order_id) ?? '') < row.created_at) latest.set(row.order_id, row.created_at)
  return latest
}

/** localStorage list of guest orders; tokens let the browser read only its own orders. */
export const GUEST_ORDERS_STORAGE = 'yummy-guest-orders'
export type StoredGuestOrder = { id: string; number: number | string; token: string; createdAt: string }

export function readGuestOrders(): StoredGuestOrder[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(GUEST_ORDERS_STORAGE) ?? '[]') as unknown
    return Array.isArray(parsed) ? parsed.filter((entry): entry is StoredGuestOrder => Boolean(entry && typeof entry.id === 'string' && typeof entry.token === 'string')) : []
  } catch {
    return []
  }
}

export function writeGuestOrders(orders: StoredGuestOrder[]) {
  try {
    if (orders.length) localStorage.setItem(GUEST_ORDERS_STORAGE, JSON.stringify(orders.slice(0, 5)))
    else localStorage.removeItem(GUEST_ORDERS_STORAGE)
    window.dispatchEvent(new Event(GUEST_ORDERS_STORAGE))
  } catch {}
}

export const guestTokenFor = (orderId: string) => (typeof window === 'undefined' ? null : readGuestOrders().find((order) => order.id === orderId)?.token ?? null)

export const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
