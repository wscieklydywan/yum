import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { midnightAfter } from './business-day'
import { formatOrderNumber } from './order-number'
import type { ScheduledDayBucket, ScheduledRevenueSummary } from './day-report-types'

const round = (value: number) => Math.round(value * 100) / 100
const dayKey = (date: Date | string) => new Date(date).toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })
const timeLabel = (iso: string) =>
  new Date(iso).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' })

/**
 * Loads future unpaid orders and not-yet-sent catering reservations grouped by Warsaw calendar day.
 * Never double-counts: catering sent to the board has order_id set, and paid orders already count in realized turnover.
 */
export async function loadScheduledRevenue(admin: SupabaseClient, now = new Date()): Promise<ScheduledRevenueSummary> {
  const tomorrowStart = midnightAfter(now)
  const tomorrowKey = dayKey(tomorrowStart)

  const [{ data: orders }, { data: catering }] = await Promise.all([
    admin
      .from('orders')
      .select('id, number, total, scheduled_for, type, catering_reservation_id, note, customer')
      .in('status', ['new', 'preparing', 'ready'])
      .is('paid_at', null)
      .gte('scheduled_for', tomorrowStart.toISOString())
      .order('scheduled_for', { ascending: true })
      .limit(200),
    admin
      .from('catering_reservations')
      .select('id, reference, package_name, quantity, total_price, event_date, time_slot, status')
      .in('status', ['new', 'confirmed'])
      .is('order_id', null)
      .gte('event_date', tomorrowKey)
      .order('event_date', { ascending: true })
      .limit(200),
  ])

  const buckets = new Map<string, ScheduledDayBucket>()
  const ensure = (day: string) => {
    const existing = buckets.get(day)
    if (existing) return existing
    const fresh: ScheduledDayBucket = { day, total: 0, ordersCount: 0, cateringCount: 0, items: [] }
    buckets.set(day, fresh)
    return fresh
  }

  for (const row of orders ?? []) {
    if (!row.scheduled_for) continue
    const day = dayKey(row.scheduled_for)
    const amount = Number(row.total ?? 0)
    const isCatering = Boolean(row.catering_reservation_id || /^Katering YUM-/i.test(String(row.note ?? '')))
    const bucket = ensure(day)
    bucket.total = round(bucket.total + amount)
    if (isCatering) bucket.cateringCount += 1
    else bucket.ordersCount += 1
    bucket.items.push({
      id: `ord-${row.id}`,
      label: `${isCatering ? 'Katering' : row.type} ${formatOrderNumber(row.number)}`,
      kind: isCatering ? 'catering' : 'order',
      amount: round(amount),
      time: timeLabel(row.scheduled_for),
    })
  }

  for (const row of catering ?? []) {
    const day = String(row.event_date)
    const amount = Number(row.total_price ?? 0)
    const bucket = ensure(day)
    bucket.total = round(bucket.total + amount)
    bucket.cateringCount += 1
    bucket.items.push({
      id: `cat-${row.id}`,
      label: `${row.package_name} × ${row.quantity} (${row.reference})`,
      kind: 'catering',
      amount: round(amount),
      time: String(row.time_slot ?? ''),
    })
  }

  const byDay = [...buckets.values()].sort((a, b) => a.day.localeCompare(b.day))
  const tomorrow = byDay.find((b) => b.day === tomorrowKey)
  return {
    tomorrowKey,
    tomorrowTotal: tomorrow ? tomorrow.total : 0,
    tomorrowCount: tomorrow ? tomorrow.ordersCount + tomorrow.cateringCount : 0,
    total: round(byDay.reduce((sum, b) => sum + b.total, 0)),
    totalCount: byDay.reduce((sum, b) => sum + b.ordersCount + b.cateringCount, 0),
    byDay,
  }
}
