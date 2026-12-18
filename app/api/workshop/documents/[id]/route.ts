import { NextResponse } from 'next/server'
import { vatSuffixedName, type FiscalReceipt } from '@/lib/fiscal-receipt'
import { createAdminClient } from '@/lib/supabase/server'
import { withPrinterSafeNames } from '@/lib/posnet-vat-floor'
import { adjustItems, dbError, requireCashier, type OrderRow } from '@/lib/workshop-documents'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [auth, { data: document }] = await Promise.all([
    requireCashier(),
    createAdminClient().from('order_documents').select('payload, status').eq('id', id).maybeSingle<{ payload: FiscalReceipt; status: string }>(),
  ])
  if ('error' in auth) return auth.error
  if (!document) return NextResponse.json({ error: 'Dokument nie istnieje.' }, { status: 404 })
  if (document.status !== 'pending') return NextResponse.json({ document: document.payload, status: document.status })
  // A stuck receipt is retried from this payload, so rename lines POSNET would reject with 2106 before it prints again.
  const renamed = await withPrinterSafeNames(auth.admin, document.payload)
  if (renamed.changed) {
    const { error } = await auth.admin.from('order_documents').update({ payload: renamed.receipt }).eq('id', id).eq('status', 'pending')
    if (error) return dbError(error.message, 'Nie udało się zaktualizować dokumentu.')
  }
  return NextResponse.json({ document: renamed.receipt, status: document.status })
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCashier()
  if ('error' in auth) return auth.error
  const { admin } = auth
  const { id } = await params
  const body = (await request.json().catch(() => null)) as { status?: string; action?: string } | null

  // POSNET rejected a name with 2106 that our history does not know as locked (e.g. sold by hand at the till):
  // give every line a rate-suffixed name, which the printer treats as new products.
  if (body?.action === 'vat-suffix') {
    const { data: stuck } = await admin.from('order_documents').select('payload, status').eq('id', id).maybeSingle<{ payload: FiscalReceipt; status: string }>()
    if (!stuck || stuck.status !== 'pending' || stuck.payload.kind !== 'receipt') return NextResponse.json({ error: 'Dokument nie oczekuje na wydruk.' }, { status: 409 })
    const payload: FiscalReceipt = { ...stuck.payload, lines: stuck.payload.lines.map((line) => ({ ...line, name: vatSuffixedName(line.name, line.vatRate) })) }
    const { error } = await admin.from('order_documents').update({ payload }).eq('id', id).eq('status', 'pending')
    if (error) return dbError(error.message, 'Nie udało się zmienić nazw na paragonie.')
    return NextResponse.json({ document: payload })
  }

  if (body?.status !== 'printed' && body?.status !== 'void' && body?.status !== 'printing') return NextResponse.json({ error: 'Nieznany status.' }, { status: 400 })

  if (body.status === 'printing') {
    const { error } = await admin.rpc('workshop_mark_document_printing', { p_document_id: id })
    if (error) return dbError(error.message, 'Nie udało się oznaczyć wydruku.')
    return NextResponse.json({ ok: true })
  }

  if (body.status === 'printed') {
    const { error } = await admin.rpc('workshop_finish_document', { p_document_id: id, p_status: 'printed' })
    if (error) return dbError(error.message, 'Nie udało się zapisać wydruku.')
    return NextResponse.json({ ok: true })
  }

  const { data: document } = await admin.from('order_documents').select('order_id, payload, status').eq('id', id).maybeSingle<{ order_id: string; payload: FiscalReceipt; status: string }>()
  if (!document || document.status !== 'pending') return NextResponse.json({ error: 'Dokument nie oczekuje na wydruk.' }, { status: 409 })
  const { data: order } = await admin.from('orders').select('items').eq('id', document.order_id).maybeSingle<Pick<OrderRow, 'items'>>()
  if (!order) return NextResponse.json({ error: 'Zamówienie nie istnieje.' }, { status: 404 })

  const restored = adjustItems(order.items, document.payload, -1).map((item) =>
    document.payload.kind === 'refund' && item.cancelled && (item.refunded ?? 0) < item.quantity && document.payload.lines.some((line) => line.itemId === item.id)
      ? { ...item, cancelled: false }
      : item,
  )
  const { error } = await admin.rpc('workshop_finish_document', { p_document_id: id, p_status: 'void', p_expected_items: order.items, p_items: restored })
  if (error) return dbError(error.message, 'Nie udało się anulować dokumentu.')
  return NextResponse.json({ ok: true })
}
