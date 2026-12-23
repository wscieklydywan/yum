import type { VatBreakdown } from './day-report-types'

export const ANALYTICS_KEY = '/api/workshop/analytics'
export const COSTS_KEY = '/api/workshop/costs'
export const CAMPAIGNS_KEY = '/api/workshop/campaigns'
export const FIXED_COSTS_KEY = '/api/workshop/fixed-costs'

export type FixedCostCategory = 'salaries' | 'rent' | 'utilities' | 'services' | 'other'
export type FixedCost = { id: string; name: string; category: FixedCostCategory; monthly_amount: number; active: boolean }
export const FIXED_COST_CATEGORY_LABEL: Record<FixedCostCategory, string> = {
  salaries: 'Pensje', rent: 'Czynsz', utilities: 'Prąd, gaz, woda', services: 'Usługi i abonamenty', other: 'Inne',
}

/** Average month length, so a monthly cost spread over "last N days" matches the report period. */
export const DAYS_PER_MONTH = 30.4

export function fixedCostsForPeriod(costs: FixedCost[] | undefined, days: number) {
  const monthly = (costs ?? []).filter((c) => c.active).reduce((sum, c) => sum + c.monthly_amount, 0)
  return { monthly, period: (monthly * days) / DAYS_PER_MONTH }
}

export const PERIODS = [
  { days: 7, label: '7 dni' },
  { days: 30, label: '30 dni' },
  { days: 90, label: '90 dni' },
] as const

export const ANALYTICS_PERIOD_KEY = '/api/workshop/analytics/period'

const DAY_MS = 86_400_000
const toUtc = (day: string) => Date.parse(`${day}T00:00:00Z`)
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export const warsawToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })
export const shiftDay = (day: string, by: number) => fromUtc(toUtc(day) + by * DAY_MS)
export const rangeDays = (from: string, to: string) => Math.round((toUtc(to) - toUtc(from)) / DAY_MS) + 1

/** The period of the same length that ends the day before `from`. */
export function previousRange(from: string, to: string) {
  const prevTo = shiftDay(from, -1)
  return { from: shiftDay(prevTo, -(rangeDays(from, to) - 1)), to: prevTo }
}

export type PeriodReport = Pick<AnalyticsReport, 'range' | 'summary' | 'channels' | 'products' | 'campaigns' | 'packaging' | 'discountKinds'> & {
  previous: Pick<AnalyticsReport, 'range' | 'summary'>
}

/** `?full=1`: the whole report for the range (used by the details view), plus the previous period's summary. */
export type FullPeriodReport = AnalyticsReport & PeriodReport

export const LOW_MARGIN_PERCENT = 55

export type AnalyticsSummary = {
  orders: number
  gross: number
  discounts: number
  refunds: number
  net: number
  deliveryFees: number
  vatTax?: number
  vatNet?: number
  vat?: VatBreakdown[]
  cogs: number
  adSpend: number
  avgBasket: number
  cancelled: number
  cancelledValue: number
  estimatedShare: number
  /** Orders of Yummy Club members (logged-in customers). */
  clubOrders: number
  clubNet: number
  clubDiscounts: number
  clubMembers: number
}

export type ClubLifecycle = { active: number; atRisk: number; dormant: number; newInactive: number; total: number; since: string | null }

