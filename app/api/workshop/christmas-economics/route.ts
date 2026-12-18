import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'

export async function GET() {
  const [auth, { data, error }] = await Promise.all([authorizeRoles(MANAGER_ROLES), createAdminClient().rpc('christmas_economics')])
  if ('response' in auth) return auth.response
  if (error) {
    console.error('Christmas economics failed', error)
    return NextResponse.json({ error: 'Nie udało się wczytać rozliczenia kampanii.' }, { status: 503 })
  }
  return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } })
}
