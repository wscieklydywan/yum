import { NextResponse } from 'next/server'
import { ensureBusinessDay } from "@/lib/business-day-server"
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles } from '@/lib/workshop-auth'
import { dayChecklist } from '@/lib/cash-report'

const BAR_ROLES = ['admin', 'szef', 'kelner'] as const

export async function GET() {
  const admin = createAdminClient()
  // Read-only: the role check runs alongside the reads, and nothing is returned until it passes.
  const [auth, checklist] = await Promise.all([
    authorizeRoles(BAR_ROLES),
    ensureBusinessDay(admin).then(() => dayChecklist(admin)),
  ])
  if ('response' in auth) return auth.response
  if (!checklist) return NextResponse.json({ error: 'Nie udało się sprawdzić raportu kasowego.' }, { status: 503 })
  const pending = !checklist.dayOpen && !!checklist.closedAt && !checklist.cashReportAt
  return NextResponse.json({ pending, checklist }, { headers: { 'Cache-Control': 'no-store' } })
}
