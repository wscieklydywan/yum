import type { ComplaintStatus, CustomerComplaint, StaffComplaint } from '@/lib/order-complaints'

export type ChatSide = 'customer' | 'bar' | 'driver'

export type ChatMessageKind = 'text' | 'complaint' | 'resolution'

export type ChatMilestone = { id: string; label: string; at: string }

export type ChatMessage = { id: string; side: ChatSide; name: string; body: string; at: string; kind?: ChatMessageKind; imageFiles?: string[] }

/** `blocked` lasts until the chat closes (or staff unblock); `muted` is the automatic anti-spam pause. */
export type ChatBlock = { kind: 'blocked'; by: 'bar' | 'driver' } | { kind: 'muted'; until: string }

export type ChatOrderItem = { name: string; quantity: number; unitPrice: number | null; options?: string }

export type ChatOrderSummary = {
  status: 'new' | 'preparing' | 'ready' | 'handed_off' | 'cancelled'
  type: string
  customer: string
  phone: string | null
  address: string | null
  driverName: string | null
  createdAt: string
  readyAt: string | null
  outForDeliveryAt: string | null
  handedOffAt: string | null
  cancelledAt: string | null
  cancelledBy: string | null
  cancelReason: string | null
  scheduledFor: string | null
  items: ChatOrderItem[]
  subtotal: number
  discount: number
  deliveryFee: number
  total: number
  paymentLabel: string | null
  paid: boolean
  note: string | null
}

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
  milestones?: ChatMilestone[]
  /** Guest browsers have no Realtime access and poll the open thread instead. */
  guest?: boolean
  canReportProblem?: boolean
  /** Yummy Club customer profile id when staff views a member's chat. */
  customerId?: string | null
  complaint?: StaffComplaint | CustomerComplaint | null
  /** Full order & tracking snapshot shown when Bar taps the customer/order header. */
  orderSummary?: ChatOrderSummary
}

export type ChatUnread = { orderId: string; number: number | string; unread: number; hasMessages?: boolean; lastAt: string; lastFrom: ChatSide; customer?: string; preview?: string; status?: string; complaint?: ComplaintStatus }

export const CHAT_MAX_LENGTH = 1000
export const CHAT_TEXT_MAX = 700
export const CHAT_UNREAD_KEY = '/api/chat/unread'
export const CHAT_UNREAD_CUSTOMER_KEY = '/api/chat/unread?as=customer'
export const chatKey = (orderId: string, asCustomer = false) => `/api/chat/${orderId}${asCustomer ? '?as=customer' : ''}`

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

export const CHAT_IMAGE_MAX_BYTES = 512 * 1024
export const CHAT_MAX_IMAGES_PER_ORDER = 6
export const CHAT_IMAGE_FILE_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/i
const CHAT_IMAGE_BLOCK = /(?:\n|^)\[img:([^\]]+)\]\s*$/i

export function extractChatImages(raw: string): { text: string; imageFiles: string[] } {
  let text = raw
  const found: string[] = []
  while (true) {
    const match = text.match(CHAT_IMAGE_BLOCK)
    if (!match) break
    const files = match[1]
      .split(',')
      .map((part) => part.trim())
      .filter((part) => CHAT_IMAGE_FILE_PATTERN.test(part))
    if (!files.length) break
    found.unshift(...files)
    text = text.slice(0, match.index).trim()
  }
  const unique: string[] = []
  for (const file of found) {
    if (!unique.includes(file)) unique.push(file)
    if (unique.length >= CHAT_MAX_IMAGES_PER_ORDER) break
  }
  return { text, imageFiles: unique }
}

export function encodeChatImages(text: string, imageFiles?: string[] | null) {
  const trimmed = text.trim()
  const files = (imageFiles ?? []).filter((file, index, list) => CHAT_IMAGE_FILE_PATTERN.test(file) && list.indexOf(file) === index).slice(0, CHAT_MAX_IMAGES_PER_ORDER)
  if (!files.length) return trimmed
  const marker = `[img:${files.join(',')}]`
  return trimmed ? `${trimmed}\n${marker}` : marker
}

export function chatPreviewText(raw: string) {
  const { text, imageFiles } = extractChatImages(raw)
  if (text && imageFiles.length) return `📷 ${text}`
  if (imageFiles.length === 1) return '📷 Zdjęcie'
  if (imageFiles.length > 1) return `📷 ${imageFiles.length} ${imageFiles.length < 5 ? 'zdjęcia' : 'zdjęć'}`
  return text
}

export function chatImageUrl(orderId: string, file: string, guestToken?: string | null) {
  const base = `/api/chat/${orderId}/image/${encodeURIComponent(file)}`
  return guestToken ? `${base}?t=${encodeURIComponent(guestToken)}` : base
}
