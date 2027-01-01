import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'
import type { PosnetVatMemory } from '@/lib/posnet-vat-memory'

type HistoryRow = { name: string; min_rate: number | string; last_rate: number | string; last_printed_at: string }

async function resetAt(admin: ReturnType<typeof createAdminClient>) {
  const { data } = await admin.from('posnet_vat_resets').select('reset_at').order('reset_at', { ascending: false }).limit(1).maybeSingle<{ reset_at: string }>()
  return data?.reset_at ?? null
}

/** What the POSNET product database remembers about one menu product's receipt names, since the last service reset. */
export async function GET(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  const name = new URL(request.url).searchParams.get('name')?.trim().slice(0, 40) ?? ''
  const admin = createAdminClient()
  if (!name) return NextResponse.json({ resetAt: await resetAt(admin), names: [] } satisfies PosnetVatMemory)
  const [{ data, error }, lastReset] = await Promise.all([admin.rpc('posnet_vat_history', { p_name: name }), resetAt(admin)])
  if (error) return NextResponse.json({ error: 'Nie udało się odczytać historii stawek kasy.' }, { status: 500 })
  const names = ((data ?? []) as HistoryRow[]).map((row) => ({ name: row.name, minRate: Number(row.min_rate), lastRate: Number(row.last_rate), lastPrintedAt: row.last_printed_at }))
  return NextResponse.json({ resetAt: lastReset, names } satisfies PosnetVatMemory)
}

/** The service technician cleared the printer's product database: VAT locks from earlier receipts no longer apply. */
export async function POST(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  const body = (await request.json().catch(() => null)) as { note?: unknown } | null
  const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 200) : ''
  const { data, error } = await createAdminClient().from('posnet_vat_resets').insert({ note, created_by: auth.user.id }).select('reset_at').single<{ reset_at: string }>()
  if (error) return NextResponse.json({ error: 'Nie udało się zapisać czyszczenia pamięci kasy.' }, { status: 500 })
  return NextResponse.json({ resetAt: data.reset_at })
}
