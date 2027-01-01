import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidateTag } from 'next/cache'
import { PUBLIC_SETTINGS_TAG } from './public-cache'
import { midnightAfter, warsawMidnight } from './business-day'
import { buildDaySummary, reportRangeStart } from './day-report'

type CloseResult = { ok: true; closedAt: string } | { ok: false; status: number; error: string }

/** Closes the open day and stores its statistics for the "Raporty" section. Only the request that wins the conditional update closes it. */
export async function closeBusinessDay(admin: SupabaseClient, userId: string): Promise<CloseResult> {
  const { data: row, error } = await admin.from('restaurant_settings').select('day_open, day_opened_at').eq('id', 1).maybeSingle()
  if (error || !row) return { ok: false, status: 503, error: 'Nie udało się wczytać ustawień lokalu.' }
  if (!row.day_open || !row.day_opened_at) return { ok: false, status: 409, error: 'Dzień jest już zamknięty.' }

  const closedAt = new Date().toISOString()
  const openedDate = new Date(row.day_opened_at)
  const dayStart = warsawMidnight(openedDate).toISOString()
  const dayEnd = midnightAfter(openedDate).toISOString()
  // If the same calendar day was re-opened after an earlier close, merge into the single report for that day.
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
  if (!summary) return { ok: false, status: 503, error: 'Nie udało się zamknąć dnia.' }

  const { data: claimed } = await admin
    .from('restaurant_settings')
    .update({ day_open: false, day_closed_at: closedAt, day_auto_closed: false, ordering_override_until: null, updated_at: closedAt })
    .eq('id', 1)
    .eq('day_open', true)
    .eq('day_opened_at', row.day_opened_at)
    .select('id')
  if (!claimed?.length) return { ok: false, status: 409, error: 'Dzień został już zamknięty.' }
  revalidateTag(PUBLIC_SETTINGS_TAG, { expire: 0 })

  // Leave finalized_at null so orders settled or cancelled later the same evening (up to 23:59:59) append to this day.
  const { error: reportError } = existing
    ? await admin.from('day_reports').update({ closed_at: closedAt, finalized_at: null, closed_by: userId, summary }).eq('id', existing.id)
    : await admin.from('day_reports').insert({ opened_at: reportOpenedAt, closed_at: closedAt, finalized_at: null, closed_by: userId, summary })
  if (reportError) return { ok: false, status: 503, error: 'Nie udało się zamknąć dnia.' }
  return { ok: true, closedAt }
}