export type AnalyticsReport = {
  generatedAt: string
  range: { fromDay: string; toDay: string; days: number }
  summary: AnalyticsSummary
  daily: Array<{ day: string; orders: number; net: number; discounts: number; cogs: number }>
  channels: Array<{ source: string; type: string; orders: number; net: number; delivery_fees?: number; turnover?: number; discounts: number; cogs: number; club_orders: number; club_net: number; club_turnover?: number }>
  products: Array<{ product_id: string | null; name: string; qty: number; revenue: number; gross: number; cogs: number; has_recipe: boolean }>
  packaging: {
    qty: number; revenue: number; cogs: number
    kinds: Array<{ kind: string; name: string; qty: number; revenue: number; cogs: number; has_cost: boolean }>
  }
  club: ClubLifecycle
  discountKinds: Array<{ kind: string; label: string; uses: number; amount: number }>
  campaigns: Array<{
    id: string; platform: Platform; name: string; utm_campaign: string; status: CampaignStatus; budget: number | null
    starts_on: string | null; ends_on: string | null; spend: number; impressions: number | null; clicks: number | null
    conversions: number | null; orders: number; revenue: number; cogs: number; new_customers: number
  }>
  utmSources: Array<{ source: string; medium: string; orders: number; revenue: number }>
  customers: {
    active: number; new: number; returning: number; repeatInPeriod: number; avgOrdersPerCustomer: number
    avgBasket: number; avgDaysBetween: number; total: number
    segments: { vip: number; regular: number; oneTime: number; atRisk: number; lost: number }
    top: Array<{ ckey: string; name: string | null; lifetime_orders: number; period_orders: number; period_net: number; lifetime_net: number; first_at: string; last_at: string }>
  }
  operations: {
    timed: number; avgPrep: number; p90Prep: number; late: number; checked: number; avgLateMinutes: number
    byType: Array<{ type: string; orders: number; avg_prep: number | null; late: number }>
    byHour: Array<{ hour: number; orders: number; avg_prep: number | null; late: number }>
    cancelReasons: Array<{ reason: string; stage: string; who: string; count: number; value: number }>
  }
}

export type Platform = 'meta' | 'google' | 'tiktok' | 'other'
export type CampaignStatus = 'planned' | 'active' | 'paused' | 'ended'

export const PLATFORM_LABEL: Record<Platform, string> = { meta: 'Meta (FB/IG)', google: 'Google Ads', tiktok: 'TikTok', other: 'Inne' }
export const STATUS_LABEL: Record<CampaignStatus, string> = { planned: 'Planowana', active: 'Aktywna', paused: 'Wstrzymana', ended: 'Zakończona' }

export const SOURCE_LABEL: Record<string, string> = {
  own: 'Kasa / lokal', yummy: 'WWW', app: 'Aplikacja', glovo: 'Glovo', pyszne: 'Pyszne.pl', ubereats: 'Uber Eats', wolt: 'Wolt', phone: 'Telefon',
}

/** Names staff use for order types. 'Stacjonarnie' is the old stored name of 'Na miejscu'. */
export const ORDER_TYPE_LABEL: Record<string, string> = { 'Na miejscu': 'Na miejscu', Stacjonarnie: 'Na miejscu', 'Odbiór osobisty': 'Na wynos', Dostawa: 'Dostawa' }
export const orderTypeLabel = (type: string) => ORDER_TYPE_LABEL[type] ?? type
export const channelLabel = (c: { source: string; type: string }) => `${SOURCE_LABEL[c.source] ?? c.source} · ${orderTypeLabel(c.type)}`

export const DISCOUNT_KIND_LABEL: Record<string, string> = {
  promotion: 'Promocja', code: 'Kod rabatowy', coupon: 'Kupon', tier: 'Rabat klubowy', points: 'Płatność Stars', employee: 'Zniżka pracownicza', manual_extra: 'Rabat ręczny', unknown: 'Bez opisu',
}

export type Ingredient = {
  id: string; name: string; kind: 'ingredient' | 'packaging'; unit: 'g' | 'ml' | 'szt'
  purchase_price: number; purchase_quantity: number; waste_percent: number; active: boolean
  bill_packaging: 'burger' | 'box' | 'wrap' | 'foil' | 'bag' | null
  }
export type RecipeLine = { id: string; product_id: string; variant_id: string | null; ingredient_id: string; quantity: number }
export type CostProduct = { id: string; name: string; price: number; category_id: string | null; category: string | null; active: boolean }
export type CostVariant = { id: string; product_id: string; name: string; price: number }
export type ProductCost = { product_id: string; variant_id: string | null; variant_name: string | null; cost: number | null; has_recipe: boolean }
export type ActivePromotion = { id: string; title: string; kind: string; discount_percent: number | null; reward_price: number | null; buy_quantity?: number; product_ids: string[]; category_ids: string[]; active: boolean }

