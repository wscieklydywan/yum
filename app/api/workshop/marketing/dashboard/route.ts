import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'
import { TIER_SETTINGS_COLUMNS, tierSettingsFromRow } from '@/lib/club-tiers-server'
import { buildTiers } from '@/lib/loyalty'
import { describeStarRate } from '@/lib/loyalty-rate'
import { HOME_SLIDE_IDS } from '@/lib/home-slides'
import { unstable_cache } from 'next/cache'
import { loadMarketingKpis } from '@/lib/marketing-kpis-server'
import { ANALYTICS_TAG } from '@/lib/analytics-server'
import { marketingVersion, notModified, versionedJson, versionEtag, warsawHour } from '@/lib/marketing-version-server'
import { computePromotionPerformance } from '@/lib/promotion-performance-server'
import type { DashboardAlert, MarketingDashboard, ScheduleItem } from '@/lib/marketing-dashboard'

const DAY = 86_400_000
const warsawDay = (value: Date | string) => new Date(value).toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })
const shortDate = (value: string) => new Date(value).toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit', timeZone: 'Europe/Warsaw' })

const money = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' })
/** A freshly added promotion gets a few days before "nobody uses it" counts as a problem. */
const UNUSED_GRACE_DAYS = 5

type ActivePromo = { id: string; title: string; created_at: string | null }

/** Alerts for switched-on promotions that lose money, probably don't pay off, or that nobody uses. */
async function promotionAlerts(admin: ReturnType<typeof createAdminClient>, active: ActivePromo[], now: Date): Promise<DashboardAlert[]> {
  if (!active.length) return []
  try {
    const performance = await computePromotionPerformance(admin, 30)
    const regular = performance.totals.profitPerOrderWithout
    const activeIds = new Map(active.map((p) => [p.id, p]))
    const alerts: DashboardAlert[] = []
    for (const r of performance.promotions) {
      const promo = activeIds.get(r.id)
      if (!promo) continue
      if (r.verdict === 'loss') {
        alerts.push({ id: `promo-loss-${r.id}`, tone: 'danger', title: `„${r.title}” dokłada do zamówień`, detail: `Po surowcach ${money.format(r.profitPerOrder ?? 0)} na zamówieniu · ${r.orders} zam. w 30 dni — zmień rabat lub wyłącz`, target: 'promotions' })
      } else if (r.verdict === 'hurts' && r.comparison) {
        const lost = r.comparison.baseline.profit - r.comparison.actual.profit
        alerts.push({ id: `promo-hurts-${r.id}`, tone: 'danger', title: `„${r.title}” się nie opłaca`, detail: `W dni promocji lokal zarobił o ${money.format(lost)} mniej niż w zwykłe takie same dni (${r.comparison.actual.orders} vs ${r.comparison.baseline.orders} zam.) — zmień lub wyłącz`, target: 'promotions' })
      } else if (r.verdict === 'no_effect' && r.comparison) {
        alerts.push({ id: `promo-noeffect-${r.id}`, tone: 'warning', title: `„${r.title}” nie daje efektu`, detail: `Oddany rabat ${money.format(r.discount)}, a zarobek lokalu w dni promocji jak zwykle (${r.comparison.actual.orders} vs ${r.comparison.baseline.orders} zam.)`, target: 'promotions' })
      } else if (r.verdict === 'unlikely') {
        alerts.push({ id: `promo-unlikely-${r.id}`, tone: 'warning', title: `„${r.title}” raczej się nie opłaca`, detail: `Zostaje ${money.format(r.profitPerOrder ?? 0)}/zam.${regular !== null ? ` (zwykłe ${money.format(regular)})` : ''} — rabat musiałby ściągnąć ${Math.round(r.breakEvenShare ?? 0)}% nowych zamówień`, target: 'promotions' })
      } else if (r.verdict === 'unused' && promo.created_at && now.getTime() - new Date(promo.created_at).getTime() > UNUSED_GRACE_DAYS * DAY) {
        alerts.push({ id: `promo-unused-${r.id}`, tone: 'info', title: `Nikt nie korzysta z „${r.title}”`, detail: 'Włączona, ale 0 zamówień w 30 dni — sprawdź dni, godziny i produkty', target: 'promotions' })
      }
    }
    return alerts
  } catch (error) {
    console.error('[marketing-dashboard] promotion alerts', error)
    return []
  }
}

export async function GET(request: Request) {
  const [auth, versionResult] = await Promise.all([
    authorizeRoles(MANAGER_ROLES),
    marketingVersion(createAdminClient()).then((value) => ({ value }), (error: unknown) => ({ error })),
  ])
  if ('response' in auth) return auth.response

  try {
    if ('error' in versionResult) throw versionResult.error
    const version = versionResult.value
    const hour = warsawHour()
    const etag = versionEtag('dashboard', version, hour)
    return notModified(request, etag) ?? versionedJson(await cachedDashboard(version, hour), etag)
  } catch (error) {
    console.error('[marketing-dashboard]', error)
    return NextResponse.json({ error: 'Nie udało się wczytać pulpitu marketingu.' }, { status: 500 })
  }
}

