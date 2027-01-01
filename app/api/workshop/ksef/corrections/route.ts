import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'
import { authenticateWithKsefToken, sendInvoiceViaKsefOnline } from '@/lib/ksef-client'
import {
  getDecryptedToken,
  loadKsefSettingsRow,
  toInvoiceSummary,
  type KsefInvoiceRow,
} from '@/lib/ksef-server'
import { roundMoney, vatLetterToKsefRate, type KsefLineInput, type KsefPaymentMethod } from '@/lib/ksef-types'
import { buildFa3CorrectionXml } from '@/lib/ksef-xml'

const noStore = { 'Cache-Control': 'private, no-store' }
const PAYMENT_METHODS: KsefPaymentMethod[] = ['cash', 'card', 'transfer']

type OrderItemRow = {
  id?: string
  name: string
  quantity: number
  refunded?: number
  cancelled?: boolean
  unitPrice?: number
  vat?: string
}

type Body = {
  orderId?: string
  lines?: { itemId?: string; quantity?: number }[]
  reason?: string
  paymentMethod?: string
}

/**
 * Automatically issues and sends a FA(3) correcting invoice (KOR, in minus) to KSeF
 * when staff refund items from an order that was invoiced directly via KSeF.
 */
export async function POST(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response

  const body = (await request.json().catch(() => null)) as Body | null
  const orderId = typeof body?.orderId === 'string' ? body.orderId.trim() : ''
  const rawLines = Array.isArray(body?.lines) ? body.lines : []
  const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 256) : 'Zwrot towaru'
  const paymentMethod: KsefPaymentMethod = PAYMENT_METHODS.includes(body?.paymentMethod as KsefPaymentMethod)
    ? (body!.paymentMethod as KsefPaymentMethod)
    : 'cash'

  if (!orderId) return NextResponse.json({ error: 'Brak identyfikatora zamówienia.' }, { status: 400, headers: noStore })
  if (rawLines.length === 0) return NextResponse.json({ error: 'Wybierz co najmniej jedną pozycję do zwrotu.' }, { status: 400, headers: noStore })

  const admin = createAdminClient()
  const [{ data: order }, settings] = await Promise.all([
    admin
      .from('orders')
      .select('id, number, status, items, discount, delivery_fee, ksef_invoice_number')
      .eq('id', orderId)
      .maybeSingle<{
        id: string
        number: number
        status: string
        items: OrderItemRow[] | null
        discount: number | string | null
        delivery_fee: number | string | null
        ksef_invoice_number: string | null
      }>(),
    loadKsefSettingsRow().catch(() => null),
  ])

  if (!order) return NextResponse.json({ error: 'Nie znaleziono zamówienia.' }, { status: 404, headers: noStore })
  if (!order.ksef_invoice_number) {
    return NextResponse.json({ error: 'To zamówienie nie ma wystawionej faktury KSeF.' }, { status: 400, headers: noStore })
  }
  if (!settings) {
    return NextResponse.json({ error: 'Brak ustawień KSeF.' }, { status: 400, headers: noStore })
  }

  const { data: originalInvoice } = await admin
    .from('ksef_invoices')
    .select('*')
    .eq('order_id', orderId)
    .eq('invoice_kind', 'VAT')
    .in('status', ['accepted', 'sent'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle<KsefInvoiceRow>()

  if (!originalInvoice) {
    return NextResponse.json(
      { error: 'Nie znaleziono przyjętej faktury pierwotnej w KSeF dla tego zamówienia.' },
      { status: 409, headers: noStore },
    )
  }

  const items = Array.isArray(order.items) ? order.items : []
  const activeBillable = items.filter(
    (item) => !item.cancelled && typeof item.unitPrice === 'number' && Number.isFinite(item.unitPrice) && item.unitPrice > 0 && item.quantity > 0,
  )
  const rawTotal = activeBillable.reduce((sum, item) => sum + Number(item.unitPrice) * item.quantity, 0)
  const discount = Math.max(0, Number(order.discount ?? 0))
  const discountFactor = rawTotal > 0 && discount > 0 ? Math.max(0, (rawTotal - Math.min(discount, rawTotal)) / rawTotal) : 1

  const refundById = new Map<string, number>()
  for (const line of rawLines) {
    const itemId = typeof line?.itemId === 'string' ? line.itemId : ''
    const qty = Number(line?.quantity)
    if (!itemId || !Number.isInteger(qty) || qty < 1) continue
    refundById.set(itemId, (refundById.get(itemId) ?? 0) + qty)
  }

  const returnedLines: KsefLineInput[] = []
  const nextItems: OrderItemRow[] = items.map((item) => {
    if (!item.id || !refundById.has(item.id)) return item
    const reqQty = refundById.get(item.id)!
    const available = Math.max(0, item.quantity - (item.refunded ?? 0))
    if (item.cancelled || available <= 0 || reqQty > available || !(Number(item.unitPrice ?? 0) > 0)) {
      return item
    }
    returnedLines.push({
      name: item.name,
      unit: 'szt.',
      quantity: reqQty,
      unitPriceGross: roundMoney(Number(item.unitPrice) * discountFactor),
      vatRate: vatLetterToKsefRate(item.vat),
    })
    return { ...item, refunded: (item.refunded ?? 0) + reqQty }
  })

  if (returnedLines.length === 0 || returnedLines.length !== refundById.size) {
    return NextResponse.json({ error: 'Sprawdź ilości zwracanych pozycji (nie można zwrócić więcej niż pozostało).' }, { status: 400, headers: noStore })
  }

  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })
  const { data: invoiceNumberData, error: numberError } = await admin.rpc('next_ksef_invoice_number', {
    p_prefix: 'KOR',
    p_issue_date: today,
  })
  if (numberError || !invoiceNumberData) {
    return NextResponse.json({ error: 'Nie udało się nadać numeru faktury korygującej.' }, { status: 503, headers: noStore })
  }
  const invoiceNumber = String(invoiceNumberData)

  const { xml, totals } = buildFa3CorrectionXml({
    invoiceNumber,
    issueDate: today,
    original: {
      invoiceNumber: originalInvoice.invoice_number,
      issueDate: originalInvoice.issue_date,
      saleDate: originalInvoice.sale_date,
      ksefNumber: originalInvoice.ksef_number,
    },
    reason: reason || 'Zwrot towaru',
    invoiceCity: settings.invoice_city,
    seller: {
      nip: settings.seller_nip,
      name: settings.seller_name,
      addressLine1: settings.seller_address_line1,
      addressLine2: settings.seller_address_line2,
      country: settings.seller_country,
      email: settings.seller_email,
      phone: settings.seller_phone,
      bankAccount: settings.seller_bank_account,
    },
    buyer: {
      nip: originalInvoice.buyer_nip,
      name: originalInvoice.buyer_name,
      addressLine1: originalInvoice.buyer_address_line1,
      addressLine2: originalInvoice.buyer_address_line2,
      email: originalInvoice.buyer_email,
    },
    paymentMethod,
    returnedLines,
  })

  const { data: inserted, error: insertError } = await admin
    .from('ksef_invoices')
    .insert({
      order_id: order.id,
      order_number: order.number,
      invoice_number: invoiceNumber,
      invoice_kind: 'KOR',
      original_invoice_id: originalInvoice.id,
      original_ksef_number: originalInvoice.ksef_number,
      original_invoice_number: originalInvoice.invoice_number,
      original_issue_date: originalInvoice.issue_date,
      correction_reason: reason || 'Zwrot towaru',
      issue_date: today,
      sale_date: originalInvoice.sale_date,
      environment: originalInvoice.environment,
      seller_nip: settings.seller_nip,
      seller_name: settings.seller_name,
      seller_address_line1: settings.seller_address_line1,
      seller_address_line2: settings.seller_address_line2,
      buyer_nip: originalInvoice.buyer_nip,
      buyer_name: originalInvoice.buyer_name,
      buyer_address_line1: originalInvoice.buyer_address_line1,
      buyer_address_line2: originalInvoice.buyer_address_line2,
      buyer_email: originalInvoice.buyer_email,
      net_total: totals.netTotal,
      vat_total: totals.vatTotal,
      gross_total: totals.grossTotal,
      payment_method: paymentMethod,
      paid: true,
      items: totals.lines,
      xml_content: xml,
      status: 'sending',
      created_by: auth.user.id,
    })
    .select('*')
    .single()

  if (insertError || !inserted) {
    return NextResponse.json({ error: 'Nie udało się zapisać faktury korygującej.' }, { status: 503, headers: noStore })
  }

  let row = inserted as KsefInvoiceRow
  try {
    const token = getDecryptedToken(settings)
    const { accessToken } = await authenticateWithKsefToken({
      env: originalInvoice.environment,
      nip: settings.seller_nip,
      token,
    })
    const sent = await sendInvoiceViaKsefOnline({
      env: originalInvoice.environment,
      accessToken,
      sellerNip: settings.seller_nip,
      issueDate: today,
      xml,
    })
    const nextStatus = sent.accepted ? 'accepted' : sent.rejected ? 'rejected' : 'sent'
    const nowIso = new Date().toISOString()
    const { data: updated } = await admin
      .from('ksef_invoices')
      .update({
        status: nextStatus,
        ksef_session_ref: sent.sessionRef,
        ksef_invoice_ref: sent.invoiceRef,
        ksef_number: sent.ksefNumber,
        qr_url: sent.qrUrl,
        error_message: sent.rejected ? sent.statusDescription ?? 'KSeF odrzucił korektę.' : null,
        sent_at: nowIso,
        accepted_at: sent.accepted ? nowIso : null,
      })
      .eq('id', row.id)
      .select('*')
      .single()
    if (updated) row = updated as KsefInvoiceRow

    if (nextStatus === 'rejected') {
      return NextResponse.json(
        { invoice: toInvoiceSummary(row), error: row.error_message ?? 'KSeF odrzucił korektę.' },
        { status: 400, headers: noStore },
      )
    }

    await admin.from('orders').update({ items: nextItems }).eq('id', order.id)
    return NextResponse.json({ invoice: toInvoiceSummary(row) }, { status: 201, headers: noStore })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Nie udało się wysłać korekty do KSeF.'
    const { data: updated } = await admin
      .from('ksef_invoices')
      .update({ status: 'rejected', error_message: message })
      .eq('id', row.id)
      .select('*')
      .single()
    if (updated) row = updated as KsefInvoiceRow
    return NextResponse.json({ invoice: toInvoiceSummary(row), error: message }, { status: 400, headers: noStore })
  }
}
