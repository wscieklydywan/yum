import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/order-chat'

/** Records a click on a customer campaign Web Push notification from public/sw.js. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { campaignId?: unknown } | null
  const campaignId = typeof body?.campaignId === 'string' ? body.campaignId.trim() : ''
  if (!isUuid(campaignId)) {
    return NextResponse.json({ ok: false }, { status: 400 })
  }

  try {
    const admin = createAdminClient()
    await admin.rpc('increment_push_campaign_click', { p_campaign_id: campaignId })
  } catch {
    // Non-critical telemetry: never block navigation when a notification is tapped.
  }

  return NextResponse.json({ ok: true })
}
