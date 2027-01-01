import { parsePaymentSplit } from '@/lib/payment-split'
import { displayCustomerName, parseDiscountBreakdown, resolveOrderSource, type KitchenOrder, type OrderStatus } from './order-data'
import { normalizeOrderType } from '@/lib/order-type'

export const orderColumns = 'id, number, status, type, customer, phone, address, postcode, distance_km, items, note, eta, scheduled_for, paused, handed_off, created_at, ready_at, handed_off_at, cancelled_at, cancelled_from, cancel_reason, source, catering_reservation_id, catering_reference, discount, delivery_fee, total, payment_method, paid_at, receipt_payment_method, cash_received_grosze, payment_split, buyer_nip, buyer_name, buyer_invoice_requested, ksef_invoice_number, pending_receipt_id, pending_receipt_at, preferred_payment, customer_id, customer_tier, out_for_delivery_at, driver_id, delivery_note, delivery_failed_at, cancelled_by, cancel_ack_bar_at, cancel_ack_kitchen_at, discount_breakdown, is_test'

export type DatabaseOrder = {
  id: string
  number: number | string
  status: OrderStatus
  type: KitchenOrder['type']
  customer: string
  phone: string
  address: string | null
  postcode: string | null
  distance_km?: number | string | null
  items: KitchenOrder['items']
  note: string | null
  eta: string
  scheduled_for?: string | null
  paused: boolean
  handed_off: boolean
  created_at: string
  ready_at: string | null
  handed_off_at: string | null
  cancelled_at?: string | null
  cancelled_from?: OrderStatus | null
  cancel_reason?: string | null
  source?: string | null
  catering_reservation_id?: number | null
  catering_reference?: string | null
  discount: number | string | null
  delivery_fee: number | string | null
  total: number | string | null
  payment_method?: string | null
  paid_at?: string | null
  receipt_payment_method?: string | null
  cash_received_grosze?: number | null
  payment_split?: unknown
  buyer_nip?: string | null
  buyer_name?: string | null
  buyer_invoice_requested?: boolean | null
  ksef_invoice_number?: string | null
  pending_receipt_id?: string | null
  pending_receipt_at?: string | null
  preferred_payment?: string | null
  customer_id?: string | null
  customer_tier?: string | null
  out_for_delivery_at?: string | null
  driver_id?: string | null
  delivery_note?: string | null
  delivery_failed_at?: string | null
  cancelled_by?: string | null
  cancel_ack_bar_at?: string | null
  cancel_ack_kitchen_at?: string | null
  discount_breakdown?: unknown
  is_test?: boolean | null
}

export function toKitchenOrder(row: DatabaseOrder): KitchenOrder {
  const createdAt = new Date(row.created_at)
  const { source, note } = resolveOrderSource(row.source, row.note)
  return {
    source,
    id: row.is_test ? `#${String(row.number).padStart(4, '0')} TEST` : `#${String(row.number).padStart(4, '0')}`,
    databaseId: row.id,
    status: row.status,
    customer: displayCustomerName(row.customer),
    phone: row.phone,
    type: normalizeOrderType(row.type),
    created: createdAt.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' }),
    receivedAt: row.created_at,
    readyAt: row.ready_at ?? undefined,
    handedOffAt: row.handed_off_at ?? undefined,
    outForDeliveryAt: row.out_for_delivery_at ?? undefined,
    driverId: row.driver_id ?? undefined,
    deliveryNote: row.delivery_note ?? undefined,
    deliveryFailedAt: row.delivery_failed_at ?? undefined,
    cancelledAt: row.cancelled_at ?? undefined,
    cancelledFrom: row.cancelled_from ?? undefined,
    cancelReason: row.cancel_reason ?? undefined,
    cancelledBy: row.cancelled_by === 'customer' || row.cancelled_by === 'staff' ? row.cancelled_by : undefined,
    cancelAckBarAt: row.cancel_ack_bar_at ?? undefined,
    cancelAckKitchenAt: row.cancel_ack_kitchen_at ?? undefined,
    discountBreakdown: parseDiscountBreakdown(row.discount_breakdown),
    eta: row.eta,
    scheduledFor: row.scheduled_for ?? undefined,
    address: row.address ?? undefined,
    postcode: row.postcode ?? undefined,
    distanceKm: row.distance_km == null ? undefined : Number(row.distance_km),
    items: row.items ?? [],
    note,
    paused: row.paused,
    handedOff: row.handed_off,
    discount: Number(row.discount ?? 0),
    deliveryFee: Number(row.delivery_fee ?? 0),
    total: Number(row.total ?? 0),
    paymentMethod: row.payment_method ?? undefined,
    paidAt: row.paid_at ?? undefined,
    receiptPaymentMethod: row.receipt_payment_method ?? undefined,
    cashReceived: row.cash_received_grosze ?? undefined,
    paymentSplit: parsePaymentSplit(row.payment_split) ?? undefined,
    buyerNip: row.buyer_nip ?? undefined,
    buyerName: row.buyer_name ?? undefined,
    buyerInvoiceRequested: Boolean(row.buyer_invoice_requested),
    ksefInvoiceNumber: row.ksef_invoice_number ?? undefined,
    pendingReceiptId: row.pending_receipt_id ?? undefined,
    pendingReceiptAt: row.pending_receipt_at ?? undefined,
    clubCustomer: Boolean(row.customer_id),
    webGuest: !row.customer_id && (source === 'yummy' || source === 'app'),
    customerId: row.customer_id ?? undefined,
    customerTier: row.customer_id ? row.customer_tier ?? undefined : undefined,
    preferredPayment: row.preferred_payment === 'cash' || row.preferred_payment === 'card' ? row.preferred_payment : undefined,
    cateringReservationId: row.catering_reservation_id ?? undefined,
    cateringReference: row.catering_reference ?? undefined,
  }
}
