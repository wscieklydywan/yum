import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'
import type { ChristmasAdminData } from '@/lib/christmas-admin'
import type { AdventStats } from '@/app/api/workshop/advent/route'

type EconomicsRpc = {
  starts_at: string
  ends_at: string
  period_end: string
  star_value: number
  food_cost_percent: number
  stars: { advent: number; challenge: number; game: number; granted: number; used: number; used_payment: number; used_other: number; outstanding: number; holders: number }
  coupons: { issued: number; used: number; waiting: number; used_menu_value: number; discount_used: number; by_source: Record<string, number> }
  participants: { people: number; orders: number; revenue: number; before_orders: number; before_revenue: number; new_customers: number }
  links: { links: number; visits: number; orders: number; revenue: number; outsider_orders: number; outsider_revenue: number }
}

export type WinnerSummaryItem = {
  game: 'stack' | 'gift'
  place: number
  name: string
  score: number
  prize: string
  stars: number
  code: string | null
  status: 'redeemed' | 'pending' | 'expired' | 'stars_credited'
  redeemedAt: string | null
  emailedAt: string | null
}

export async function GET() {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response

  const admin = createAdminClient()
  const [econRes, adminStatsRes, adventStatsRes, adventSettingsRes, winnersRes] = await Promise.all([
    admin.rpc('christmas_economics'),
    admin.rpc('christmas_admin_stats'),
    admin.rpc('advent_stats'),
    admin.from('advent_settings').select('days').eq('id', 1).maybeSingle(),
    admin
      .from('christmas_winners')
      .select('game, place, score, prize, stars, code, expires_at, emailed_at, profiles(full_name)')
      .order('game', { ascending: false })
      .order('place', { ascending: true }),
  ])

  if (econRes.error || !econRes.data) {
    console.error('Christmas economics failed', econRes.error)
    return NextResponse.json({ error: 'Nie udało się wczytać rozliczenia kampanii.' }, { status: 503 })
  }

  const economics = econRes.data as EconomicsRpc
  const adminStats = (adminStatsRes.data ?? null) as ChristmasAdminData['stats'] | null
  const adventStats = (adventStatsRes.data ?? null) as AdventStats | null
  const winnerRows = (winnersRes.data ?? []) as Array<{
    game: 'stack' | 'gift'
    place: number
    score: number
    prize: string
    stars: number
    code: string | null
    expires_at: string | null
    emailed_at: string | null
    profiles: { full_name?: string | null } | { full_name?: string | null }[] | null
  }>

  const winnerCodes = winnerRows.map((row) => row.code).filter((c): c is string => Boolean(c))
  const [usedRes, pendingRes] = winnerCodes.length
    ? await Promise.all([
        admin.from('coupon_uses').select('code, used_at').in('code', winnerCodes),
        admin.from('reward_redemptions').select('code, expires_at').in('code', winnerCodes),
      ])
    : [{ data: [] }, { data: [] }]

  const usedMap = new Map<string, string | null>((usedRes.data ?? []).map((row) => [String(row.code), (row.used_at as string | null) ?? null]))
  const pendingMap = new Map<string, string | null>((pendingRes.data ?? []).map((row) => [String(row.code), (row.expires_at as string | null) ?? null]))
  const nowMs = Date.now()

  const winners: WinnerSummaryItem[] = winnerRows.map((row) => {
    const profileRaw = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles
    const name = profileRaw?.full_name?.trim() || 'Gracz'
    const code = row.code ? String(row.code) : null
    let status: WinnerSummaryItem['status'] = 'stars_credited'
    let redeemedAt: string | null = null

    if (code) {
      if (usedMap.has(code)) {
        status = 'redeemed'
        redeemedAt = usedMap.get(code) ?? null
      } else if (pendingMap.has(code)) {
        const exp = pendingMap.get(code) ?? row.expires_at
        status = !exp || new Date(exp).getTime() > nowMs ? 'pending' : 'expired'
      } else {
        status = 'expired'
      }
    }

    return {
      game: row.game,
      place: Number(row.place),
      name,
      score: Number(row.score),
      prize: String(row.prize),
      stars: Number(row.stars),
      code,
      status,
      redeemedAt,
      emailedAt: row.emailed_at ? String(row.emailed_at) : null,
    }
  })

  const stackGames = Number(adminStats?.games ?? 0)
  const giftGames = Number(adminStats?.gift?.games ?? 0)
  const adventDays = Number(adventSettingsRes.data?.days ?? 24)
  const perDayRaw = adventStats?.per_day ?? {}
  const perDay = Array.from({ length: adventDays }, (_, i) => {
    const day = i + 1
    return { day, opens: Number(perDayRaw[String(day)] ?? 0) }
  })
  const adventCouponsUsed = Math.max(Number(adventStats?.coupons_used ?? 0), Number(economics.coupons?.by_source?.advent ?? 0))

  return NextResponse.json(
    {
      ...economics,
      games: {
        stackGames,
        stackPlayers: Number(adminStats?.players ?? 0),
        stackTopScore: Number(adminStats?.top_score ?? 0),
        giftGames,
        giftPlayers: Number(adminStats?.gift?.players ?? 0),
        giftTopScore: Number(adminStats?.gift?.top_score ?? 0),
        totalGames: stackGames + giftGames,
        bothPlayers: Number(adminStats?.both_games_players ?? 0),
        clubMembers: Number(adminStats?.club_members ?? 0),
      },
      advent: {
        opens: Number(adventStats?.opens ?? 0),
        players: Number(adventStats?.players ?? 0),
        stars: Number(adventStats?.stars ?? 0),
        couponsIssued: Number(adventStats?.coupons ?? 0),
        couponsUsed: adventCouponsUsed,
        days: adventDays,
        activeDays: perDay.filter((d) => d.opens > 0).length,
        perDay,
      },
      winners,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
