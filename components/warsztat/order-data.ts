import type { PackagingKind } from '@/lib/packaging'
import type { PaymentPart } from '@/lib/fiscal-receipt'
import type { VatLetter } from '@/lib/vat'
import { midnightAfter } from '../../lib/business-day'

export type OrderStatus = 'new' | 'preparing' | 'ready' | 'handed_off' | 'cancelled'
export type ActiveOrderStatus = Extract<OrderStatus, 'new' | 'preparing' | 'ready'>
export const activeStatuses: ActiveOrderStatus[] = ['new', 'preparing', 'ready']

export type Station = 'kitchen' | 'cashier'
export const stationLabels: Record<Station, string> = { kitchen: 'Kuchnia', cashier: 'Bar' }

export type OrderItem = {
  /** Stable item id assigned by the database; receipts and refunds reference items by it. */
  id?: string
  quantity: number
  /** Units already on a receipt (printed or being printed). Maintained by the server only. */
  receipted?: number
  /** Units refunded from a receipt. Maintained by the server only. */
  refunded?: number
  /** Added by the bar after the order was placed. */
  added?: boolean
  name: string
  options?: string
  station?: Station
  done?: boolean
  cancelled?: boolean
  problem?: string
  /** Gross unit price in PLN including options, set server-side when the order is created. */
  unitPrice?: number
  /** Menu VAT letter copied from the product (A 23%, B 8%, C 5%, D 0%). Missing means the product's rate was never verified. */
  vat?: VatLetter
  /** Takeaway packaging line – billed and printed on the receipt, but never shown on station boards. */
  packaging?: PackagingKind
  /** Manual price surcharge added by the bar – billed on the receipt, never shown on station boards. */
  surcharge?: boolean
  /** Shared by a set's main product and its parts (drink, fries…), so each station groups them under one badge. */
  set?: string
  /** Optional display title for a set/box group on station boards (e.g. "PARTY BOX 150"). */
  setTitle?: string
  /** Short station-board name of a set part ("Pepsi"); `name` stays the receipt name. */
  label?: string
}

export type SetGroup = { key: string; set?: string; title?: string; items: IndexedOrderItem[] }

/** Groups consecutive station items of one set; the title is the set's main product (also when it's on another station). */
export function groupBySet(order: KitchenOrder, items: IndexedOrderItem[]): SetGroup[] {
  const groups: SetGroup[] = []
  for (const item of items) {
    const last = groups.at(-1)
    if (item.set && last?.set === item.set) last.items.push(item)
    else {
      const lead = item.set ? order.items.find((entry) => entry.set === item.set && (entry.setTitle || !entry.label)) : undefined
      groups.push({ key: String(item.index), set: item.set, title: lead ? (lead.setTitle ?? lead.name) : undefined, items: [item] })
    }
  }
  return groups
}

export const isPackaging = (item: OrderItem) => Boolean(item.packaging)
/** Packaging and price surcharges are billed lines no station prepares – they always count as ready. */
export const isBillingOnly = (item: OrderItem) => Boolean(item.packaging || item.surcharge)

export type IndexedOrderItem = OrderItem & { index: number }

export type OrderAction = 'accept' | 'toggle_item' | 'report_problem' | 'resolve_problem' | 'cancel_item' | 'hand_off' | 'cancel_order' | 'restore_order' | 'undo_hand_off' | 'start_delivery' | 'return_delivery' | 'report_no_pickup' | 'resolve_no_pickup' | 'ack_customer_cancel'

export type CancelStation = 'bar' | 'kitchen'

/** The customer cancelled from Yummy Club – staff still have to see and confirm it on their station. */
export const isCustomerCancelled = (order: Pick<KitchenOrder, 'status' | 'cancelledBy'>) => order.status === 'cancelled' && order.cancelledBy === 'customer'
export const needsCancelAck = (order: KitchenOrder, station: CancelStation) =>
  isCustomerCancelled(order) && !(station === 'bar' ? order.cancelAckBarAt : order.cancelAckKitchenAt)
