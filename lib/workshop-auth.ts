import 'server-only'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export const MANAGER_ROLES = ['admin', 'szef'] as const
export const BAR_ROLES = ['admin', 'szef', 'kelner'] as const

export async function authorizeRoles(allowed: readonly string[]) {
  const supabase = await createClient()
  // getClaims verifies the ES256 session JWT locally against cached JWKS, saving an Auth round trip per request.
  // The role is still read fresh from profiles, so revoking staff access takes effect immediately.
  const { data } = await supabase.auth.getClaims()
  const user = data?.claims?.sub ? { id: data.claims.sub, email: data.claims.email as string | undefined } : null
  if (!user) return { response: NextResponse.json({ error: 'Zaloguj się ponownie.' }, { status: 401 }) }
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
  const role = profile?.role as string | undefined
  if (!role || !allowed.includes(role)) return { response: NextResponse.json({ error: 'Brak uprawnień.' }, { status: 403 }) }
  return { user, role }
}
