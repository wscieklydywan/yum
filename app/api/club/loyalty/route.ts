import { NextResponse } from 'next/server'
import { cdnCachedJson, getCachedLoyalty, PUBLIC_LOYALTY_TAG } from '@/lib/public-cache'
import { FALLBACK_LOYALTY } from '@/lib/loyalty-public'

// Display only: redeem_reward and loyalty_apply always read fresh data in the database.
export async function GET() {
  try {
    return cdnCachedJson(await getCachedLoyalty(), [PUBLIC_LOYALTY_TAG])
  } catch {
    return NextResponse.json(FALLBACK_LOYALTY, { headers: { 'Cache-Control': 'no-store' } })
  }
}
