import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles } from '@/lib/workshop-auth'
import { DRIVER_ROLES } from '@/lib/driver-profile'

/** Names of staff who can drive, so the bar sees who is carrying each order. */
export async function GET() {
  const [auth, { data, error }] = await Promise.all([
    authorizeRoles(DRIVER_ROLES),
    createAdminClient()
      .from('profiles')
      .select('id, full_name, email')
      .in('role', DRIVER_ROLES as unknown as string[]),
  ])
  if (auth.response) return auth.response
  if (error) return NextResponse.json({ error: 'Nie udało się pobrać kierowców.' }, { status: 500 })

  const drivers: Record<string, string> = {}
  for (const row of data ?? []) {
    const name = row.full_name?.trim() || row.email?.split('@')[0]
    if (name) drivers[row.id] = name
  }
  return NextResponse.json({ drivers }, { headers: { 'Cache-Control': 'no-store' } })
}
