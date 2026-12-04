import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'
import { TIER_SETTINGS_COLUMNS, tierSettingsFromRow } from '@/lib/club-tiers-server'
import { buildTiers } from '@/lib/loyalty'
import { unstable_cache } from 'next/cache'
import { loadMarketingKpis, wheelPrizeCosts } from '@/lib/marketing-kpis-server'
import { ANALYTICS_TAG } from '@/lib/analytics-server'
import { marketingVersion, notModified, versionedJson, versionEtag, warsawDate } from '@/lib/marketing-version-server'
import type { ActivityDay, MarketingStats, WeekStat } from '@/lib/marketing-dashboard'
import { isFullMonth, parseRange, rangeBounds, type DateRange } from '@/lib/marketing-range'

const round2 = (value: number) => Math.round(value * 100) / 100

type RawWeek = {
  from: string; to: string; orders: number; revenue: number; clubOrders: number
  discounts: number; rewards: number; customers: number; newMembers: number; wheelSpins: Record<string, number>
}

type RawStats = {
  activity: ActivityDay[]
  weeks: RawWeek[]
  tiers: { gold: number; silver: number; fan: number; balance: number }
  stars: { earned: number; redeemed: number }
  claimedRewards: number
  claimedCodes: number
  topRewards: MarketingStats['topRewards']
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const range = parseRange(params.get('from'), params.get('to'))
  const [auth, versionResult] = await Promise.all([
    authorizeRoles(MANAGER_ROLES),
    marketingVersion(createAdminClient()).then((value) => ({ value }), (error: unknown) => ({ error })),
  ])
  if ('response' in auth) return auth.response
  if (!range) return NextResponse.json({ error: 'Nieprawidłowy zakres dat (maks. 366 dni).' }, { status: 400 })

  try {
    if ('error' in versionResult) throw versionResult.error
    const version = versionResult.value
    const day = warsawDate()
    const etag = versionEtag('stats', version, day, range.from, range.to)
    return notModified(request, etag) ?? versionedJson(await cachedStats(range.from, range.to, version, day), etag)
  } catch (error) {
    console.error('[marketing-stats]', error)
    return NextResponse.json({ error: 'Nie udało się wczytać statystyk.' }, { status: 500 })
  }
}

/**
 * Computed once per data version: any write to a table the stats read bumps `marketing_version`, so revisiting
 * the panel costs one tiny query (and a 304 with no body). The Warsaw date is in the key because open-ended
 * windows like "this month so far" move at midnight even without new data.
 */
const cachedStats = unstable_cache(
  async (from: string, to: string, _version: number, _day: string) => computeStats({ from, to }),
  ['marketing-stats'],
  { tags: [ANALYTICS_TAG] },
)