/** Active orders plus customer cancellations that some station has not confirmed yet. */
export const isOnBoard = (order: KitchenOrder) =>
  order.status === 'new' || order.status === 'preparing' || order.status === 'ready' || needsCancelAck(order, 'bar') || needsCancelAck(order, 'kitchen')
/** The lane a card sits in – a cancelled order stays where it was until it is confirmed. */
export const boardStatus = (order: KitchenOrder): OrderStatus => isCustomerCancelled(order) ? order.cancelledFrom ?? 'new' : order.status

/** Ready delivery order a driver already took – the bar sees it only in the „W trasie” strip. */
export const isInDelivery = (order: Pick<KitchenOrder, 'status' | 'outForDeliveryAt'>) => order.status === 'ready' && Boolean(order.outForDeliveryAt)

/** Driver brought it back because the customer did not pick up – waits for the bar's decision. */
export const isDeliveryFailed = (order: Pick<KitchenOrder, 'status' | 'deliveryFailedAt'>) => order.status === 'ready' && Boolean(order.deliveryFailedAt)

export function stationItems(order: KitchenOrder, station: Station): IndexedOrderItem[] {
  return order.items
    .map((item, index) => ({ ...item, index }))
    .filter((item) => (item.station ?? 'kitchen') === station && !item.cancelled && !isBillingOnly(item))
}

export function stationProgress(order: KitchenOrder, station: Station) {
  const items = stationItems(order, station)
  return { items, done: items.filter((item) => item.done).length, total: items.length }
}

export function orderProblems(order: KitchenOrder): IndexedOrderItem[] {
  return order.items.map((item, index) => ({ ...item, index })).filter((item) => item.problem && !item.cancelled)
}

export function pendingItems(order: KitchenOrder): IndexedOrderItem[] {
  return order.items.map((item, index) => ({ ...item, index })).filter((item) => !item.cancelled && !item.done && !isBillingOnly(item))
}

function withDerivedStatus(order: KitchenOrder): KitchenOrder {
  if (order.status !== 'preparing' && order.status !== 'ready') return order
  const active = order.items.filter((item) => !item.cancelled)
  const ready = active.length > 0 && active.every((item) => item.done || isBillingOnly(item))
  return { ...order, status: ready ? 'ready' : 'preparing', readyAt: ready ? order.readyAt ?? new Date().toISOString() : undefined }
}

// Mirrors public.workshop_order_action + orders_workflow trigger so the UI reacts before the realtime echo arrives.
export function applyOrderAction(order: KitchenOrder, action: OrderAction, index?: number, value?: string): KitchenOrder {
  const updateItem = (patch: (item: OrderItem) => OrderItem) => order.items.map((item, itemIndex) => itemIndex === index ? patch(item) : item)
  switch (action) {
    case 'accept': return withDerivedStatus({ ...order, status: 'preparing' })
    case 'toggle_item': return withDerivedStatus({ ...order, items: updateItem(({ problem: _problem, ...item }) => ({ ...item, done: value === 'true' })) })
    case 'report_problem': return withDerivedStatus({ ...order, items: updateItem((item) => ({ ...item, problem: value || 'Problem', done: false })) })
    case 'resolve_problem': return { ...order, items: updateItem(({ problem: _problem, ...item }) => item) }
    case 'cancel_item': return withDerivedStatus({ ...order, items: updateItem(({ problem: _problem, ...item }) => ({ ...item, cancelled: value !== 'false' })) })
    case 'hand_off': return { ...order, status: 'handed_off', handedOff: true, handedOffAt: new Date().toISOString() }
    case 'cancel_order': return { ...order, status: 'cancelled', cancelledFrom: order.status, cancelledAt: new Date().toISOString(), cancelReason: value?.trim() || undefined, cancelledBy: 'staff' }
    case 'restore_order': return withDerivedStatus({ ...order, status: (order.cancelledFrom ?? 'new') === 'new' ? 'new' : 'preparing', cancelledFrom: undefined, cancelledAt: undefined, cancelReason: undefined, cancelledBy: undefined, cancelAckBarAt: undefined, cancelAckKitchenAt: undefined })
    case 'ack_customer_cancel': return value === 'kitchen' ? { ...order, cancelAckKitchenAt: new Date().toISOString() } : { ...order, cancelAckBarAt: new Date().toISOString() }
    case 'undo_hand_off': return withDerivedStatus({ ...order, status: 'ready', handedOff: false, handedOffAt: undefined, outForDeliveryAt: undefined, driverId: undefined })
    case 'start_delivery': return { ...order, outForDeliveryAt: new Date().toISOString(), deliveryNote: undefined }
    case 'return_delivery': return { ...order, outForDeliveryAt: undefined, driverId: undefined, deliveryNote: value?.trim() || undefined }
    case 'report_no_pickup': return { ...order, outForDeliveryAt: undefined, driverId: undefined, deliveryFailedAt: new Date().toISOString(), deliveryNote: value?.trim() || 'Klient nie odebrał' }
    case 'resolve_no_pickup': return { ...order, deliveryFailedAt: undefined }
  }
}

