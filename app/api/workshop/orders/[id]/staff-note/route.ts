import { NextResponse } from 'next/server'
import { createAdminClient, createClient } from '@/lib/supabase/server'

const STAFF_ROLES = ['admin', 'szef', 'kelner', 'kuchnia']
const MAX_LENGTH = 500
const isUuid = (value: string) => /^[0-9a-f-]{36}$/i.test(value)

/**
 * Saves the internal staff note of an order (empty text removes it). It lives in order_staff_notes,
 * which customers cannot read, so their order view never shows it.
 */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Zaloguj się ponownie.' }, { status: 401 })
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
  if (!STAFF_ROLES.includes(profile?.role ?? '')) return NextResponse.json({ error: 'Brak uprawnień.' }, { status: 403 })

  const { id } = await params
  if (!isUuid(id)) return NextResponse.json({ error: 'Nieprawidłowe zamówienie.' }, { status: 400 })

  const body = (await request.json().catch(() => null)) as { note?: unknown } | null
  if (typeof body?.note !== 'string') return NextResponse.json({ error: 'Nieprawidłowa notatka.' }, { status: 400 })
  const note = body.note.trim()
  if (note.length > MAX_LENGTH) return NextResponse.json({ error: `Notatka może mieć najwyżej ${MAX_LENGTH} znaków.` }, { status: 400 })

  const admin = createAdminClient()
  const { data: order } = await admin.from('orders').select('id').eq('id', id).maybeSingle()
  if (!order) return NextResponse.json({ error: 'Nie znaleziono zamówienia.' }, { status: 404 })

  if (!note) {
    const { error } = await admin.from('order_staff_notes').delete().eq('order_id', id)
    if (error) return NextResponse.json({ error: 'Nie udało się usunąć notatki.' }, { status: 500 })
    return NextResponse.json({ note: null })
  }

  const { data, error } = await admin.from('order_staff_notes')
    .upsert({ order_id: id, note, updated_at: new Date().toISOString(), updated_by: user.id })
    .select('order_id, note, updated_at')
    .single()
  if (error) return NextResponse.json({ error: 'Nie udało się zapisać notatki.' }, { status: 500 })
  return NextResponse.json({ note: data })
}
