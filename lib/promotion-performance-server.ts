import 'server-only'
import { unstable_cache } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/server'
import { ANALYTICS_TAG } from '@/lib/analytics-server'
import {
  BASELINE_WEEKS, MIN_BASELINE_DAYS, MIN_DAY_ORDERS, MIN_MATURED_FOR_VALUE, RETURN_DAYS, SHORT_DAY_SHARE, TREND_LIMIT, TREND_RADIUS,
  judgePromotion, type DayTotals, type PromotionComparison, type PromotionPerformance, type PromotionResult, type PromotionRetention,
} from '@/lib/promotion-performance'
import { isAtypicalDate } from '@/lib/atypical-days'

type Admin = ReturnType<typeof createAdminClient>
type BreakdownEntry = { kind?: string; label?: string; amount?: number; promotionId?: string }
type OrderRow = { id: string; created_at: string; net: number; cogs: number; promos: BreakdownEntry[]; customer_id: string | null; phone: string | null }

const DAY = 86_400_000
const round = (value: number) => Math.round(value * 100) / 100
const EMPTY = (): DayTotals => ({ orders: 0, revenue: 0, profit: 0, newCustomers: 0 })

/** One slim row per handed-off order with net and raw-material cost priced in Postgres (same rules as analytics_report). */
async function loadOrders(admin: Admin, from: string, to: string) {
  const { data, error } = await admin.rpc('promotion_order_points', { p_from: from, p_to: to })
  if (error) throw error
  return ((data ?? []) as OrderRow[]).map((row) => ({ ...row, net: Number(row.net), cogs: Number(row.cogs) }))
}

const phoneKey = (phone: string | null) => {
  const digits = (phone ?? '').replace(/\D/g, '')
  return digits.length >= 9 ? digits.slice(-9) : null
}
const customerKey = (o: { customer_id: string | null; phone: string | null }) => o.customer_id ? `c:${o.customer_id}` : phoneKey(o.phone) ? `p:${phoneKey(o.phone)}` : null

/** Ids of customers' first-ever non-cancelled orders placed since `from` – resolved in Postgres, not by paging the history. */
async function firstOrderIds(admin: Admin, from: string) {
  const { data, error } = await admin.rpc('first_order_ids', { p_from: from })
  if (error) throw error
  return new Set(((data ?? []) as { id: string }[]).map((row) => row.id))
}

const warsaw = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
/** "2026-11-21 14:05" in restaurant time → [date, "14:05"]. */
function localParts(iso: string): [string, string] {
  const [date, time] = warsaw.format(new Date(iso)).split(' ')
  return [date, time]
}
const shiftDate = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY).toISOString().slice(0, 10)
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}
const inWindow = (time: string, start: string | null, end: string | null) => {
  if (!start || !end) return true
  const s = start.slice(0, 5)
  const e = end.slice(0, 5)
  return s <= e ? time >= s && time < e : time >= s || time < e
}

type Point = { id: string; at: number; date: string; time: string; net: number; profit: number; promoIds: Set<string>; key: string | null; isFirst: boolean }
type PromoMeta = { id: string; title: string; kind: string | null; start_time: string | null; end_time: string | null }
type Context = { byDate: Map<string, Point[]>; dayCounts: Map<string, number>; currentFrom: string; today: string; titles: Map<string, string>; customerValue: number | null }

/**
 * Restaurant-wide result on promo days vs what a normal day would have brought:
 *  1. the median of the same weekday in the previous weeks (holidays, short days and other days with this promo left out),
 *  2. corrected by the trend – how the surrounding days without the promotion did against their own usual level,
 *  3. plus the expected later profit of the extra first-time customers the promotion brought in.
 */
