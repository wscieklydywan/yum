import 'server-only'
import { NextResponse } from 'next/server'
import type { OrderItem } from '@/components/warsztat/order-data'
import { adjustItems, type FiscalReceipt, type ReceiptSource } from '@/lib/fiscal-receipt'
import { createAdminClient, createClient } from '@/lib/supabase/server'

export { adjustItems }

export type DocumentStatus = 'pending' | 'printed' | 'void'
export type DocumentResponse = { document: FiscalReceipt; status: DocumentStatus; resumed?: boolean }

export async function requireCashier() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: NextResponse.json({ error: 'Zaloguj się ponownie.' }, { status: 401 }) }
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
  if (!['admin', 'szef', 'kelner'].includes(profile?.role ?? '')) return { error: NextResponse.json({ error: 'Paragony i zwroty obsługuje bar.' }, { status: 403 }) }
  return { userId: user.id, admin: createAdminClient() }
}

export type OrderRow = { id: string; number: number; status: string; items: OrderItem[]; discount: number | string | null; delivery_fee: number | string | null; catering_reservation_id?: number | null }

export const toReceiptSource = (row: OrderRow, orderNumberOverride?: string): ReceiptSource => ({
  id: orderNumberOverride ?? `#${String(row.number).padStart(4, '0')}`,
  databaseId: row.id,
  items: row.items,
  discount: Number(row.discount ?? 0),
  deliveryFee: Number(row.delivery_fee ?? 0),
})

export function dbError(message: string | undefined, fallback: string) {
  const conflict = message?.includes('zmieniło się')
  return NextResponse.json({ error: message && /[ąćęłńóśźż]|Zamówienie|Dokument|Pozycja/i.test(message) ? message : fallback }, { status: conflict ? 409 : 400 })
}
