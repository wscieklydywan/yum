import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'

const CATEGORIES = ['salaries', 'rent', 'utilities', 'services', 'other'] as const
const bad = (error: string) => NextResponse.json({ error }, { status: 400 })

export async function GET() {
  const [auth, { data, error }] = await Promise.all([
    authorizeRoles(MANAGER_ROLES),
    createAdminClient().from('fixed_costs').select('id, name, category, monthly_amount, active').order('monthly_amount', { ascending: false }),
  ])
  if ('response' in auth) return auth.response
  if (error) return NextResponse.json({ error: 'Nie udało się wczytać kosztów stałych.' }, { status: 500 })
  return NextResponse.json({ costs: (data ?? []).map((row) => ({ ...row, monthly_amount: Number(row.monthly_amount) })) })
}

export async function POST(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return bad('Nieprawidłowe dane.')

  const admin = createAdminClient()
  const id = typeof body.id === 'string' && body.id ? body.id : null

  if (id && typeof body.active === 'boolean' && body.name === undefined) {
    const { error } = await admin.from('fixed_costs').update({ active: body.active, updated_at: new Date().toISOString() }).eq('id', id)
    if (error) return NextResponse.json({ error: 'Nie udało się zapisać.' }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : ''
  const category = CATEGORIES.find((value) => value === body.category) ?? 'other'
  const amount = Number(String(body.monthly_amount ?? '').replace(',', '.').replace(/\s/g, ''))
  if (!name) return bad('Podaj nazwę kosztu.')
  if (!Number.isFinite(amount) || amount < 0 || amount > 10_000_000) return bad('Podaj kwotę miesięczną.')

  const row = { name, category, monthly_amount: Math.round(amount * 100) / 100, active: body.active !== false, updated_at: new Date().toISOString() }
  const { error } = id ? await admin.from('fixed_costs').update(row).eq('id', id) : await admin.from('fixed_costs').insert(row)
  if (error) return NextResponse.json({ error: 'Nie udało się zapisać kosztu.' }, { status: 500 })
  return NextResponse.json({ ok: true })
}

export async function DELETE(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  const id = new URL(request.url).searchParams.get('id')
  if (!id) return bad('Brak wpisu.')
  const { error } = await createAdminClient().from('fixed_costs').delete().eq('id', id)
  if (error) return NextResponse.json({ error: 'Nie udało się usunąć kosztu.' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