export const receiptedQuantity = (item: OrderItem) => item.receipted ?? 0
export const refundableQuantity = (item: OrderItem) => item.unitPrice === 0 ? 0 : Math.max(0, (item.receipted ?? 0) - (item.refunded ?? 0))
export const hasRefundableItems = (order: KitchenOrder) => order.items.some((item) => refundableQuantity(item) > 0)
export const hasUnbilledItems = (order: KitchenOrder) => order.items.some((item) => !item.cancelled && receiptedQuantity(item) < item.quantity)

/** Station-board name: a set part shows only its own name ("Pepsi (zestaw)", or just "Pepsi" inside a set group). */
export function formatItem(item: OrderItem, inSetGroup = false) {
  const name = item.label ? (inSetGroup ? item.label : `${item.label} (zestaw)`) : item.name
  return `${item.quantity}× ${name}`
}

export type OrderSource = 'yummy' | 'app' | 'own' | 'glovo' | 'pyszne' | 'kiosk'

export const orderSources: Record<OrderSource, { label: string; tag: string; logo?: string }> = {
  yummy: { label: 'WWW', tag: '' },
  app: { label: 'Aplikacja', tag: '' },
  own: { label: 'Własne', tag: '[Własne]' },
  glovo: { label: 'Glovo', tag: '[Glovo]', logo: '/images/glovo.webp' },
  pyszne: { label: 'Pyszne.pl', tag: '[Pyszne.pl]', logo: '/images/pyszne.webp' },
  kiosk: { label: 'Kiosk', tag: '[Kiosk]' },
}

/** Kiosk orders are regular dine-in orders; only the badge reads „Kiosk” instead of „Na miejscu”. */
export const orderTypeLabel = (order: { type: OrderType; source?: OrderSource }, short: string) => order.source === 'kiosk' ? 'Kiosk' : short

export function resolveOrderSource(source: string | null | undefined, note: string | null | undefined): { source: OrderSource; note?: string } {
  if (source && source in orderSources) return { source: source as OrderSource, note: note ?? undefined }
  for (const [key, meta] of Object.entries(orderSources) as [OrderSource, (typeof orderSources)[OrderSource]][]) {
    if (meta.tag && note?.startsWith(meta.tag)) return { source: key, note: note.slice(meta.tag.length).trim() || undefined }
  }
  return { source: 'yummy', note: note ?? undefined }
}

