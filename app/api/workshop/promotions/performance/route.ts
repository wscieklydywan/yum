import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'
import { computePromotionPerformance } from '@/lib/promotion-performance-server'
import { marketingVersion, notModified, versionedJson, versionEtag, warsawDate } from '@/lib/marketing-version-server'

const ALLOWED_DAYS = [7, 14, 30, 90]

export async function GET(request: Request) {
  const requested = Number(new URL(request.url).searchParams.get('days'))
  const days = ALLOWED_DAYS.includes(requested) ? requested : 30
  const admin = createAdminClient()
  const [auth, versionResult] = await Promise.all([
    authorizeRoles(MANAGER_ROLES),
    marketingVersion(admin).then((value) => ({ value }), (error: unknown) => ({ error })),
  ])
  if ('response' in auth) return auth.response
  try {
    if ('error' in versionResult) throw versionResult.error
    const version = versionResult.value
    const etag = versionEtag('promotions', version, warsawDate(), days)
    return notModified(request, etag) ?? versionedJson(await computePromotionPerformance(admin, days), etag)
  } catch (error) {
    console.error('[promotion-performance]', error)
    return NextResponse.json({ error: 'Nie udało się policzyć wyników promocji.' }, { status: 500 })
  }
}