async function computeStats(range: DateRange): Promise<MarketingStats> {
  const admin = createAdminClient()
  const [settings, rewards] = await Promise.all([
    admin.from('restaurant_settings').select(`wheel_monthly_budget, ${TIER_SETTINGS_COLUMNS}`).eq('id', 1).single(),
    admin.from('loyalty_rewards').select('cost, menu_value').eq('active', true),
  ])
  const s = settings.data as Record<string, unknown> | null
  if (settings.error || !s) throw settings.error ?? new Error('restaurant_settings missing')

  const tierList = buildTiers(tierSettingsFromRow(s))
  const silverMin = tierList[1]?.min ?? Number.MAX_SAFE_INTEGER
  const goldMin = tierList[2]?.min ?? Number.MAX_SAFE_INTEGER
  const budgetLimit = s.wheel_monthly_budget === null ? null : Number(s.wheel_monthly_budget)

  const bounds = rangeBounds(range)
  const [kpiResult, statsResult, prizeCosts, starsPayments] = await Promise.all([
    loadMarketingKpis(admin, budgetLimit, bounds),
    admin.rpc('marketing_stats_range', { p_silver: silverMin, p_gold: goldMin, p_from: bounds.from.toISOString(), p_to: bounds.to.toISOString() }),
    wheelPrizeCosts(admin),
    loadStarsPayments(admin, bounds.from.toISOString(), bounds.to.toISOString()),
  ])
  if (!kpiResult.kpi || statsResult.error || !statsResult.data) throw kpiResult.error ?? statsResult.error ?? new Error('marketing_stats_range empty')
  const weeks: WeekStat[] = ((statsResult.data as RawStats).weeks ?? []).map((w) => {
    const wheel = Object.entries(w.wheelSpins ?? {}).reduce((acc, [id, n]) => acc + (prizeCosts?.get(id) ?? 0) * Number(n), 0)
    const revenue = Number(w.revenue)
    return {
      from: w.from,
      to: w.to,
      orders: w.orders,
      revenue: round2(revenue),
      clubOrders: w.clubOrders,
      avgBasket: w.orders ? round2(revenue / w.orders) : 0,
      customers: w.customers,
      newMembers: w.newMembers,
      cost: round2(Number(w.discounts) + Number(w.rewards) + wheel),
    }
  })

  const raw = statsResult.data as RawStats
  const total = kpiResult.kpi.lifecycle.total
  const pct = (value: number) => (total ? Math.round((value / total) * 100) : 0)
  const rewardRows = rewards.data ?? []
  const costSum = rewardRows.reduce((acc, row) => acc + Number(row.cost ?? 0), 0)
  const menuValuePerStar = costSum > 0 ? rewardRows.reduce((acc, row) => acc + Number(row.menu_value ?? 0), 0) / costSum : null
  const balance = Number(raw.tiers.balance)
  const counts = [raw.tiers.gold, raw.tiers.silver, raw.tiers.fan]

  const body: MarketingStats = {
    generatedAt: new Date().toISOString(),
    range: {
      ...range,
      lastDay: bounds.lastDay,
      previousKind: bounds.previousKind,
      previousFrom: bounds.previousFrom.toISOString(),
      previousTo: bounds.previousTo.toISOString(),
      fullMonth: bounds.previousKind === 'month' && isFullMonth(range),
    },
    kpi: kpiResult.kpi,
    activity: raw.activity.map((day) => ({ ...day, revenue: round2(Number(day.revenue)) })),
    weeks,
    tiers: [...tierList].reverse().map((tier, index) => ({ name: tier.name, count: counts[index] ?? 0, percent: pct(counts[index] ?? 0) })),
    stars: {
      earned: Number(raw.stars.earned),
      redeemed: Number(raw.stars.redeemed) + starsPayments.points,
      redemptionRate: raw.stars.earned ? Math.round(((Number(raw.stars.redeemed) + starsPayments.points) / Number(raw.stars.earned)) * 100) : 0,
      paid: starsPayments.points,
      paidValue: starsPayments.value,
      paidOrders: starsPayments.orders,
      balance,
      balanceValue: menuValuePerStar === null ? null : Math.round(balance * menuValuePerStar * 100) / 100,
      claimedRewards: raw.claimedRewards,
      claimedCodes: raw.claimedCodes,
    },
    topRewards: raw.topRewards,
    budget: { limit: budgetLimit, spent: kpiResult.kpi.rewardCost.value },
  }
  return body
}

/** Stars spent as payment on orders that were not cancelled (cancelling gives the Stars back). */
async function loadStarsPayments(admin: ReturnType<typeof createAdminClient>, from: string, to: string) {
  const { data, error } = await admin.rpc('marketing_stars_payments', { p_from: from, p_to: to }).maybeSingle()
  if (error) console.error('[marketing-stats] stars payments', error)
  const row = (data ?? {}) as { points?: number | string; value?: number | string; orders?: number | string }
  return { points: Number(row.points ?? 0), value: round2(Number(row.value ?? 0)), orders: Number(row.orders ?? 0) }
}