export type CostsData = {
  ingredients: Ingredient[]
  recipes: RecipeLine[]
  products: CostProduct[]
  variants: CostVariant[]
  costs: ProductCost[]
  promotions: ActivePromotion[]
  foodCostPercent: number
  targetMarginPercent: number
  /** Keys from `rankingKey()` hidden from product rankings (packaging, sauces…). */
  hiddenProducts?: string[]
}

export const rankingKey = (p: { product_id: string | null; name: string }) => p.product_id ?? `name:${p.name}`

/** Manual surcharges from the bar ("Dopłata", "Dopłata: …") are billed lines, not menu positions. */
export const isMenuPosition = (p: { product_id: string | null; name: string }) =>
  !(p.product_id === null && /^dopłata(\s|:|$)/i.test(p.name.trim()))

export const MARGINS_KEY = '/api/workshop/margins'
export const BURGER_BUILDER_KEY = '/api/workshop/burger-builder'

/** Price that leaves `targetMargin` percent after raw materials, rounded up to a menu-friendly ending. */
export function suggestedPrice(cost: number, targetMargin: number, rounding: 'none' | 'whole' | 'ninety' = 'ninety') {
  if (!(cost > 0) || targetMargin >= 100) return null
  const raw = cost / (1 - targetMargin / 100)
  if (rounding === 'none') return Math.round(raw * 100) / 100
  if (rounding === 'whole') return Math.ceil(raw)
  return Math.max(Math.ceil(raw + 0.01) - 0.01, 0.99)
}

export type BurgerBuilderOption = {
  id: string; group_id: string; name: string; price: number; ingredient_id: string | null
  quantity: number | null; custom_cost: number | null; active: boolean; sort: number
}
export type BurgerBuilderGroup = { id: string; name: string; min_select: number; max_select: number | null; sort: number }
export type BurgerBuilderSettings = { enabled: boolean; title: string; description: string; base_price: number; base_ingredient_cost: number }
export type BurgerBuilderData = { settings: BurgerBuilderSettings; groups: BurgerBuilderGroup[]; options: BurgerBuilderOption[] }

export type AdSpendRow = { id: string; campaign_id: string; spent_on: string; amount: number; impressions: number | null; clicks: number | null; platform_conversions: number | null }
export type AdCampaignDailyClickRow = { campaign_id: string; clicked_on: string; clicks: number }
export type Campaign = { id: string; platform: Platform; name: string; utm_campaign: string; status: CampaignStatus; budget: number | null; starts_on: string | null; ends_on: string | null; notes: string | null }
export type CampaignsData = { campaigns: Campaign[]; spend: AdSpendRow[]; dailyClicks?: AdCampaignDailyClickRow[] }

/** Sums tracked campaign link clicks falling within the inclusive `[fromDay, toDay]` YYYY-MM-DD range. */
export function sumCampaignClicks(dailyClicks: AdCampaignDailyClickRow[] | undefined, fromDay: string, toDay: string) {
  const totals = new Map<string, number>()
  for (const row of dailyClicks ?? []) {
    if (row.clicked_on < fromDay || row.clicked_on > toDay) continue
    totals.set(row.campaign_id, (totals.get(row.campaign_id) ?? 0) + row.clicks)
  }
  return totals
}

export async function jsonFetcher<T>(url: string): Promise<T> {
  const response = await fetch(url)
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.error ?? 'Nie udało się wczytać danych.')
  return data as T
}

export async function sendJson(url: string, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', body?: unknown) {
  const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data?.error ?? 'Nie udało się zapisać.')
  return data
}

export function marginPercent(price: number, cost: number) {
  return price > 0 ? ((price - cost) / price) * 100 : 0
}

export function ratio(numerator: number, denominator: number) {
  return denominator > 0 ? numerator / denominator : null
}

export function slugifyUtm(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80)
}