const NOTE_SOURCE_TAG = /^\[[^\]]+\]\s*/
const PERK_PART = /^(Kod|Kupon|Rabat|Promocja)\b/i
// Older orders saved the code benefit as a separate part, e.g. „Milkshake -50%” or „Bubble Tea za 8,00 zł”.
const PERK_BENEFIT_PART = /^-\s?\d|gratis|na zamówienie|\sza \d[\d,.\s]*zł$|\s-\d+(?:[.,]\d+)?%$/i
const EXTERNAL_NUMBER_PART = /^Nr\s[^:]+:\s*(.+)$/
const CUSTOMER_NOTE_PREFIX = /^Uwagi:\s*/i
const POINTS_NOTE_PART = /^Płatność\s+(Stars|punktami)\b/i
const CATERING_REF_PART = /^Katering\s+(?:YUM-[A-Z0-9]+|K-?\d{4})$/i
const CATERING_OCCASION_PART = /^(Sylwester|Urodziny|Firma\s*\/\s*integracja|Inna okazja|sylwester|urodziny|firma|inne)$/i

/**
 * Orders keep customer remarks, applied promotions/codes and the platform number in one note joined with ' · '.
 * This separates them so remarks read as remarks and promotions get their own, calmer line.
 */
export function splitOrderNote(note: string | undefined | null) {
  const remarks: string[] = []
  const perks: string[] = []
  let externalNumber: string | null = null
  let external: string | null = null
  let afterPerk = false
  let afterCateringRef = false
  for (const raw of (note ?? '').split(' · ')) {
    const part = raw.replace(NOTE_SOURCE_TAG, '').trim()
    if (!part) continue
    if (CATERING_REF_PART.test(part)) { afterCateringRef = true; afterPerk = false; continue }
    if (afterCateringRef && CATERING_OCCASION_PART.test(part)) { afterCateringRef = false; continue }
    afterCateringRef = false
    if (PERK_PART.test(part)) { perks.push(part); afterPerk = true; continue }
    if (afterPerk && PERK_BENEFIT_PART.test(part)) { perks[perks.length - 1] += `: ${part}`; continue }
    afterPerk = false
    const match = part.match(EXTERNAL_NUMBER_PART)
    if (match) { externalNumber = match[1].trim(); external = part; continue }
    if (POINTS_NOTE_PART.test(part)) continue
    const remark = part.replace(CUSTOMER_NOTE_PREFIX, '').trim()
    if (remark) remarks.push(remark)
  }
  return { remarks: remarks.join(' · '), perks, externalNumber, external }
}

export type OrderType = KitchenOrder['type']

/** Visual language for order types, shared by the bar and the kitchen. */
export const orderTypeMeta: Record<OrderType, { short: string; tone: 'onsite' | 'pickup' | 'delivery' }> = {
  'Na miejscu': { short: 'Na miejscu', tone: 'onsite' },
  'Odbiór osobisty': { short: 'Na wynos', tone: 'pickup' },
  Dostawa: { short: 'Dostawa', tone: 'delivery' },
}

/** Older dine-in orders were saved as „Klient stacjonarny”; the type badge already says it, so show plain „Klient”. */
export const displayCustomerName = (name: string) => name === 'Klient stacjonarny' ? 'Klient' : name

/**
 * Queue position (ms) of an order: a scheduled order sits at its pickup/delivery time, any other order at its arrival time.
 * It is a fixed timestamp, so the queue never reshuffles as the clock ticks.
 */
export function kitchenStartBy(order: KitchenOrder) {
  const scheduled = order.scheduledFor ? Date.parse(order.scheduledFor) : NaN
  if (Number.isFinite(scheduled)) return scheduled
  const received = order.receivedAt ? Date.parse(order.receivedAt) : NaN
  return Number.isFinite(received) ? received : Number.MAX_SAFE_INTEGER
}

const orderNumber = (order: KitchenOrder) => Number(order.id.replace(/\D/g, '')) || 0

/** Kitchen queue order: most urgent first; equal start times fall back to the lower order number so ties never flip. */
export const compareKitchenOrders = (a: KitchenOrder, b: KitchenOrder) =>
  kitchenStartBy(a) - kitchenStartBy(b) || orderNumber(a) - orderNumber(b) || a.id.localeCompare(b.id)