function compareWithNormalDays(promo: PromoMeta, ctx: Context): PromotionComparison | null {
  if (promo.kind === 'next_order' || promo.kind === 'order_coupon') return null
  const cache = new Map<string, DayTotals>()
  const windowed = (date: string) => {
    const hit = cache.get(date)
    if (hit) return hit
    const t = EMPTY()
    for (const p of ctx.byDate.get(date) ?? []) {
      if (!inWindow(p.time, promo.start_time, promo.end_time)) continue
      t.orders++; t.revenue += p.net; t.profit += p.profit
      if (p.isFirst) t.newCustomers++
    }
    cache.set(date, t)
    return t
  }
  const promoDays = new Set<string>()
  for (const [date, list] of ctx.byDate) if (list.some((p) => p.promoIds.has(promo.id))) promoDays.add(date)
  const usable = (d: string) => !promoDays.has(d) && !isAtypicalDate(d) && (ctx.dayCounts.get(d) ?? 0) >= MIN_DAY_ORDERS
  const normalCache = new Map<string, DayTotals[] | null>()
  const normalDays = (date: string) => {
    if (normalCache.has(date)) return normalCache.get(date)!
    const candidates = Array.from({ length: BASELINE_WEEKS }, (_, i) => shiftDate(date, -7 * (i + 1))).filter(usable)
    let result: DayTotals[] | null = null
    if (candidates.length >= MIN_BASELINE_DAYS) {
      const typical = median(candidates.map((d) => ctx.dayCounts.get(d)!))
      const kept = candidates.filter((d) => ctx.dayCounts.get(d)! >= typical * SHORT_DAY_SHARE)
      if (kept.length >= MIN_BASELINE_DAYS) result = kept.map(windowed)
    }
    normalCache.set(date, result)
    return result
  }
  const medianOf = (list: DayTotals[]): DayTotals => ({
    orders: median(list.map((n) => n.orders)), revenue: median(list.map((n) => n.revenue)),
    profit: median(list.map((n) => n.profit)), newCustomers: median(list.map((n) => n.newCustomers)),
  })
  const clamp = (actual: number, usual: number) => usual > 0 && actual >= 0 ? Math.min(Math.max(actual / usual, 1 / TREND_LIMIT), TREND_LIMIT) : 1
  /** Neighbouring days without the promotion: how far above or below their own usual level they were. */
  const trendAround = (date: string) => {
    const actual = EMPTY()
    const usual = EMPTY()
    let n = 0
    for (let off = -TREND_RADIUS; off <= TREND_RADIUS; off++) {
      const d = shiftDate(date, off)
      if (!off || d >= ctx.today || !usable(d)) continue
      const normal = normalDays(d)
      if (!normal) continue
      n++
      const a = windowed(d)
      const m = medianOf(normal)
      actual.orders += a.orders; actual.revenue += a.revenue; actual.profit += a.profit
      usual.orders += m.orders; usual.revenue += m.revenue; usual.profit += m.profit
    }
    if (n < 2) return null
    return { orders: clamp(actual.orders, usual.orders), revenue: clamp(actual.revenue, usual.revenue), profit: clamp(actual.profit, usual.profit) }
  }

  const days = [...promoDays].filter((d) => d >= ctx.currentFrom && d < ctx.today).sort()
  const used: string[] = []
  const skipped: string[] = []
  const actual = EMPTY()
  const baseline = EMPTY()
  let rawProfit = 0
  let variance = 0
  let trended = 0
  const overlap = new Set<string>()
  for (const date of days) {
    if (isAtypicalDate(date)) { skipped.push(date); continue }
    const normal = normalDays(date)
    if (!normal) continue
    used.push(date)
    const a = windowed(date)
    const m = medianOf(normal)
    const trend = trendAround(date)
    if (trend) trended++
    const f = trend ?? { orders: 1, revenue: 1, profit: 1 }
    actual.orders += a.orders; actual.revenue += a.revenue; actual.profit += a.profit; actual.newCustomers += a.newCustomers
    baseline.orders += m.orders * f.orders
    baseline.revenue += m.revenue * f.revenue
    baseline.profit += m.profit * f.profit
    baseline.newCustomers += m.newCustomers
    rawProfit += m.profit
    const mean = normal.reduce((s, n) => s + n.profit, 0) / normal.length
    const sampleVar = normal.reduce((s, n) => s + (n.profit - mean) ** 2, 0) / (normal.length - 1)
    // A new day swings like any normal day, and the median of only a few weeks is itself uncertain (≈1.57/n of the variance).
    variance += sampleVar * f.profit ** 2 * (1 + 1.57 / normal.length)
    for (const p of ctx.byDate.get(date) ?? []) {
      if (!inWindow(p.time, promo.start_time, promo.end_time)) continue
      for (const id of p.promoIds) if (id !== promo.id) overlap.add(ctx.titles.get(id) ?? id)
    }
  }
  if (!used.length) return null
  const extraCustomers = Math.round(actual.newCustomers - baseline.newCustomers)
  const fix = (t: DayTotals): DayTotals => ({ orders: Math.round(t.orders), revenue: round(t.revenue), profit: round(t.profit), newCustomers: Math.round(t.newCustomers) })
  const window = promo.start_time && promo.end_time ? `${promo.start_time.slice(0, 5)}–${promo.end_time.slice(0, 5)}` : null
  return {
    days: used, skipped, window, actual: fix(actual), baseline: fix(baseline),
    trend: trended && rawProfit > 0 ? Math.round((baseline.profit / rawProfit) * 1000) / 1000 : null,
    extraCustomers,
    laterValue: ctx.customerValue !== null ? round(extraCustomers * ctx.customerValue) : null,
    noise: round(Math.max(Math.sqrt(variance), Math.abs(baseline.profit) * 0.05)),
    overlap: [...overlap],
  }
}

