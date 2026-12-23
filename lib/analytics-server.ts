import 'server-only'
import { revalidateTag, unstable_cache } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/server'
import { buildVatSummary, fetchDayReportRows } from '@/lib/day-report'
import { addDays, warsawMidnight } from '@/lib/marketing-range'
import type { AnalyticsReport, AnalyticsSummary } from '@/lib/analytics'

export const ANALYTICS_TAG = 'workshop-analytics'

async function attachVatSummary<T extends Record<string, unknown> & { summary?: AnalyticsSummary }>(
  report: T,
  admin: ReturnType<typeof createAdminClient>,
  fromIso: string,
  toIso: string,
): Promise<T> {
  if (!report.summary) return report
  const turnover = Math.round((Number(report.summary.net ?? 0) + Number(report.summary.deliveryFees ?? 0)) * 100) / 100
  const rows = await fetchDayReportRows(admin, fromIso, toIso, true).catch(() => null)
  if (!rows) return report
  const vatInfo = buildVatSummary(rows.orders, turnover)
  return {
    ...report,
    summary: {
      ...report.summary,
      vat: vatInfo.vat,
      vatTax: vatInfo.tax,
      vatNet: vatInfo.net,
    },
  }
}

/**
 * The report is computed once and kept until the data behind it changes. Every write to orders, recipes,
 * ingredients, campaigns, ad spend or club members bumps a counter in the database (`analytics_version`),
 * so a page view only asks for that number and recomputes the report when it moved — never on a timer.
 * The Warsaw date is part of the key, because "last 7 days" shifts at midnight even without new data.
 */
const computeReport = unstable_cache(
  async (days: number, _version: number, day: string) => {
    const admin = createAdminClient()
    const fromDay = addDays(day, -(days - 1))
    const fromIso = warsawMidnight(fromDay).toISOString()
    const toIso = new Date().toISOString()
    const { data, error } = await admin.rpc('analytics_report_range', { p_from: fromIso, p_to: toIso })
    if (error) throw new Error(error.message)
    const enriched = await attachVatSummary(data as Record<string, unknown> & { summary?: AnalyticsSummary }, admin, fromIso, toIso)
    return { ...enriched, generatedAt: new Date().toISOString() } as AnalyticsReport
  },
  ['workshop-analytics-report-v2'],
  { tags: [ANALYTICS_TAG] },
)

export async function analyticsVersion() {
  const { data, error } = await createAdminClient().rpc('analytics_version')
  if (error) throw new Error(error.message)
  return Number(data ?? 0)
}

export const analyticsDay = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })

export async function getAnalyticsReport(days: number, version?: number, day = analyticsDay()) {
  return computeReport(days, version ?? (await analyticsVersion()), day)
}

/** Same report for any closed range of Warsaw days. A range ending today runs up to "now", so it shares the day key. */
const computeRange = unstable_cache(
  async (from: string, to: string, today: string, _version: number) => {
    const admin = createAdminClient()
    const fromIso = warsawMidnight(from).toISOString()
    const endMidnight = warsawMidnight(addDays(to, 1))
    const now = new Date()
    const toIso = to >= today && endMidnight.getTime() > now.getTime() ? now.toISOString() : endMidnight.toISOString()
    const { data, error } = await admin.rpc('analytics_report_range', { p_from: fromIso, p_to: toIso })
    if (error) throw new Error(error.message)
    return attachVatSummary(data as Omit<AnalyticsReport, 'generatedAt'> & Record<string, unknown>, admin, fromIso, toIso)
  },
  ['workshop-analytics-range-v2'],
  { tags: [ANALYTICS_TAG] },
)

export async function getAnalyticsRange(from: string, to: string, version: number, today = analyticsDay()) {
  return computeRange(from, to, today, version)
}

export function invalidateAnalytics() {
  revalidateTag(ANALYTICS_TAG, { expire: 0 })
}