/** True when an order is scheduled for a future Warsaw calendar day (tomorrow or later). */
export function isFutureDayOrder(order: Pick<KitchenOrder, 'scheduledFor'>, now = new Date()): boolean {
  if (!order.scheduledFor) return false
  const scheduled = Date.parse(order.scheduledFor)
  if (!Number.isFinite(scheduled)) return false
  return scheduled >= midnightAfter(now).getTime()
}

/** Label for the dynamic future-day tab based on which days orders are scheduled for. */
export function futureDayBucketLabel(orders: Pick<KitchenOrder, 'scheduledFor'>[], now = new Date()): string {
  const tomorrowStart = midnightAfter(now).getTime()
  const dayAfterStart = midnightAfter(new Date(tomorrowStart)).getTime()
  let hasTomorrow = false
  let hasLater = false
  for (const order of orders) {
    const ms = order.scheduledFor ? Date.parse(order.scheduledFor) : NaN
    if (!Number.isFinite(ms) || ms < tomorrowStart) continue
    if (ms < dayAfterStart) hasTomorrow = true
    else hasLater = true
  }
  if (hasTomorrow && hasLater) return 'Jutro / później'
  if (hasTomorrow) return 'Jutro'
  return 'Na później'
}

/** Formats a Warsaw calendar day heading for grouped future orders (e.g. "Jutro · 31 gru"). */
export function formatFutureDayHeading(isoDate: string, now = new Date()): string {
  const date = new Date(isoDate)
  const tomorrowStart = midnightAfter(now).getTime()
  const dayAfterStart = midnightAfter(new Date(tomorrowStart)).getTime()
  const shortDate = date.toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'short' })
  if (date.getTime() >= tomorrowStart && date.getTime() < dayAfterStart) return `Jutro · ${shortDate}`
  const weekday = date.toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw', weekday: 'short' })
  return `${weekday} · ${shortDate}`
}

/** Warsaw YYYY-MM-DD key for grouping orders by calendar day. */
export const warsawDayKey = (isoDate: string) =>
  new Date(isoDate).toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })

export type DiscountEntry = { kind: 'promotion' | 'code' | 'coupon' | 'tier' | 'points' | 'employee'; label: string; amount: number; promotionId?: string }

export function parseDiscountBreakdown(value: unknown): DiscountEntry[] | undefined {
  if (!Array.isArray(value)) return undefined
  const kinds = ['promotion', 'code', 'coupon', 'tier', 'points', 'employee']
  const entries = value.flatMap((entry) => {
    const e = entry as Partial<DiscountEntry> | null
    if (!e || typeof e.label !== 'string' || !kinds.includes(String(e.kind)) || !(Number(e.amount) > 0)) return []
    return [{ kind: e.kind as DiscountEntry['kind'], label: e.label.slice(0, 80), amount: Number(e.amount) }]
  })
  return entries.length ? entries : undefined
}

