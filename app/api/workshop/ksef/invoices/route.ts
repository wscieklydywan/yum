import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, BAR_ROLES } from '@/lib/workshop-auth'
import { authenticateWithKsefToken, sendInvoiceViaKsefOnline } from '@/lib/ksef-client'
import {
  getDecryptedToken,
  isMissingKsefTableError,
  loadKsefSettingsRow,
  toInvoiceSummary,
  type KsefInvoiceRow,
} from '@/lib/ksef-server'
import {
  KSEF_VAT_RATES,
  isValidPolishNip,
  normalizeNip,
  type KsefLineInput,
  type KsefPaymentMethod,
  type KsefVatRate,
} from '@/lib/ksef-types'
import { buildFa3Xml } from '@/lib/ksef-xml'

const noStore = { 'Cache-Control': 'private, no-store' }
const clean = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value)
const PAYMENT_METHODS: KsefPaymentMethod[] = ['cash', 'card', 'transfer']

const LIST_COLUMNS = 'id, order_id, order_number, invoice_number, invoice_kind, original_invoice_id, original_ksef_number, original_invoice_number, original_issue_date, correction_reason, issue_date, sale_date, environment, seller_nip, seller_name, seller_address_line1, seller_address_line2, buyer_nip, buyer_name, buyer_address_line1, buyer_address_line2, buyer_email, currency, net_total, vat_total, gross_total, payment_method, paid, payment_due_date, items, status, ksef_session_ref, ksef_invoice_ref, ksef_number, qr_url, error_message, created_at, sent_at, accepted_at'

export async function GET(request: Request) {
  const auth = await authorizeRoles(BAR_ROLES)
  if ('response' in auth) return auth.response

  const summary = new URL(request.url).searchParams.get('summary')

  try {
    if (summary === 'alerts') {
      const staleBefore = new Date(Date.now() - 15 * 60_000).toISOString()
      const [{ count: rejectedCount, error: rejErr }, { count: staleCount, error: staleErr }] = await Promise.all([
        createAdminClient().from('ksef_invoices').select('id', { count: 'exact', head: true }).eq('status', 'rejected'),
        createAdminClient().from('ksef_invoices').select('id', { count: 'exact', head: true }).eq('status', 'sent').lte('sent_at', staleBefore),
      ])
      if (rejErr || staleErr) {
        if (isMissingKsefTableError(rejErr ?? staleErr)) {
          return NextResponse.json({ ready: false, alertCount: 0 }, { headers: noStore })
        }
        return NextResponse.json({ error: 'Nie udało się sprawdzić alertów KSeF.' }, { status: 503, headers: noStore })
      }
      return NextResponse.json({ ready: true, alertCount: (rejectedCount ?? 0) + (staleCount ?? 0) }, { headers: noStore })
    }

    const { data, error } = await createAdminClient()
      .from('ksef_invoices')
      .select(LIST_COLUMNS)
      .order('created_at', { ascending: false })
      .limit(100)

    if (error) {
      if (isMissingKsefTableError(error)) {
        return NextResponse.json({ ready: false, invoices: [] }, { headers: noStore })
      }
      return NextResponse.json({ error: 'Nie udało się wczytać faktur KSeF.' }, { status: 503, headers: noStore })
    }

    return NextResponse.json(
      { ready: true, invoices: ((data ?? []) as unknown as KsefInvoiceRow[]).map(toInvoiceSummary) },
      { headers: noStore },
    )
  } catch (error) {
    if (isMissingKsefTableError(error)) {
      return NextResponse.json({ ready: false, invoices: [] }, { headers: noStore })
    }
    return NextResponse.json({ error: 'Nie udało się wczytać faktur KSeF.' }, { status: 503, headers: noStore })
  }
}