/**
 * Computed once per data version. The Warsaw hour is in the key because alerts and the schedule depend on the
 * clock (codes expiring, events starting or ending) even when no data changes.
 */
const cachedDashboard = unstable_cache(
  async (_version: number, _hour: string) => computeDashboard(),
  ['marketing-dashboard'],
  { tags: [ANALYTICS_TAG] },
)

async function computeDashboard(): Promise<MarketingDashboard> {
  const admin = createAdminClient()
  const now = new Date()
  const today = warsawDay(now)
  const soon = new Date(now.getTime() + 14 * DAY).toISOString()

  // Config tables only (a handful of rows each); every heavy aggregate lives in the marketing_kpis SQL function.
  const pendingCount = (rpc: string) => admin.rpc(rpc).then(
    ({ data, error }) => (error || !Array.isArray(data) ? 0 : (data as { status?: string }[]).filter((row) => row.status === 'pending').length),
    () => 0,
  )
  const [sharesPending, googlePending] = await Promise.all([pendingCount('christmas_share_review_list'), pendingCount('christmas_google_review_list')])

  const [settings, promotions, codes, prizes, rewards, advent, slides, recovery] = await Promise.all([
    admin.from('restaurant_settings').select(`loyalty_points, loyalty_spend, wheel_enabled, wheel_monthly_budget, ${TIER_SETTINGS_COLUMNS}`).eq('id', 1).single(),
    admin.from('promotions').select('id, title, active, valid_from, valid_to, discount_percent, created_at').eq('active', true),
    admin.from('promo_codes').select('id, code, active, expires_at, max_uses, uses_count').eq('active', true),
    admin.from('wheel_prizes').select('id', { count: 'exact', head: true }).eq('active', true),
    admin.from('loyalty_rewards').select('key', { count: 'exact', head: true }).eq('active', true),
    admin.from('advent_settings').select('mode, starts_on, days').eq('id', 1).maybeSingle(),
    admin.from('home_slides_settings').select('hidden_slides, burger_week_enabled, burger_week_until').eq('id', 1).maybeSingle(),
    admin.from('points_recovery_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
  ])

  const s = settings.data as Record<string, unknown> | null
  const budgetLimit = !s || s.wheel_monthly_budget === null ? null : Number(s.wheel_monthly_budget)
  const monthStart = new Date(`${today.slice(0, 7)}-01T00:00:00+01:00`).toISOString()
  const activeSince = new Date(now.getTime() - 30 * DAY).toISOString()
  const installCount = (build: (q: ReturnType<typeof installsQuery>) => ReturnType<typeof installsQuery>) => build(installsQuery()).then((r) => r.count ?? 0)
  function installsQuery() { return admin.from('app_installs').select('device_id', { count: 'exact', head: true }) }
  const [{ kpi, error: kpiError }, installsTotal, installsMonth, installsActive, installsIos, installsAndroid, pushDevices] = await Promise.all([
    loadMarketingKpis(admin, budgetLimit),
    installCount((q) => q),
    installCount((q) => q.gte('created_at', monthStart)),
    installCount((q) => q.gte('last_seen_at', activeSince)),
    installCount((q) => q.eq('platform', 'ios')),
    installCount((q) => q.eq('platform', 'android')),
    admin.from('public_push_subscriptions').select('endpoint', { count: 'exact', head: true }).then((r) => r.count ?? 0),
  ])

  const failed = [settings, promotions, codes].find((result) => result.error)?.error ?? kpiError
  if (failed || !s || !kpi) throw failed ?? new Error('marketing dashboard data missing')

  const promoRows = promotions.data ?? []
  const runningPromos = promoRows.filter((p) => (!p.valid_from || p.valid_from <= today) && (!p.valid_to || p.valid_to >= today))
  const liveCodes = (codes.data ?? []).filter((c) => (!c.expires_at || c.expires_at > now.toISOString()) && (!c.max_uses || c.uses_count < c.max_uses))
  const nowIso = now.toISOString()
  const hidden: string[] = slides.data?.hidden_slides ?? []
  const monthCost = kpi.rewardCost.value
  const { lifecycle } = kpi
  const recoveryCount = recovery.count ?? 0

  const alerts: DashboardAlert[] = []
  const reviewsPending = sharesPending + googlePending
  if (reviewsPending > 0) {
    const parts = [sharesPending ? `${sharesPending} ${sharesPending === 1 ? 'post na FB' : 'posty na FB'}` : '', googlePending ? `${googlePending} ${googlePending === 1 ? 'opinia Google' : 'opinie Google'}` : ''].filter(Boolean)
    alerts.push({ id: 'reviews', tone: 'danger', title: 'Zgłoszenia z wyzwań do sprawdzenia', detail: `${parts.join(' · ')} — zatwierdź lub odrzuć`, target: 'club-engagement' })
  }
  if (recoveryCount > 0) alerts.push({ id: 'recovery', tone: 'danger', title: 'Prośby o stare punkty', detail: `${recoveryCount} ${recoveryCount === 1 ? 'czeka' : 'czekają'} na decyzję`, target: 'club-recovery' })
  if (budgetLimit !== null && budgetLimit > 0 && monthCost >= budgetLimit * 0.8) alerts.push({ id: 'budget', tone: monthCost >= budgetLimit ? 'danger' : 'warning', title: monthCost >= budgetLimit ? 'Budżet koła wyczerpany' : 'Budżet koła na wyczerpaniu', detail: `${Math.round((monthCost / budgetLimit) * 100)}% miesięcznego limitu`, target: 'overview-budget' })
  if (lifecycle.atRisk >= Math.max(5, lifecycle.total * 0.1)) alerts.push({ id: 'at-risk', tone: 'warning', title: `${lifecycle.atRisk} klientów przestało wracać`, detail: 'Ostatnio byli 31–90 dni temu — wyślij im kod powrotny', target: 'codes' })
  if (slides.data?.burger_week_enabled && slides.data.burger_week_until && slides.data.burger_week_until < today) alerts.push({ id: 'burger', tone: 'warning', title: 'Burger tygodnia wygasł', detail: 'Ustaw nowy burger lub wyłącz slajd', target: 'home-slides' })
  if (runningPromos.length === 0 && liveCodes.length === 0) alerts.push({ id: 'no-promos', tone: 'info', title: 'Brak aktywnych promocji', detail: 'Klienci nie widzą teraz żadnej oferty', target: 'promotions' })
  alerts.push(...(await promotionAlerts(admin, promoRows, now)))
  if (!s.wheel_enabled) alerts.push({ id: 'wheel', tone: 'info', title: 'Koło fortuny wyłączone', detail: 'Klienci nie mogą teraz kręcić', target: 'wheel' })
  if (advent.data?.mode !== 'live' && advent.data?.starts_on && new Date(advent.data.starts_on) > now && new Date(advent.data.starts_on).getTime() - now.getTime() < 21 * DAY) alerts.push({ id: 'advent', tone: 'info', title: 'Zbliża się kalendarz adwentowy', detail: `Start ${shortDate(advent.data.starts_on)} — uzupełnij dni`, target: 'christmas-economics' })

  const schedule: ScheduleItem[] = []
  for (const p of promoRows) {
    if (p.valid_from && p.valid_from > today) schedule.push({ id: `p-start-${p.id}`, date: p.valid_from, kind: 'promo', title: p.title, detail: 'Start promocji', target: 'promotions' })
    if (p.valid_to && p.valid_to >= today) schedule.push({ id: `p-end-${p.id}`, date: p.valid_to, kind: 'promo', title: p.title, detail: 'Koniec promocji', target: 'promotions' })
  }
  for (const c of liveCodes) if (c.expires_at && c.expires_at < soon) schedule.push({ id: `c-${c.id}`, date: c.expires_at, kind: 'code', title: c.code, detail: 'Kod wygasa', target: 'codes' })
  if (advent.data && advent.data.mode !== 'off' && advent.data.starts_on >= today) schedule.push({ id: 'advent', date: advent.data.starts_on, kind: 'event', title: 'Kalendarz adwentowy', detail: `Start · ${advent.data.days} dni`, target: 'christmas-economics' })
  if (slides.data?.burger_week_enabled && slides.data.burger_week_until && slides.data.burger_week_until >= today) schedule.push({ id: 'burger', date: slides.data.burger_week_until, kind: 'content', title: 'Burger tygodnia', detail: 'Koniec wyróżnienia', target: 'home-slides' })
  schedule.sort((a, b) => a.date.localeCompare(b.date))

  const body: MarketingDashboard = {
    generatedAt: nowIso,
    kpi,
    programs: {
      club: { rate: describeStarRate({ points: Number(s.loyalty_points ?? 1), spend: Number(s.loyalty_spend ?? 10) }), tiers: buildTiers(tierSettingsFromRow(s)).length, rewards: rewards.count ?? 0, members: lifecycle.total },
      customers: { total: lifecycle.total, newMembers: kpi.activeCustomers.newMembers, pendingRecovery: recoveryCount },
      promos: { active: runningPromos.length, codes: liveCodes.length, maxDiscount: Math.max(0, ...runningPromos.map((p) => Number(p.discount_percent ?? 0))) },
      games: { wheelEnabled: Boolean(s.wheel_enabled), wheelPrizes: prizes.count ?? 0, advent: advent.data?.mode ?? 'off', adventStarts: advent.data?.starts_on ?? '' },
      content: { visibleSlides: HOME_SLIDE_IDS.filter((id) => !hidden.includes(id)).length, totalSlides: HOME_SLIDE_IDS.length, burgerWeek: Boolean(slides.data?.burger_week_enabled), burgerWeekUntil: slides.data?.burger_week_until ?? null },
    },
    installs: { total: installsTotal, month: installsMonth, active30: installsActive, ios: installsIos, android: installsAndroid, pushDevices },
    budget: { limit: budgetLimit, spent: monthCost },
    alerts,
    schedule: schedule.slice(0, 5),
  }
  return body
}