export type KitchenOrder = {
  id: string
  databaseId?: string
  status: OrderStatus
  customer: string
  phone: string
  type: 'Dostawa' | 'Odbiór osobisty' | 'Na miejscu'
  created: string
  receivedAt?: string
  readyAt?: string
  handedOffAt?: string
  /** Set when a driver pressed „Jadę”; the customer then sees „W trasie”. */
  outForDeliveryAt?: string
  driverId?: string
  /** Why the driver brought the order back (e.g. „klient nie odbiera”). */
  deliveryNote?: string
  /** Driver reported the customer did not pick up; the bar decides: cancel or send again. */
  deliveryFailedAt?: string
  cancelledAt?: string
  cancelledFrom?: OrderStatus
  cancelReason?: string
  cancelledBy?: 'staff' | 'customer'
  cancelAckBarAt?: string
  cancelAckKitchenAt?: string
  /** Per-discount amounts saved at checkout; older orders only have the total discount. */
  discountBreakdown?: DiscountEntry[]
  eta: string
  /** ISO time the customer wants the order for; undefined means as soon as possible. */
  scheduledFor?: string
  address?: string
  postcode?: string
  /** Straight-line km from Yummy, measured once when the address was saved. */
  distanceKm?: number
  items: OrderItem[]
  note?: string
  prepMinutes?: number
  readyMinutes?: number
  paused?: boolean
  handedOff?: boolean
  /** Linked to a Yummy Club account – that customer follows the order live in the club. */
  clubCustomer?: boolean
  /** Placed on the website without an account – that browser follows the same tracking card on the home page. */
  webGuest?: boolean
  customerId?: string
  /** Yummy Club tier name captured when the order was placed. */
  customerTier?: string
  source?: OrderSource
  discount?: number
  deliveryFee?: number
  total?: number
  paymentMethod?: string
  /** What the customer chose at online checkout – not a settled payment. */
  preferredPayment?: 'cash' | 'card'
  paidAt?: string
  /** Payment method printed on the receipt; may differ from paymentMethod when the customer changed their mind. */
  receiptPaymentMethod?: string
  /** Cash handed over by the customer, in grosze. */
  cashReceived?: number
  /** Split bill parts (grosze); paymentMethod then holds the largest part. */
  paymentSplit?: PaymentPart[]
  /** Buyer NIP given at payment or online checkout; pre-fills receipt or KSeF invoice. */
  buyerNip?: string
  /** Buyer company name given at online checkout or KSeF invoice creation. */
  buyerName?: string
  /** Customer requested a KSeF invoice at online checkout. */
  buyerInvoiceRequested?: boolean
  /** Issued KSeF invoice number linked to this order (e.g. FV/2026/12/0001). */
  ksefInvoiceNumber?: string
  /** Receipt issued (items reserved) but the printer never confirmed it; must be retried or voided. */
  pendingReceiptId?: string
  /** When a device last started printing the pending receipt (ISO). */
  pendingReceiptAt?: string
  /** Linked catering reservation ID when sent from Warsztat -> Katering. */
  cateringReservationId?: number
  /** Short 5-char catering reference (e.g. K0001) displayed instead of #number on bar, kitchen and receipts. */
  cateringReference?: string
}

export const orderDisplayId = (order: Pick<KitchenOrder, 'id' | 'cateringReference'>) => order.cateringReference || order.id

export const isCateringOrder = (order: Pick<KitchenOrder, 'cateringReservationId' | 'note'>) =>
  Boolean(order.cateringReservationId || /^Katering YUM-/i.test(order.note ?? ''))

export const hasPendingReceipt = (order: KitchenOrder) => !!order.pendingReceiptId

/** How long other screens show „Drukowanie…” after a device starts printing, before offering „Ponów”. */
export const RECEIPT_PRINTING_WINDOW_MS = 60_000

/** Delivery-platform orders are settled in the platform app, so the bar never collects money for them. */
export const isPaidOnline = (order: KitchenOrder) => order.source === 'glovo' || order.source === 'pyszne'
export const isOrderPaid = (order: KitchenOrder) => !!order.paidAt || isPaidOnline(order)

