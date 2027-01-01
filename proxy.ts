import { type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/proxy'
import { isMaintenanceMode, maintenanceResponse } from '@/lib/maintenance'

export async function proxy(request: NextRequest) {
  // Routes excluded by the matcher below are read-only GETs, so they may keep serving during maintenance.
  if (isMaintenanceMode()) return maintenanceResponse(request)
  return updateSession(request)
}

export const config = {
  // Public read-only APIs don't need a session refresh; skipping them avoids a Supabase Auth round trip per request.
  // api/yummy-club/orders is polled during live tracking and refreshes its own session via getClaims.
  // CDN-cached routes (api/wheel, api/club/loyalty) must stay excluded: on Vercel the proxy runs before the CDN cache,
  // so it would run on every hit, and a refreshed session cookie (Set-Cookie) would stop the CDN from storing the response.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/menu/|api/promotions|api/campaigns/click|api/catering/|api/restaurant/status|api/wheel|api/club/loyalty|api/yummy-club/orders|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)'],
}
