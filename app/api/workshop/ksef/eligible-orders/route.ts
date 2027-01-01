import { NextResponse } from 'next/server'
import { formatOrderNumber } from '@/lib/order-number'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'
import { buildKsefLinesFromOrder } from '@/lib/ksef-xml'
import type { KsefLineInput, KsefPaymentMethod } from '@/lib/ksef-types'

const noStore = { 'Cache-Control': 'private, no-store' }

export type EligibleKsefOrderOption = {
  key: string
  kind: 'order' | 'catering'
  label: string
  orderId: string | null
  orderNumber: number | null
  buyerNip: string
  buyerName: string
  buyerEmail: string
  paymentMethod: KsefPaymentMethod
  paid: boolean
  markPaid: boolean
  lines: KsefLineInput[]
}

/**
 * Returns recent orders without a fiscal receipt and without a KSeF invoice (unpaid or paid-without-receipt),
 * plus active unlinked catering reservations, so manual invoices in Settings -> KSeF can link & prefill from them.
 */
export async function GET() {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response

  const admin = createAdminClient()
  const [{ data: orders }, { data: catering }] = await Promise.all([
    admin
      .from('orders')
      .select('id, number, status, type, customer, total, discount, delivery_fee, items, payment_method, paid_at, buyer_nip, buyer_name, ksef_invoice_number, catering_reservation_id, note, created_at')
      .neq('status', 'cancelled')
      .is('ksef_invoice_number', null)
      .order('created_at', { ascending: false })
      .limit(80),
    admin
      .from('catering_reservations')
      .select('id, reference, package_name, quantity, unit_price, delivery_fee, total_price, customer_name, email, status, order_id, event_date')
      .in('status', ['new', 'confirmed', 'completed'])
      .is('order_id', null)
      .order('event_date', { ascending: true })
      .limit(40),
  ])

  const options: EligibleKsefOrderOption[] = []

  for (const row of orders ?? []) {
    const items = Array.isArray(row.items) ? row.items : []
    const hasReceipt = items.some((item: { receipted?: number }) => (item.receipted ?? 0) > 0)
    if (hasReceipt) continue
    const isCatering = Boolean(row.catering_reservation_id || /^Katering YUM-/i.test(String(row.note ?? '')))
    const paid = Boolean(row.paid_at)
    const method: KsefPaymentMethod =
      row.payment_method === 'cash' ? 'cash' : row.payment_method === 'transfer' ? 'transfer' : 'card'
    const lines = buildKsefLinesFromOrder({
      items,
      discount: Number(row.discount ?? 0),
      deliveryFee: Number(row.delivery_fee ?? 0),
      paymentMethod: row.payment_method,
    })
    if (lines.length === 0) continue
    options.push({
      key: `order:${row.id}`,
      kind: isCatering ? 'catering' : 'order',
      label: `${formatOrderNumber(row.number)} · ${isCatering ? 'Katering' : row.type} · ${Number(row.total ?? 0).toFixed(2).replace('.', ',')} zł (${paid ? 'opłacone bez paragonu' : 'nieopłacone'})`,
      orderId: row.id,
      orderNumber: Number(row.number),
      buyerNip: String(row.buyer_nip ?? ''),
      buyerName: String(row.buyer_name ?? ''),
      buyerEmail: '',
      paymentMethod: method,
      paid,
      markPaid: !paid,
      lines,
    })
  }

  for (const row of catering ?? []) {
    const lines: KsefLineInput[] = [
      {
        name: `${row.package_name} (${row.reference})`,
        unit: 'szt.',
        quantity: Number(row.quantity) || 1,
        unitPriceGross: Number(row.unit_price) || 0,
        vatRate: '8',
      },
    ]
    const fee = Number(row.delivery_fee ?? 0)
    if (fee > 0) {
      lines.push({ name: 'Dostawa cateringu', unit: 'usł.', quantity: 1, unitPriceGross: fee, vatRate: '8' })
    }
    options.push({
      key: `catering:${row.id}`,
      kind: 'catering',
      label: `Katering ${row.reference} · ${row.event_date} · ${Number(row.total_price ?? 0).toFixed(2).replace('.', ',')} zł (niewysłany)`,
      orderId: null,
      orderNumber: null,
      buyerNip: '',
      buyerName: String(row.customer_name ?? ''),
      buyerEmail: String(row.email ?? ''),
      paymentMethod: 'transfer',
      paid: false,
      markPaid: false,
      lines,
    })
  }

  return NextResponse.json({ options }, { headers: noStore })
}