export const initialOrders: KitchenOrder[] = [
  {
    id: '#1048', status: 'new', customer: 'Kamil Nowak', phone: '+48 500 123 456', type: 'Dostawa', created: '15:24', eta: '30–40 min',
    address: 'ul. Przykładowa 12/3', postcode: '44-200 Rybnik',
    items: [{ quantity: 1, name: 'Classic Burger', options: 'Medium, bez cebuli' }, { quantity: 1, name: 'Frytki klasyczne' }, { quantity: 1, name: 'Coca-Cola 0,5 l' }],
    note: 'Proszę bez cebuli w burgerze.',
  },
  {
    id: '#1049', status: 'new', customer: 'Anna Kowalska', phone: '+48 501 222 333', type: 'Odbiór osobisty', created: '15:25', eta: 'Odbiór za 20 min',
    items: [{ quantity: 2, name: 'Cheese Burger' }, { quantity: 1, name: 'Onion Rings' }, { quantity: 1, name: 'Lemoniada' }],
  },
  {
    id: '#1051', status: 'new', customer: 'Piotr Malinowski', phone: '+48 501 444 555', type: 'Dostawa', created: '15:26', eta: '35–45 min',
    address: 'ul. Słoneczna 8', postcode: '44-200 Rybnik',
    items: [{ quantity: 1, name: 'BBQ Burger', options: 'Bez cebuli' }, { quantity: 1, name: 'Frytki belgijskie' }],
  },
  {
    id: '#1052', status: 'new', customer: 'Klient', phone: '', type: 'Na miejscu', created: '15:27', eta: 'Na miejscu',
    items: [{ quantity: 1, name: 'Cheese Burger' }, { quantity: 1, name: 'Frytki klasyczne' }],
  },
  {
    id: '#1046', status: 'preparing', customer: 'Piotr Zieliński', phone: '+48 501 555 666', type: 'Dostawa', created: '15:18', eta: '25–35 min', prepMinutes: 6,
    address: 'ul. Kwiatowa 4', postcode: '44-200 Rybnik',
    items: [{ quantity: 1, name: 'BBQ Burger', options: 'Bez cebuli' }, { quantity: 1, name: 'Frytki klasyczne' }],
  },
  {
    id: '#1045', status: 'preparing', customer: 'Marta Wiśniewska', phone: '+48 501 777 888', type: 'Odbiór osobisty', created: '15:17', eta: 'Odbiór za 15 min', prepMinutes: 7,
    items: [{ quantity: 1, name: 'Classic Burger', options: 'Extra bekon' }, { quantity: 1, name: 'Frytki belgijskie' }],
  },
  {
    id: '#1044', status: 'preparing', customer: 'Jakub Wójcik', phone: '+48 501 333 444', type: 'Dostawa', created: '15:16', eta: '20–30 min', prepMinutes: 8,
    address: 'ul. Rybnicka 21', postcode: '44-200 Rybnik',
    items: [{ quantity: 1, name: 'Spicy Burger' }, { quantity: 1, name: 'Onion Rings' }],
  },
  {
    id: '#1047', status: 'preparing', customer: 'Oliwia Kamińska', phone: '+48 501 111 222', type: 'Odbiór osobisty', created: '15:19', eta: 'Odbiór za 10 min', prepMinutes: 4,
    items: [{ quantity: 1, name: 'Chicken Burger' }, { quantity: 1, name: 'Frytki klasyczne' }],
  },
  {
    id: '#1043', status: 'ready', customer: 'Magda Lewandowska', phone: '+48 501 666 777', type: 'Odbiór osobisty', created: '15:12', eta: 'Gotowe', readyMinutes: 2,
    items: [{ quantity: 1, name: 'Classic Burger' }, { quantity: 1, name: 'Frytki klasyczne' }],
  },
  {
    id: '#1042', status: 'ready', customer: 'Tomasz Krawczyk', phone: '+48 501 888 999', type: 'Dostawa', created: '15:10', eta: 'Gotowe', readyMinutes: 4,
    address: 'ul. Powstańców 16', postcode: '44-200 Rybnik',
    items: [{ quantity: 1, name: 'Cheese Burger' }, { quantity: 1, name: 'Frytki belgijskie' }],
  },
]

export const statusLabels: Record<OrderStatus, string> = {
  new: 'Nowe',
  preparing: 'W przygotowaniu',
  ready: 'Gotowe',
  handed_off: 'Wydane',
  cancelled: 'Anulowane',
}

export const statusStyles: Record<OrderStatus, { accent: string; pale: string; dot: string }> = {
  new: { accent: 'text-primary', pale: 'bg-primary/10', dot: 'bg-primary' },
  preparing: { accent: 'text-amber-700', pale: 'bg-amber-500/10', dot: 'bg-amber-500' },
  ready: { accent: 'text-emerald-700', pale: 'bg-emerald-500/10', dot: 'bg-emerald-500' },
  handed_off: { accent: 'text-muted-foreground', pale: 'bg-muted', dot: 'bg-muted-foreground' },
  cancelled: { accent: 'text-muted-foreground', pale: 'bg-muted', dot: 'bg-muted-foreground' },
}
