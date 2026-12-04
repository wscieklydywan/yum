import 'server-only'
import { revalidateTag, unstable_cache } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/server'

export const ANALYTICS_TAG = 'workshop-analytics'

/**
 * The report is computed once and kept until the data behind it changes. Every write to orders, recipes,
 * ingredients, campaigns, ad spend or club members bumps a counter in the database (`analytics_version`),
 * so a page view only asks for that number and recomputes the report when it moved — never on a timer.
 * The Warsaw date is part of the key, because "last 7 days" shifts at midnight even without new data.
 */
const computeReport = unstable_cache(
  async (days: number, _version: number, _day: string) => {
    const { data, error } = await createAdminClient().rpc('analytics_report', { p_days: days })
    if (error) throw new Error(error.message)
    return { ...(data as Record<string, unknown>), generatedAt: new Date().toISOString() }
  },
  ['workshop-analytics-report'],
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
    const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1
    const args = to === today ? { p_days: days } : { p_days: days, p_now: `${to} 23:59:59.999 Europe/Warsaw` }
    const { data, error } = await createAdminClient().rpc('analytics_report', args)
    if (error) throw new Error(error.message)
    return data as Record<string, unknown>
  },
  ['workshop-analytics-range'],
  { tags: [ANALYTICS_TAG] },
)

export async function getAnalyticsRange(from: string, to: string, version: number, today = analyticsDay()) {
  return computeRange(from, to, today, version)
}

export function invalidateAnalytics() {
  revalidateTag(ANALYTICS_TAG, { expire: 0 })
}