/** For first-time customers whose first order is at least RETURN_DAYS old: who came back within RETURN_DAYS, and what they left after raw materials. */
function retentionStats(byKey: Map<string, Point[]>, today: string) {
  const cutoff = shiftDate(today, -RETURN_DAYS)
  const firsts: Array<{ first: Point; matured: boolean; returned: boolean; later: number }> = []
  for (const list of byKey.values()) {
    const first = list[0]
    if (!first.isFirst) continue
    const limit = first.at + RETURN_DAYS * DAY
    const next = list.filter((p) => p.at > first.at && p.at <= limit)
    firsts.push({ first, matured: first.date <= cutoff, returned: next.length > 0, later: next.reduce((s, p) => s + p.profit, 0) })
  }
  const matured = firsts.filter((f) => f.matured)
  const customerValue = matured.length >= MIN_MATURED_FOR_VALUE ? round(matured.reduce((s, f) => s + f.later, 0) / matured.length) : null
  const plain = matured.filter((f) => !f.first.promoIds.size)
  const normalRate = plain.length >= MIN_MATURED_FOR_VALUE ? Math.round((plain.filter((f) => f.returned).length / plain.length) * 1000) / 10 : null
  const forPromo = (id: string): PromotionRetention | null => {
    const mine = firsts.filter((f) => f.first.promoIds.has(id))
    if (!mine.length) return null
    const ripe = mine.filter((f) => f.matured)
    const returned = ripe.filter((f) => f.returned).length
    return { customers: mine.length, matured: ripe.length, returned, rate: ripe.length >= 5 ? Math.round((returned / ripe.length) * 1000) / 10 : null, normalRate }
  }
  return { customerValue, forPromo }
}

function promotionEntries(order: OrderRow) {
  return Array.isArray(order.promos) ? order.promos : []
}

/**
 * Cached until the data behind it changes: orders, recipes, ingredients, menu prices, food-cost % and promotions
 * all bump `analytics_version`, so a page view costs one tiny query and the full calculation runs only after a
 * real change – with the current costs, also for past orders. The Warsaw date is in the key because "yesterday"
 * and the 30-day window move at midnight even without new data.
 */
const cachedPerformance = unstable_cache(
  async (days: number, _version: number, _day: string) => computeUncached(createAdminClient(), days),
  ['promotion-performance'],
  { tags: [ANALYTICS_TAG] },
)

export async function computePromotionPerformance(admin: Admin, days: number): Promise<PromotionPerformance> {
  const { data, error } = await admin.rpc('analytics_version')
  if (error) throw error
  return cachedPerformance(days, Number(data ?? 0), localParts(new Date().toISOString())[0])
}

