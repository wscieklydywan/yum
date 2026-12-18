import { NextResponse } from 'next/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'
import { analyticsDay, analyticsVersion, getAnalyticsRange } from '@/lib/analytics-server'
import { notModified, versionedJson, versionEtag } from '@/lib/marketing-version-server'
import { previousRange, rangeDays } from '@/lib/analytics'

const DAY = /^\d{4}-\d{2}-\d{2}$/
const MAX_DAYS = 365

export async function GET(request: Request) {
  const [auth, versionResult] = await Promise.all([
    authorizeRoles(MANAGER_ROLES),
    analyticsVersion().then((value) => ({ value }), (error: unknown) => ({ error })),
  ])
  if ('response' in auth) return auth.response

  const params = new URL(request.url).searchParams
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  const today = analyticsDay()
  if (!DAY.test(from) || !DAY.test(to) || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to)) || from > to || to > today || rangeDays(from, to) > MAX_DAYS) {
    return NextResponse.json({ error: 'Nieprawidłowy zakres dat (maks. 365 dni, nie później niż dziś).' }, { status: 400 })
  }

  try {
    if ('error' in versionResult) throw versionResult.error
    const version = versionResult.value
    const full = params.get('full') === '1'
    const etag = versionEtag(full ? 'analytics-period-full' : 'analytics-period', version, today, from, to)
    const cached = notModified(request, etag)
    if (cached) return cached

    const prev = previousRange(from, to)
    const [current, previous] = await Promise.all([getAnalyticsRange(from, to, version, today), getAnalyticsRange(prev.from, prev.to, version, today)])
    if (full) return versionedJson({ ...current, previous: { range: previous.range, summary: previous.summary } }, etag)
    return versionedJson({
      range: current.range,
      summary: current.summary,
      channels: current.channels,
      products: current.products,
      campaigns: current.campaigns,
      packaging: current.packaging,
      discountKinds: current.discountKinds,
      previous: { range: previous.range, summary: previous.summary },
    }, etag)
  } catch (error) {
    console.error('[analytics-period]', error)
    return NextResponse.json({ error: 'Nie udało się policzyć raportu.' }, { status: 500 })
  }
}
