import { NextResponse } from 'next/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'
import { analyticsDay, analyticsVersion, getAnalyticsReport } from '@/lib/analytics-server'
import { notModified, versionedJson, versionEtag } from '@/lib/marketing-version-server'

const ALLOWED_DAYS = new Set([7, 30, 90])

export async function GET(request: Request) {
  const [auth, versionResult] = await Promise.all([
    authorizeRoles(MANAGER_ROLES),
    analyticsVersion().then((value) => ({ value }), (error: unknown) => ({ error })),
  ])
  if ('response' in auth) return auth.response

  const requested = Number(new URL(request.url).searchParams.get('days'))
  const days = ALLOWED_DAYS.has(requested) ? requested : 30

  try {
    if ('error' in versionResult) throw versionResult.error
    const day = analyticsDay()
    const etag = versionEtag('analytics', versionResult.value, day, days)
    return notModified(request, etag) ?? versionedJson(await getAnalyticsReport(days, versionResult.value, day), etag)
  } catch (error) {
    console.error('[analytics]', error)
    return NextResponse.json({ error: 'Nie udało się policzyć raportu.' }, { status: 500 })
  }
}
