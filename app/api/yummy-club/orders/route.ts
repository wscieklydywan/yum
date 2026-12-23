import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { loadCustomerOrders } from '@/lib/customer-orders-server'
import { purgeExpiredChatAttachments } from '@/lib/order-chat-attachments'

export async function GET() {
  const supabase = await createClient()
  // getClaims verifies the ES256 JWT locally (cached JWKS) - no Supabase Auth round trip on every poll.
  const { data: claimsData } = await supabase.auth.getClaims()
  const userId = typeof claimsData?.claims?.sub === 'string' ? claimsData.claims.sub : null
  if (!userId) {
    return NextResponse.json({ error: 'not_authenticated' }, { status: 401, headers: { 'Cache-Control': 'private, no-store' } })
  }

  void purgeExpiredChatAttachments().catch(() => {})
  const orders = await loadCustomerOrders(userId)
  if (!orders) {
    return NextResponse.json({ error: 'history_unavailable' }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } })
  }

  return NextResponse.json({ orders }, { headers: { 'Cache-Control': 'private, no-store' } })
}
