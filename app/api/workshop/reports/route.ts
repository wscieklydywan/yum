import { NextResponse } from 'next/server'
import { ensureBusinessDaySettings } from "@/lib/business-day-server"
import { createAdminClient } from '@/lib/supabase/server'
import { MANAGER_ROLES, authorizeRoles } from '@/lib/workshop-auth'
import { buildDaySummary, buildVatSummary, fetchDayReportRows, reportRangeStart } from '@/lib/day-report'
import type { DayReport, DaySummary } from '@/lib/day-report-types'

export async function GET() {
  const admin = createAdminClient()

  // The role check runs alongside the first reads so it adds no extra round trip;
  // nothing is returned until it passes.
  const [auth, settings] = await Promise.all([authorizeRoles(MANAGER_ROLES), ensureBusinessDaySettings(admin)])
  if ('response' in auth) return auth.response
  const { data: rows, error } = await admin.from('day_reports').select('id, opened_at, closed_at, finalized_at, summary').order('closed_at', { ascending: false }).limit(60)
  if (error) return NextResponse.json({ error: 'Nie udało się pobrać raportów.' }, { status: 503 })

  const now = new Date().toISOString()
  const reports: DayReport[] = (rows ?? []).map((row) => ({ id: row.id, openedAt: row.opened_at, closedAt: row.closed_at, summary: row.summary as DaySummary }))
  const latest = rows?.[0]
  if (latest && !latest.finalized_at && !settings?.day_open) {
    const summary = await buildDaySummary(admin, await reportRangeStart(admin, latest.opened_at), now, latest.closed_at)
    if (summary) reports[0] = { ...reports[0], summary, pending: true }
  }

  // Reports saved before VAT reporting get their VAT split computed once from the same orders;
  // finalized days are frozen, so the result is saved back and later reads skip this entirely.
  const missing = (rows ?? []).map((row, index) => ({ row, index })).filter(({ index }) => !reports[index].summary.vat)
  if (missing.length) {
    const from = missing.reduce((min, { row }) => (row.opened_at < min ? row.opened_at : min), missing[0].row.opened_at)
    const fetched = await fetchDayReportRows(admin, from, now)
    if (fetched) await Promise.all(missing.map(async ({ row, index }) => {
      const until = row.finalized_at ?? now
      const dayOrders = fetched.orders.filter((order) => order.created_at >= row.opened_at && order.created_at <= until)
      const summary = { ...reports[index].summary, ...buildVatSummary(dayOrders, reports[index].summary.netRevenue) }
      reports[index] = { ...reports[index], summary }
      if (row.finalized_at && !reports[index].pending) await admin.from('day_reports').update({ summary }).eq('id', row.id).eq('finalized_at', row.finalized_at)
    }))
  }

  let live: DayReport | null = null
  if (settings?.day_open && settings.day_opened_at) {
    const summary = await buildDaySummary(admin, await reportRangeStart(admin, settings.day_opened_at), now)
    if (summary) live = { id: 'live', openedAt: settings.day_opened_at, closedAt: now, summary, live: true }
  }

  // Each day owns the reports made from its opening until the next day opens.
  const days = [...(live ? [live] : []), ...reports]
  const oldest = days.at(-1)?.openedAt
  if (oldest) {
    const [cash, fiscal] = await Promise.all([
      admin.from('cash_reports').select('id, period_to, created_at').gt('period_to', oldest).order('created_at', { ascending: false }),
      admin.from('fiscal_daily_reports').select('printed_at').gte('printed_at', oldest).order('printed_at', { ascending: false }),
    ])
    days.forEach((day, index) => {
      const until = index === 0 ? '9999' : days[index - 1].openedAt
      const cashReport = cash.data?.find((row) => row.period_to > day.openedAt && row.created_at < until)
      const fiscalReport = fiscal.data?.find((row) => row.printed_at >= day.openedAt && row.printed_at < until)
      day.cashReportId = cashReport?.id ?? null
      day.cashReportAt = cashReport?.created_at ?? null
      day.fiscalReportAt = fiscalReport?.printed_at ?? null
    })
  }
  return NextResponse.json({ live, reports }, { headers: { 'Cache-Control': 'no-store' } })
}
