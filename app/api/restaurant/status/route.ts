import { NextResponse } from 'next/server'
import { createAdminClient } from "@/lib/supabase/server"
import { ensureBusinessDay } from "@/lib/business-day-server"
import { isOpenPastMidnight } from '@/lib/business-day'
import { getCachedRestaurantSettings } from '@/lib/public-cache'
import { computeStatus } from '@/lib/restaurant-status'

/**
 * Reads the cached settings (every write to the status columns invalidates PUBLIC_SETTINGS_TAG)
 * and computes the status for the current moment. The database is touched only once a day,
 * when a day left open past midnight still has to be closed and its report saved.
 */
export async function GET() {
  const settings = await getCachedRestaurantSettings()
  if (!settings) return NextResponse.json({ error: 'Nie udało się sprawdzić statusu lokalu.' }, { status: 503 })
  if (isOpenPastMidnight(settings.dayOpen, settings.dayOpenedAt)) await ensureBusinessDay(createAdminClient())
  return NextResponse.json(computeStatus(settings), { headers: { 'Cache-Control': 'no-store' } })
}