export async function POST(request: Request) {
  const auth = await authorizeRoles(BAR_ROLES)
  if ('response' in auth) return auth.response

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return NextResponse.json({ error: 'Nieprawidłowe dane faktury.' }, { status: 400, headers: noStore })

  const settings = await loadKsefSettingsRow().catch(() => null)
  if (!settings) {
    return NextResponse.json({ error: 'Najpierw zapisz ustawienia KSeF.' }, { status: 400, headers: noStore })
  }
  if (!settings.seller_nip || !isValidPolishNip(settings.seller_nip) || !settings.seller_name || !settings.seller_address_line1) {
    return NextResponse.json({ error: 'Uzupełnij dane sprzedawcy (NIP, nazwa, adres) w Ustawieniach -> KSeF.' }, { status: 400, headers: noStore })
  }

  const buyerKind: 'pl' | 'eu' | 'other' =
    body.buyerKind === 'eu' || body.buyerKind === 'other' ? body.buyerKind : 'pl'
  const buyerCountryRaw = clean(body.buyerCountry, 2).toUpperCase()
  const buyerCountry = buyerKind === 'pl' ? 'PL' : buyerCountryRaw
  if (buyerKind !== 'pl' && !/^[A-Z]{2}$/.test(buyerCountry)) {
    return NextResponse.json({ error: 'Wpisz 2-literowy kod kraju nabywcy (np. DE, CZ, US).' }, { status: 400, headers: noStore })
  }
  const rawBuyerId = clean(body.buyerNip, 40)
  let buyerNip = ''
  if (buyerKind === 'pl') {
    buyerNip = normalizeNip(rawBuyerId)
    if (!isValidPolishNip(buyerNip)) {
      return NextResponse.json({ error: 'Wpisz poprawny 10-cyfrowy NIP nabywcy.' }, { status: 400, headers: noStore })
    }
  } else {
    const cleanedForeign = rawBuyerId.replace(/[\s-]/g, '').toUpperCase()
    const withoutPrefix = buyerKind === 'eu' && cleanedForeign.startsWith(buyerCountry)
      ? cleanedForeign.slice(buyerCountry.length)
      : cleanedForeign
    if (!/^[A-Z0-9]{4,30}$/.test(withoutPrefix)) {
      return NextResponse.json({ error: 'Wpisz poprawny numer podatkowy nabywcy (bez spacji i myślników).' }, { status: 400, headers: noStore })
    }
    buyerNip = buyerKind === 'eu' ? `${buyerCountry}${withoutPrefix}` : withoutPrefix
  }
  const buyerName = clean(body.buyerName, 200)
  if (buyerName.length < 2) {
    return NextResponse.json({ error: 'Wpisz nazwę firmy nabywcy.' }, { status: 400, headers: noStore })
  }

  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })
  const issueDate = isDate(clean(body.issueDate, 10)) ? clean(body.issueDate, 10) : today
  const saleDate = isDate(clean(body.saleDate, 10)) ? clean(body.saleDate, 10) : issueDate
  const paid = body.paid !== false
  const paymentDueRaw = clean(body.paymentDueDate, 10)
  const paymentDueDate = !paid && isDate(paymentDueRaw) ? paymentDueRaw : null
  const paymentMethod: KsefPaymentMethod = PAYMENT_METHODS.includes(body.paymentMethod as KsefPaymentMethod)
    ? (body.paymentMethod as KsefPaymentMethod)
    : 'card'

  const rawLines = Array.isArray(body.lines) ? body.lines : []
  const lines: KsefLineInput[] = []
  for (const item of rawLines) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const name = clean(rec.name, 256)
    const quantity = Number(String(rec.quantity ?? '').replace(',', '.'))
    const unitPriceGross = Number(String(rec.unitPriceGross ?? '').replace(',', '.'))
    const vatRate = KSEF_VAT_RATES.includes(rec.vatRate as KsefVatRate) ? (rec.vatRate as KsefVatRate) : '8'
    const unit = clean(rec.unit, 20) || 'szt.'
    if (!name || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPriceGross) || unitPriceGross <= 0) {
      return NextResponse.json({ error: 'Każda pozycja musi mieć nazwę, dodatnią ilość i cenę brutto.' }, { status: 400, headers: noStore })
    }
    lines.push({ name, unit, quantity, unitPriceGross, vatRate })
  }
  if (lines.length === 0) {
    return NextResponse.json({ error: 'Dodaj co najmniej jedną pozycję na fakturze.' }, { status: 400, headers: noStore })
  }
  if (lines.length > 100) {
    return NextResponse.json({ error: 'Faktura może mieć maksymalnie 100 pozycji.' }, { status: 400, headers: noStore })
  }

  const sendNow = body.sendNow !== false
  if (!sendNow) {
    return NextResponse.json(
      { error: 'Faktury na firmę (B2B) muszą być wysyłane bezpośrednio do KSeF. Nie zapisujemy ich jako osobnych szkiców.' },
      { status: 400, headers: noStore },
    )
  }
  const markPaid = body.markPaid === true
  const orderId = typeof body.orderId === 'string' && body.orderId.trim() ? body.orderId.trim() : null
  const orderNumber = Number.isInteger(body.orderNumber) ? Number(body.orderNumber) : null

  const admin = createAdminClient()
  if (orderId) {
    const { data: linkedOrder } = await admin
      .from('orders')
      .select('items, paid_at')
      .eq('id', orderId)
      .maybeSingle<{ items: { receipted?: number }[] | null; paid_at: string | null }>()
    if (!linkedOrder) {
      return NextResponse.json({ error: 'Nie znaleziono powiązanego zamówienia.' }, { status: 404, headers: noStore })
    }
    const hasReceipted = Array.isArray(linkedOrder.items) && linkedOrder.items.some((item) => (item.receipted ?? 0) > 0)
    if (hasReceipted) {
      return NextResponse.json(
        { error: 'Do tego zamówienia wydano już paragon. Faktury wystawiamy wyłącznie zamiast paragonu bezpośrednio przez KSeF.' },
        { status: 409, headers: noStore },
      )
    }
  }

  const { data: invoiceNumberData, error: numberError } = await admin.rpc('next_ksef_invoice_number', {
    p_prefix: settings.invoice_prefix || 'FV',
    p_issue_date: issueDate,
  })
  if (numberError || !invoiceNumberData) {
    return NextResponse.json({ error: 'Nie udało się nadać kolejnego numeru faktury.' }, { status: 503, headers: noStore })
  }
  const invoiceNumber = String(invoiceNumberData)

  const buyerAddressLine1 = clean(body.buyerAddressLine1, 200)
  const buyerAddressLine2 = clean(body.buyerAddressLine2, 200)
  const buyerEmail = clean(body.buyerEmail, 120)

  const { xml, totals } = buildFa3Xml({
    invoiceNumber,
    issueDate,
    saleDate,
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
      kind: buyerKind,
      country: buyerCountry,
      nip: buyerNip,
      name: buyerName,
      addressLine1: buyerAddressLine1,
      addressLine2: buyerAddressLine2,
      email: buyerEmail,
    },
    paymentMethod,
    paid,
    paymentDueDate,
    lines,
  })

  const { data: inserted, error: insertError } = await admin
    .from('ksef_invoices')
    .insert({
      order_id: orderId,
      order_number: orderNumber,
      invoice_number: invoiceNumber,
      issue_date: issueDate,
      sale_date: saleDate,
      environment: settings.environment,
      seller_nip: settings.seller_nip,
      seller_name: settings.seller_name,
      seller_address_line1: settings.seller_address_line1,
      seller_address_line2: settings.seller_address_line2,
      buyer_nip: buyerNip,
      buyer_name: buyerName,
      buyer_address_line1: buyerAddressLine1,
      buyer_address_line2: buyerAddressLine2,
      buyer_email: buyerEmail,
      net_total: totals.netTotal,
      vat_total: totals.vatTotal,
      gross_total: totals.grossTotal,
      payment_method: paymentMethod,
      paid,
      payment_due_date: paymentDueDate,
      items: totals.lines,
      xml_content: xml,
      status: sendNow ? 'sending' : 'draft',
      created_by: auth.user.id,
    })
    .select('*')
    .single()

  if (insertError || !inserted) {
    return NextResponse.json({ error: 'Nie udało się zapisać faktury.' }, { status: 503, headers: noStore })
  }

  let row = inserted as KsefInvoiceRow

  if (sendNow) {
    try {
      const token = getDecryptedToken(settings)
      const { accessToken } = await authenticateWithKsefToken({
        env: settings.environment,
        nip: settings.seller_nip,
        token,
      })
      const sent = await sendInvoiceViaKsefOnline({
        env: settings.environment,
        accessToken,
        sellerNip: settings.seller_nip,
        issueDate,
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
          error_message: sent.rejected ? sent.statusDescription ?? 'KSeF odrzucił fakturę.' : null,
          sent_at: nowIso,
          accepted_at: sent.accepted ? nowIso : null,
        })
        .eq('id', row.id)
        .select('*')
        .single()
      if (updated) row = updated as KsefInvoiceRow
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Nie udało się wysłać faktury do KSeF.'
      const { data: updated } = await admin
        .from('ksef_invoices')
        .update({ status: 'rejected', error_message: message })
        .eq('id', row.id)
        .select('*')
        .single()
      if (updated) row = updated as KsefInvoiceRow
      return NextResponse.json(
        { invoice: toInvoiceSummary(row), error: message },
        { status: 400, headers: noStore },
      )
    }
  }

  if (orderId && (row.status === 'accepted' || row.status === 'sent' || (!sendNow && row.status === 'draft'))) {
    const orderPatch: Record<string, unknown> = {
      buyer_invoice_requested: true,
      buyer_nip: buyerNip,
      buyer_name: buyerName,
      ksef_invoice_number: invoiceNumber,
    }
    if (markPaid && sendNow) {
      const { data: existingOrder } = await admin.from('orders').select('paid_at').eq('id', orderId).maybeSingle<{ paid_at: string | null }>()
      if (existingOrder && !existingOrder.paid_at) {
        orderPatch.paid_at = new Date().toISOString()
        orderPatch.payment_method = paymentMethod
      }
    }
    await admin.from('orders').update(orderPatch).eq('id', orderId)
  }

  return NextResponse.json({ invoice: toInvoiceSummary(row) }, { status: 201, headers: noStore })
}
