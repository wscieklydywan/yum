import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, BAR_ROLES, MANAGER_ROLES } from '@/lib/workshop-auth'
import { authenticateWithKsefToken, checkKsefInvoiceStatus, sendInvoiceViaKsefOnline } from '@/lib/ksef-client'
import {
  getDecryptedToken,
  loadKsefSettingsRow,
  toInvoiceSummary,
  type KsefInvoiceRow,
} from '@/lib/ksef-server'

const noStore = { 'Cache-Control': 'private, no-store' }
type Params = { params: Promise<{ id: string }> }

export async function GET(request: Request, { params }: Params) {
  const auth = await authorizeRoles(BAR_ROLES)
  if ('response' in auth) return auth.response
  const { id } = await params
  const format = new URL(request.url).searchParams.get('format')

  const { data, error } = await createAdminClient().from('ksef_invoices').select('*').eq('id', id).maybeSingle()
  if (error || !data) {
    return NextResponse.json({ error: 'Nie znaleziono faktury.' }, { status: 404, headers: noStore })
  }
  const row = data as KsefInvoiceRow

  if (format === 'xml') {
    const safeName = row.invoice_number.replace(/[^A-Za-z0-9_-]/g, '_')
    return new NextResponse(row.xml_content, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Content-Disposition': `attachment; filename="${safeName}.xml"`,
        'Cache-Control': 'private, no-store',
      },
    })
  }

  return NextResponse.json({ invoice: toInvoiceSummary(row) }, { headers: noStore })
}

export async function POST(request: Request, { params }: Params) {
  const auth = await authorizeRoles(BAR_ROLES)
  if ('response' in auth) return auth.response
  const { id } = await params

  const body = (await request.json().catch(() => null)) as { action?: 'send' | 'refresh' } | null
  const action = body?.action
  if (action !== 'send' && action !== 'refresh') {
    return NextResponse.json({ error: 'Wybierz akcję: send lub refresh.' }, { status: 400, headers: noStore })
  }

  const admin = createAdminClient()
  const [{ data: invoiceData }, settings] = await Promise.all([
    admin.from('ksef_invoices').select('*').eq('id', id).maybeSingle(),
    loadKsefSettingsRow().catch(() => null),
  ])

  if (!invoiceData) return NextResponse.json({ error: 'Nie znaleziono faktury.' }, { status: 404, headers: noStore })
  if (!settings) return NextResponse.json({ error: 'Brak ustawień KSeF.' }, { status: 400, headers: noStore })
  let row = invoiceData as KsefInvoiceRow

  if (action === 'send') {
    if (row.status === 'accepted') {
      return NextResponse.json({ error: 'Ta faktura została już przyjęta przez KSeF.' }, { status: 409, headers: noStore })
    }
    try {
      const token = getDecryptedToken(settings)
      const { accessToken } = await authenticateWithKsefToken({
        env: row.environment,
        nip: settings.seller_nip,
        token,
      })
      const sent = await sendInvoiceViaKsefOnline({
        env: row.environment,
        accessToken,
        sellerNip: row.seller_nip,
        issueDate: row.issue_date,
        xml: row.xml_content,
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
      if (row.order_id && (nextStatus === 'accepted' || nextStatus === 'sent')) {
        await admin.from('orders').update({
          buyer_invoice_requested: true,
          buyer_nip: row.buyer_nip,
          buyer_name: row.buyer_name,
          ksef_invoice_number: row.invoice_number,
        }).eq('id', row.order_id)
      }
      return NextResponse.json({ invoice: toInvoiceSummary(row) }, { headers: noStore })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Nie udało się wysłać faktury do KSeF.'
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

  // Refresh status in KSeF for an already-sent invoice.
  if (!row.ksef_session_ref || !row.ksef_invoice_ref) {
    return NextResponse.json({ error: 'Ta faktura nie ma jeszcze numeru sesji KSeF.' }, { status: 400, headers: noStore })
  }
  try {
    const token = getDecryptedToken(settings)
    const { accessToken } = await authenticateWithKsefToken({
      env: row.environment,
      nip: settings.seller_nip,
      token,
    })
    const status = await checkKsefInvoiceStatus({
      env: row.environment,
      accessToken,
      sessionRef: row.ksef_session_ref,
      invoiceRef: row.ksef_invoice_ref,
    })
    const nextStatus = status.accepted ? 'accepted' : status.rejected ? 'rejected' : 'sent'
    const { data: updated } = await admin
      .from('ksef_invoices')
      .update({
        status: nextStatus,
        ksef_number: status.ksefNumber ?? row.ksef_number,
        error_message: status.rejected ? status.statusDescription ?? 'KSeF odrzucił fakturę.' : null,
        accepted_at: status.accepted ? (row.accepted_at ?? new Date().toISOString()) : null,
      })
      .eq('id', row.id)
      .select('*')
      .single()
    if (updated) row = updated as KsefInvoiceRow
    return NextResponse.json({ invoice: toInvoiceSummary(row) }, { headers: noStore })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Nie udało się odświeżyć statusu w KSeF.'
    return NextResponse.json({ error: message }, { status: 400, headers: noStore })
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  const { id } = await params
  const admin = createAdminClient()

  const { data } = await admin.from('ksef_invoices').select('status').eq('id', id).maybeSingle()
  if (!data) return NextResponse.json({ error: 'Nie znaleziono faktury.' }, { status: 404, headers: noStore })
  if (data.status === 'accepted' || data.status === 'sent') {
    return NextResponse.json({ error: 'Nie można usunąć faktury wysłanej do KSeF. W razie pomyłki wystaw korektę.' }, { status: 409, headers: noStore })
  }
  await admin.from('ksef_invoices').delete().eq('id', id)
  return NextResponse.json({ ok: true }, { headers: noStore })
}