async function computeUncached(admin: Admin, days: number): Promise<PromotionPerformance> {
  const now = Date.now()
  const from = new Date(now - days * DAY).toISOString()
  const prevFrom = new Date(now - 2 * days * DAY).toISOString()
  const to = new Date(now).toISOString()

  const historyFrom = new Date(now - Math.max(2 * days, days + BASELINE_WEEKS * 7 + TREND_RADIUS + 1, days + RETURN_DAYS * 3) * DAY).toISOString()
  const [promotions, history, firsts] = await Promise.all([
    admin.from('promotions').select('id, title, kind, active, sort, start_time, end_time').order('sort'),
    loadOrders(admin, historyFrom, to),
    firstOrderIds(admin, historyFrom),
  ])
  if (promotions.error) throw promotions.error

  const list = promotions.data ?? []
  const byId = new Map(list.map((p) => [p.id, p]))
  const byTitle = new Map(list.map((p) => [p.title.trim().toLowerCase(), p]))
  const resolve = (entry: BreakdownEntry) => (entry.promotionId && byId.get(entry.promotionId)) || byTitle.get(String(entry.label ?? '').trim().toLowerCase())

  const byDate = new Map<string, Point[]>()
  const byKey = new Map<string, Point[]>()
  const dayCounts = new Map<string, number>()
  const pointById = new Map<string, Point>()
  for (const order of history) {
    const [date, time] = localParts(order.created_at)
    const net = order.net
    const key = customerKey(order)
    const point: Point = {
      id: order.id, at: Date.parse(order.created_at), date, time, net,
      profit: net - order.cogs,
      promoIds: new Set(promotionEntries(order).map(resolve).filter(Boolean).map((p) => p!.id)),
      key, isFirst: key !== null && firsts.has(order.id),
    }
    pointById.set(order.id, point)
    byDate.set(date, [...(byDate.get(date) ?? []), point])
    if (key) byKey.set(key, [...(byKey.get(key) ?? []), point])
    dayCounts.set(date, (dayCounts.get(date) ?? 0) + 1)
  }

  const current = history.filter((o) => o.created_at >= from)
  const previous = history.filter((o) => o.created_at >= prevFrom && o.created_at < from)

  type Acc = { orders: number; previousOrders: number; discount: number; revenue: number; profit: number; known: number; first: number }
  const acc = new Map<string, Acc>(list.map((p) => [p.id, { orders: 0, previousOrders: 0, discount: 0, revenue: 0, profit: 0, known: 0, first: 0 }]))
  let withoutCount = 0
  let withoutRevenue = 0
  let withoutProfit = 0
  const totals = { orders: current.length, discount: 0, revenue: 0, profit: 0 }

  for (const order of current) {
    const point = pointById.get(order.id)!
    const entries = promotionEntries(order)
    if (!point.promoIds.size) { withoutCount++; withoutRevenue += point.net; withoutProfit += point.profit; continue }
    for (const entry of entries) {
      const promo = resolve(entry)
      if (!promo) continue
      acc.get(promo.id)!.discount += Number(entry.amount ?? 0)
      totals.discount += Number(entry.amount ?? 0)
    }
    for (const id of point.promoIds) {
      const row = acc.get(id)!
      row.orders++
      row.revenue += point.net
      row.profit += point.profit
      if (point.key) { row.known++; if (point.isFirst) row.first++ }
    }
    totals.revenue += point.net
    totals.profit += point.profit
  }
  for (const order of previous) {
    for (const id of pointById.get(order.id)!.promoIds) acc.get(id)!.previousOrders++
  }

  const regular = withoutCount ? round(withoutProfit / withoutCount) : null
  const today = localParts(to)[0]
  const { customerValue, forPromo } = retentionStats(byKey, today)
  const ctx: Context = { byDate, dayCounts, currentFrom: localParts(from)[0], today, titles: new Map(list.map((p) => [p.id, p.title])), customerValue }

  const results: PromotionResult[] = list.map((p) => {
    const row = acc.get(p.id)!
    const margin = row.revenue > 0 ? (row.profit / row.revenue) * 100 : null
    const profitPerOrder = row.orders ? round(row.profit / row.orders) : null
    const newCustomerShare = p.kind === 'next_order' || p.kind === 'order_coupon' || row.known < 3 ? null : Math.round((row.first / row.known) * 1000) / 10
    const comparison = row.orders ? compareWithNormalDays(p as PromoMeta, ctx) : null
    const { verdict, breakEvenShare } = judgePromotion({ orders: row.orders, profitPerOrder, regular, newCustomerShare, comparison })
    return {
      id: p.id, title: p.title, kind: String(p.kind ?? 'percent'), active: Boolean(p.active),
      profitPerOrder, newCustomerShare, breakEvenShare, comparison,
      retention: p.kind === 'next_order' || p.kind === 'order_coupon' ? null : forPromo(p.id),
      orders: row.orders, previousOrders: row.previousOrders,
      discount: round(row.discount), revenue: round(row.revenue), cogs: round(row.revenue - row.profit), profit: round(row.profit),
      marginPercent: margin === null ? null : Math.round(margin * 10) / 10,
      avgBasket: row.orders ? round(row.revenue / row.orders) : null,
      share: current.length ? Math.round((row.orders / current.length) * 1000) / 10 : 0,
      verdict,
    }
  }).filter((r) => r.active || r.orders > 0 || r.previousOrders > 0)

  return {
    days,
    from,
    totals: {
      orders: totals.orders,
      avgBasketWithout: withoutCount ? round(withoutRevenue / withoutCount) : null,
      profitPerOrderWithout: regular,
      customerValue,
      discount: round(totals.discount),
      revenue: round(totals.revenue),
      profit: round(totals.profit),
    },
    promotions: results.sort((a, b) => b.orders - a.orders || Number(b.active) - Number(a.active)),
  }
}
