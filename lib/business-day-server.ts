import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidateTag } from 'next/cache'
import { PUBLIC_SETTINGS_TAG } from './public-cache'
import { dayEndAfter, isOpenPastMidnight, midnightAfter, warsawMidnight } from './business-day'
import { buildDaySummary, reportRangeStart } from './day-report'

/**
 * Closes a day nobody closed: at midnight (Warsaw) its report is saved automatically and the
 * day is flagged, so the bar sees an orange reminder to finish the reports before opening again.
 * Only the request that wins the conditional update writes the report.
 */
export async function ensureBusinessDay(admin: SupabaseClient) {
  return (await ensureBusinessDaySettings(admin)) !== null
}

/** Same as ensureBusinessDay, but hands back the up-to-date day state so callers skip a second settings read. */
export async function ensureBusinessDaySettings(admin: SupabaseClient): Promise<{ day_open: boolean; day_opened_at: string | null } | null> {
  const { data: row, error } = await admin.from('restaurant_settings').select('day_open, day_opened_at').eq('id', 1).maybeSingle()
  if (error || !row) return null
  if (!isOpenPastMidnight(row.day_open, row.day_opened_at)) return row
  const closedState = { day_open: false, day_opened_at: row.day_opened_at }

  const closedAt = dayEndAfter(new Date(row.day_opened_at)).toISOString()
  const { data: claimed, error: claimError } = await admin
    .from('restaurant_settings')
    .update({ day_open: false, day_closed_at: closedAt, day_auto_closed: true, ordering_override_until: null, updated_at: new Date().toISOString() })
    .eq('id', 1)
    .eq('day_open', true)
    .eq('day_opened_at', row.day_opened_at)
    .select('id')
  if (claimError) return null
  if (!claimed?.length) return closedState
  revalidateTag(PUBLIC_SETTINGS_TAG, { expire: 0 })

  const openedDate = new Date(row.day_opened_at)
  const dayStart = warsawMidnight(openedDate).toISOString()
  const dayEnd = midnightAfter(openedDate).toISOString()
  const { data: existing } = await admin
    .from('day_reports')
    .select('id, opened_at')
    .gte('opened_at', dayStart)
    .lt('opened_at', dayEnd)
    .order('opened_at', { ascending: true })
    .limit(1)
    .maybeSingle()
  const reportOpenedAt = existing?.opened_at ?? row.day_opened_at
  const from = await reportRangeStart(admin, reportOpenedAt)
  const summary = await buildDaySummary(admin, from, closedAt, closedAt, false, { excludeOpen: true })
  if (summary) {
    if (existing) {
      await admin.from('day_reports').update({ closed_at: closedAt, finalized_at: closedAt, summary }).eq('id', existing.id)
    } else {
      await admin.from('day_reports').insert({ opened_at: reportOpenedAt, closed_at: closedAt, finalized_at: closedAt, summary })
    }
  }
  return closedState
}

/** Whether staff can accept orders right now (the day is open and not left over from yesterday). */
export async function isDayOpen(admin: SupabaseClient) {
  const { data } = await admin.from('restaurant_settings').select('day_open, day_opened_at').eq('id', 1).maybeSingle()
  return !!data?.day_open && !isOpenPastMidnight(data.day_open, data.day_opened_at)
}
