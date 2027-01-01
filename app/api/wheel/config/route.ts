import { NextResponse } from 'next/server'
import { DEFAULT_WHEEL_CONFIG } from '@/lib/marketing'
import { cdnCachedJson, getCachedWheelConfig, PUBLIC_WHEEL_CONFIG_TAG } from '@/lib/public-cache'

// Display only: spin RPCs check wheel_enabled / extra_spin_* on fresh data in the database.
export async function GET() {
  try {
    return cdnCachedJson(await getCachedWheelConfig(), [PUBLIC_WHEEL_CONFIG_TAG])
  } catch {
    return NextResponse.json(DEFAULT_WHEEL_CONFIG, { headers: { 'Cache-Control': 'no-store' } })
  }
}
