export type PromotionScope = 'all' | 'categories' | 'products'
/**
 * `online` = online without a known fulfilment (menu badges, banners) – pickup-only promotions still show.
 * `online_delivery` / `online_pickup` = a concrete online order; pickup-only promotions skip deliveries.
 */
export type PromotionChannel = 'online' | 'online_delivery' | 'online_pickup' | 'in_store' | 'in_store_delivery'

export const onlineChannel = (pickup: boolean): PromotionChannel => (pickup ? 'online_pickup' : 'online_delivery')
/** Orders entered on the bar: deliveries get their own channel so pickup-only promotions skip them too. */
export const inStoreChannel = (delivery: boolean): PromotionChannel => (delivery ? 'in_store_delivery' : 'in_store')
const isInStore = (channel?: PromotionChannel) => channel === 'in_store' || channel === 'in_store_delivery'
const isDelivery = (channel?: PromotionChannel) => channel === 'online_delivery' || channel === 'in_store_delivery'
/**
 * percent = every matching item cheaper; nth_item = after buying `buy_quantity` items the next one gets a special price;
 * next_order = reward (one matching item at a special price) on the customer's (`buy_quantity` + 1)-th order from the site;
 * order_coupon = order at least `min_order_amount` zł -> earn a single-use `coupon_amount` zł coupon valid for `coupon_days` days.
 */
export type PromotionKind = 'percent' | 'nth_item' | 'next_order' | 'order_coupon'

export type Promotion = {
  id: string
  title: string
  /** Big highlighted line on the home page (e.g. "Frytki dorzucamy GRATIS!"). Empty = automatic reward label. */
  headline: string
  description: string
  kind: PromotionKind
  discount_percent: number
  /** nth_item: how many full-price items unlock the reward (1 = "second item for …"). */
  buy_quantity: number
  /** nth_item: fixed price of the reward item (0 = free). Null = use discount_percent on the reward item. */
  reward_price: number | null
  /** order_coupon: minimum qualifying order amount without delivery fee. */
  min_order_amount: number | null
  /** order_coupon: fixed PLN discount on the issued coupon. */
  coupon_amount: number | null
  /** order_coupon: validity of the issued coupon in days after order handoff. */
  coupon_days: number
  excluded_product_ids: string[]
  scope: PromotionScope
  category_ids: string[]
  product_ids: string[]
  /** ISO weekdays: 1 = Monday … 7 = Sunday. Empty = every day. */
  days: number[]
  start_time: string | null
  end_time: string | null
  valid_from: string | null
  valid_to: string | null
  online: boolean
  /** No delivery orders at all - neither online nor entered on the bar. */
  online_pickup_only: boolean
  in_store: boolean
  /** Only signed-in Yummy Club members get it - guests pay the regular price. */
  members_only: boolean
  active: boolean
  sort: number
}

export type EarnedOrderCoupon = {
  id: string
  promotionId: string | null
  promotionTitle: string
  minOrderAmount: number
  couponAmount: number
  couponDays: number
  status: 'pending' | 'issued' | 'used' | 'cancelled'
  code: string | null
  expiresAt: string | null
}

/** Drops members-only promotions for guests, so prices for them match what the server charges. */
export const promotionsFor = (promotions: Promotion[], member: boolean) => (member ? promotions : promotions.filter((promotion) => !promotion.members_only))

/** `amount` is the line total; `quantity` (default 1) lets nth-item promotions count individual pieces. */
export type PromotionLine = { productId: string; category?: string | null; amount: number; quantity?: number }
/** `count` = how many pieces got the reward (nth_item) or the percentage discount. */
/** `lineDiscounts` maps the input line index to the amount a free-item reward (next order / N-th item) took off that line. */
export type AppliedPromotion = { promotion: Promotion; amount: number; count?: number; lineDiscounts?: Record<number, number> }

export const PROMOTION_COLUMNS = 'id, title, headline, description, kind, discount_percent, buy_quantity, reward_price, min_order_amount, coupon_amount, coupon_days, excluded_product_ids, scope, category_ids, product_ids, days, start_time, end_time, valid_from, valid_to, online, online_pickup_only, in_store, members_only, active, sort'

export const WEEKDAYS = [
  { day: 1, short: 'Pn', long: 'poniedziałek', every: 'W każdy poniedziałek' },
  { day: 2, short: 'Wt', long: 'wtorek', every: 'W każdy wtorek' },
  { day: 3, short: 'Śr', long: 'środa', every: 'W każdą środę' },
  { day: 4, short: 'Cz', long: 'czwartek', every: 'W każdy czwartek' },
  { day: 5, short: 'Pt', long: 'piątek', every: 'W każdy piątek' },
  { day: 6, short: 'Sb', long: 'sobota', every: 'W każdą sobotę' },
  { day: 7, short: 'Nd', long: 'niedziela', every: 'W każdą niedzielę' },
] as const

const warsawFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Warsaw',
  weekday: 'short',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const WEEKDAY_INDEX: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }

function warsawClock(date: Date) {
  const parts = Object.fromEntries(warsawFormat.formatToParts(date).map((part) => [part.type, part.value]))
  return {
    weekday: WEEKDAY_INDEX[parts.weekday] ?? 1,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    ymd: `${parts.year}-${parts.month}-${parts.day}`,
  }
}

const toMinutes = (time: string | null) => {
  if (!time) return null
  const [hours, minutes] = time.split(':').map(Number)
  return Number.isFinite(hours) && Number.isFinite(minutes) ? hours * 60 + minutes : null
}

export const shortTime = (time: string | null) => time?.slice(0, 5) ?? ''

/** True when the promotion is switched on and its schedule covers this moment (Polish time). */
export function isPromotionRunning(promotion: Promotion, date: Date = new Date(), channel?: PromotionChannel) {
  if (!promotion.active) return false
  if (isInStore(channel) && !promotion.in_store) return false
  if (channel && !isInStore(channel) && !promotion.online) return false
  if (isDelivery(channel) && promotion.online_pickup_only) return false
  return matchesSchedule(promotion, date)
}

export function matchesSchedule(promotion: Promotion, date: Date = new Date()) {
  const clock = warsawClock(date)
  if (promotion.valid_from && clock.ymd < promotion.valid_from) return false
  if (promotion.valid_to && clock.ymd > promotion.valid_to) return false
  if (promotion.days.length && !promotion.days.includes(clock.weekday)) return false
  const start = toMinutes(promotion.start_time)
  const end = toMinutes(promotion.end_time)
  if (start === null && end === null) return true
  const from = start ?? 0
  const to = end ?? 24 * 60
  return from < to ? clock.minutes >= from && clock.minutes < to : clock.minutes >= from || clock.minutes < to
}

/**
 * Milliseconds until the promotion's schedule can next flip (its start/end hour or Warsaw midnight,
 * when days and date ranges change). Null when the schedule never changes on its own.
 */
export function msUntilScheduleChange(promotion: Promotion, date: Date = new Date()) {
  if (!promotion.active) return null
  const boundaries = [toMinutes(promotion.start_time), toMinutes(promotion.end_time)].filter((value): value is number => value !== null)
  const dayBound = Boolean(promotion.valid_from || promotion.valid_to || promotion.days.length)
  if (dayBound) boundaries.push(0)
  if (boundaries.length === 0) return null
  const current = warsawClock(date).minutes
  const minutesAhead = Math.min(...boundaries.map((boundary) => (boundary > current ? boundary - current : boundary - current + 24 * 60)))
  // Warsaw offsets are whole hours, so seconds in the minute match the local clock.
  return minutesAhead * 60_000 - (date.getSeconds() * 1000 + date.getMilliseconds())
}

export function promotionAppliesTo(promotion: Promotion, item: { productId: string; category?: string | null }) {
  if (promotion.excluded_product_ids?.includes(item.productId)) return false
  if (promotion.scope === 'all') return true
  if (promotion.scope === 'products') return promotion.product_ids.includes(item.productId)
  return !!item.category && promotion.category_ids.includes(item.category)
}

const isBundle = (promotion: Pick<Promotion, 'kind'>) => promotion.kind === 'nth_item'
export const isNextOrder = (promotion: Pick<Promotion, 'kind'>) => promotion.kind === 'next_order'
export const isOrderCoupon = (promotion: Pick<Promotion, 'kind'>) => promotion.kind === 'order_coupon'
const hasReward = (promotion: Pick<Promotion, 'kind'>) => promotion.kind !== 'percent'

/** Active "spend >= min_order_amount -> get coupon" promos satisfied by an order net-of-delivery amount. */
export function qualifyingOrderCoupons(promotions: Promotion[], orderAmount: number, date: Date = new Date(), channel?: PromotionChannel) {
  return promotions.filter(
    (promotion) =>
      isOrderCoupon(promotion)
      && isPromotionRunning(promotion, date, channel)
      && promotion.min_order_amount !== null
      && promotion.coupon_amount !== null
      && orderAmount + 1e-6 >= promotion.min_order_amount,
  )
}

/** Lowest active "spend >= X -> get coupon" threshold above the current basket, for cart progress hints. */
export function nextOrderCouponPromo(promotions: Promotion[], orderAmount: number, date: Date = new Date(), channel?: PromotionChannel) {
  const candidates = promotions
    .filter(
      (promotion) =>
        isOrderCoupon(promotion)
        && isPromotionRunning(promotion, date, channel)
        && promotion.min_order_amount !== null
        && promotion.coupon_amount !== null
        && orderAmount + 1e-6 < promotion.min_order_amount,
    )
    .sort((a, b) => (a.min_order_amount ?? 0) - (b.min_order_amount ?? 0))
  const promotion = candidates[0]
  if (!promotion || promotion.min_order_amount === null) return null
  return { promotion, missing: round(Math.max(0, promotion.min_order_amount - orderAmount)) }
}

/** The best running percentage promotion for a single product (highest percentage wins, promotions never stack). */
export function bestPromotionFor(promotions: Promotion[], item: { productId: string; category?: string | null }, channel: PromotionChannel, date: Date = new Date()) {
  let best: Promotion | null = null
  for (const promotion of promotions) {
    if (hasReward(promotion) || !isPromotionRunning(promotion, date, channel) || !promotionAppliesTo(promotion, item)) continue
    if (!best || Number(promotion.discount_percent) > Number(best.discount_percent)) best = promotion
  }
  return best
}

/** A running "N-th item" promotion the product takes part in – used for menu badges. */
export function bundlePromotionFor(promotions: Promotion[], item: { productId: string; category?: string | null }, channel: PromotionChannel, date: Date = new Date()) {
  return promotions.find((promotion) => isBundle(promotion) && isPromotionRunning(promotion, date, channel) && promotionAppliesTo(promotion, item)) ?? null
}

const round = (value: number) => Math.round(value * 100) / 100

function rewardDiscount(promotion: Promotion, unitPrice: number) {
  if (promotion.reward_price !== null && promotion.reward_price !== undefined) return Math.max(0, unitPrice - Number(promotion.reward_price))
  return (unitPrice * Number(promotion.discount_percent)) / 100
}

/**
 * Splits the order into single pieces and prices them:
 * 1. "N-th item" promotions take groups of (buy_quantity + 1) matching pieces, most expensive first;
 *    the cheapest piece of each group gets the reward price.
 * 2. Remaining pieces get the best percentage promotion – or `fallbackPercent` (e.g. fan status) when it is better.
 * 0. "Next order" rewards (only when `previousOrders` is known and matches) – one cheapest matching piece.
 * Promotions never stack on the same piece.
 */
export function allocatePromotions(lines: PromotionLine[], promotions: Promotion[], channel: PromotionChannel, date: Date = new Date(), fallbackPercent = 0, previousOrders: number | null = null) {
  const running = promotions.filter((promotion) => isPromotionRunning(promotion, date, channel))
  const units: { line: PromotionLine; price: number; used: boolean }[] = []
  for (const line of lines) {
    if (line.amount <= 0) continue
    const quantity = Math.max(1, Math.floor(line.quantity ?? 1))
    for (let index = 0; index < quantity; index++) units.push({ line, price: line.amount / quantity, used: false })
  }

  const byPromotion = new Map<string, AppliedPromotion>()
  const add = (promotion: Promotion, amount: number, unit?: { line: PromotionLine }) => {
    const entry = byPromotion.get(promotion.id) ?? { promotion, amount: 0, count: 0, lineDiscounts: {} }
    entry.amount += amount
    entry.count = (entry.count ?? 0) + 1
    if (unit && entry.lineDiscounts) {
      const index = lines.indexOf(unit.line)
      entry.lineDiscounts[index] = (entry.lineDiscounts[index] ?? 0) + amount
    }
    byPromotion.set(promotion.id, entry)
  }

  if (previousOrders !== null) {
    const reward = running.find((promotion) => isNextOrder(promotion) && Math.max(1, promotion.buy_quantity) === previousOrders)
    const unit = reward && units.filter((entry) => !entry.used && promotionAppliesTo(reward, entry.line)).sort((a, b) => a.price - b.price)[0]
    if (reward && unit) {
      const amount = rewardDiscount(reward, unit.price)
      if (amount > 0) {
        unit.used = true
        add(reward, amount, unit)
      }
    }
  }

  for (const promotion of running.filter(isBundle)) {
    const size = Math.max(1, promotion.buy_quantity) + 1
    const eligible = units.filter((unit) => !unit.used && promotionAppliesTo(promotion, unit.line)).sort((a, b) => b.price - a.price)
    for (let start = 0; start + size <= eligible.length; start += size) {
      const group = eligible.slice(start, start + size)
      const amount = rewardDiscount(promotion, group[size - 1].price)
      const fallbackAmount = (group.reduce((sum, unit) => sum + unit.price, 0) * fallbackPercent) / 100
      if (amount <= 0 || fallbackAmount >= amount) continue
      for (const unit of group) unit.used = true
      add(promotion, amount, group[size - 1])
    }
  }

  let fallbackAmount = 0
  /** Value of pieces sold at the regular price (no promotion, bundle or free reward) – the only base for the loyalty discount. */
  let regularAmount = 0
  for (const unit of units) {
    if (unit.used) continue
    const promotion = bestPromotionFor(running, unit.line, channel, date)
    const percent = promotion ? Number(promotion.discount_percent) : 0
    if (fallbackPercent > percent) fallbackAmount += (unit.price * fallbackPercent) / 100
    else if (promotion) add(promotion, (unit.price * percent) / 100)
    if (!promotion) regularAmount += unit.price
  }

  const applied = [...byPromotion.values()].map((entry) => ({ ...entry, amount: round(entry.amount) }))
  return { applied, promotionAmount: round(applied.reduce((sum, entry) => sum + entry.amount, 0)), fallbackAmount: round(fallbackAmount), regularAmount: round(regularAmount) }
}

export function promotionDiscount(lines: PromotionLine[], promotions: Promotion[], channel: PromotionChannel, date: Date = new Date(), previousOrders: number | null = null) {
  const { applied, promotionAmount, regularAmount } = allocatePromotions(lines, promotions, channel, date, 0, previousOrders)
  return { discount: promotionAmount, applied, regularValue: regularAmount }
}

const formatZl = (value: number) => `${Number(value).toLocaleString('pl-PL', { maximumFractionDigits: 2 })} zł`

type LabelFields = Pick<Promotion, 'discount_percent'> & Partial<Pick<Promotion, 'kind' | 'buy_quantity' | 'reward_price' | 'min_order_amount' | 'coupon_amount' | 'coupon_days'>>

/** Short badge text: "-20%", "2. za 10 zł", "3. gratis", "Kupon 20 zł". */
export function discountLabel(promotion: LabelFields) {
  if (promotion.kind === 'order_coupon') {
    const amount = Number(promotion.coupon_amount ?? 0)
    return `Kupon ${amount > 0 ? formatZl(amount) : ''}`.trim()
  }
  if (promotion.kind === 'next_order') {
    const reward = promotion.reward_price === null || promotion.reward_price === undefined
      ? `-${Number(promotion.discount_percent).toLocaleString('pl-PL')}%`
      : Number(promotion.reward_price) === 0 ? 'Gratis' : `Za ${formatZl(Number(promotion.reward_price))}`
    return `${reward} przy ${(promotion.buy_quantity ?? 1) + 1}. zamówieniu`
  }
  if (promotion.kind !== 'nth_item') return `-${Number(promotion.discount_percent).toLocaleString('pl-PL')}%`
  const nth = `${(promotion.buy_quantity ?? 1) + 1}.`
  if (promotion.reward_price === null || promotion.reward_price === undefined) return `${nth} -${Number(promotion.discount_percent).toLocaleString('pl-PL')}%`
  return Number(promotion.reward_price) === 0 ? `${nth} gratis` : `${nth} za ${formatZl(Number(promotion.reward_price))}`
}

  /** True when the title already states the reward and order number, e.g. "Frytki gratis za 2. zamówienie". */
  export function titleCoversLabel(promotion: LabelFields & { title: string }) {
  if (promotion.kind !== 'next_order') return false
  const title = promotion.title.toLocaleLowerCase('pl-PL')
  const reward = promotion.reward_price === null || promotion.reward_price === undefined
  ? `${Number(promotion.discount_percent).toLocaleString('pl-PL')}%`
  : Number(promotion.reward_price) === 0 ? 'gratis' : formatZl(Number(promotion.reward_price)).toLocaleLowerCase('pl-PL')
  return title.includes(reward) && title.includes(`${(promotion.buy_quantity ?? 1) + 1}.`)
  }

  /** Receipt line, e.g. "Promocja Drugi burger za 10 zł" - skips the badge when the title already says it. */
export function promotionReceiptLabel({ promotion }: AppliedPromotion) {
  const label = discountLabel(promotion)
  const reward = hasReward(promotion) && promotion.reward_price !== null ? formatZl(Number(promotion.reward_price)) : label
  const title = promotion.title.toLocaleLowerCase('pl-PL').includes(reward.toLocaleLowerCase('pl-PL')) ? promotion.title : `${promotion.title} ${label}`
  return `Promocja ${title}`
}

/** Full sentence describing a promotion rule, e.g. "Kupując 1 szt., kolejna za 10 zł". */
export function describeReward(promotion: LabelFields) {
  if (promotion.kind === 'order_coupon') {
    const minAmount = formatZl(Number(promotion.min_order_amount ?? 0))
    const couponAmount = formatZl(Number(promotion.coupon_amount ?? 0))
    const days = promotion.coupon_days ?? 7
    const dayLabel = days === 1 ? '1 dzień' : `${days} dni`
    return `Zamówienie od ${minAmount} - kupon ${couponAmount} (ważny ${dayLabel})`
  }
  if (promotion.kind === 'next_order') {
    const reward = promotion.reward_price === null || promotion.reward_price === undefined
      ? `taniej o ${Number(promotion.discount_percent).toLocaleString('pl-PL')}%`
      : Number(promotion.reward_price) === 0 ? 'gratis' : `za ${formatZl(Number(promotion.reward_price))}`
    return `Przy ${(promotion.buy_quantity ?? 1) + 1}. zamówieniu ze strony 1 szt. ${reward}`
  }
  if (promotion.kind !== 'nth_item') return `${discountLabel(promotion)} na każdą sztukę`
  const buy = promotion.buy_quantity ?? 1
  const reward = promotion.reward_price === null || promotion.reward_price === undefined
    ? `taniej o ${Number(promotion.discount_percent).toLocaleString('pl-PL')}%`
    : Number(promotion.reward_price) === 0 ? 'gratis' : `za ${formatZl(Number(promotion.reward_price))}`
  return `Kupując ${buy} szt., ${buy + 1}. sztuka ${reward} (tańsza w grupie)`
}

export function describeDays(days: number[]) {
  const sorted = [...new Set(days)].sort()
  if (!sorted.length || sorted.length === 7) return 'Codziennie'
  if (sorted.length === 1) return WEEKDAYS[sorted[0] - 1]?.every ?? 'Codziennie'
  if (sorted.join() === '1,2,3,4,5') return 'Od poniedziałku do piątku'
  if (sorted.join() === '6,7') return 'W weekendy'
  const contiguous = sorted.every((day, index) => index === 0 || day === sorted[index - 1] + 1)
  if (contiguous && sorted.length > 2) return `${WEEKDAYS[sorted[0] - 1].short}–${WEEKDAYS[sorted.at(-1)! - 1].short}`
  return sorted.map((day) => WEEKDAYS[day - 1].short).join(', ')
}

export function describeSchedule(promotion: Pick<Promotion, 'days' | 'start_time' | 'end_time'>) {
  const days = describeDays(promotion.days)
  if (!promotion.start_time && !promotion.end_time) return `${days}, cały dzień`
  return `${days}, ${shortTime(promotion.start_time) || '00:00'}–${shortTime(promotion.end_time) || '24:00'}`
}

const shortList = (labels: string[]) => labels.length > 3 ? `${labels.slice(0, 3).join(', ')} +${labels.length - 3}` : labels.join(', ')

export function describeScope(
  promotion: Pick<Promotion, 'scope' | 'category_ids' | 'product_ids'> & Partial<Pick<Promotion, 'excluded_product_ids' | 'kind' | 'min_order_amount'>>,
  names?: { categories?: Map<string, string>; products?: Map<string, string> },
) {
  if (promotion.kind === 'order_coupon' && promotion.min_order_amount !== null && promotion.min_order_amount !== undefined) {
    return `Zamówienie od ${formatZl(Number(promotion.min_order_amount))}`
  }
  const excluded = promotion.scope === 'products' || !names?.products ? [] : (promotion.excluded_product_ids ?? []).map((id) => names.products!.get(id) ?? id)
  const suffix = excluded.length ? ` (bez: ${shortList(excluded)})` : ''
  if (promotion.scope === 'all') return `Całe menu${suffix}`
  const ids = promotion.scope === 'categories' ? promotion.category_ids : promotion.product_ids
  const lookup = promotion.scope === 'categories' ? names?.categories : names?.products
  const labels = ids.map((id) => lookup?.get(id) ?? id)
  if (!labels.length) return promotion.scope === 'categories' ? 'Wybrane kategorie' : 'Wybrane produkty'
  return `${shortList(labels)}${suffix}`
}

/** "Online (tylko odbiór) · Na barze" */
export function describeChannels(promotion: Pick<Promotion, 'online' | 'online_pickup_only' | 'in_store'>) {
  const channels = [promotion.online && 'Online', promotion.in_store && 'Na miejscu'].filter(Boolean).join(' · ') || '—'
  return promotion.online_pickup_only ? `${channels} (bez dostawy)` : channels
}

/** Order note fragment shown on the bar ("Promocja …" is hidden from the kitchen). */
export const promotionNote = (applied: AppliedPromotion[]) =>
  applied.map(({ promotion }) => titleCoversLabel(promotion) ? `Promocja ${promotion.title}` : `Promocja ${promotion.title} ${discountLabel(promotion)}`).join(' · ')

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string }

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const ids = (value: unknown) => Array.isArray(value) ? [...new Set(value.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0 && entry.length <= 80))].slice(0, 200) : []

export type PromotionInput = Omit<Promotion, 'id' | 'active' | 'sort'> & { active?: boolean }

export function parsePromotionInput(raw: unknown): Parsed<PromotionInput> {
  const body = (raw ?? {}) as Record<string, unknown>
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  if (title.length < 2 || title.length > 60) return { ok: false, error: 'Nazwa promocji musi mieć od 2 do 60 znaków.' }
  const headline = typeof body.headline === 'string' ? body.headline.trim().slice(0, 60) : ''
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 200) : ''
  const kind: PromotionKind =
    body.kind === 'nth_item' || body.kind === 'next_order' || body.kind === 'order_coupon' ? body.kind : 'percent'
  const number = (value: unknown) => Math.round(Number(String(value ?? '').replace(',', '.')) * 100) / 100
  const isCouponOrder = kind === 'order_coupon'
  const hasRewardPrice = (kind === 'nth_item' || kind === 'next_order') && body.reward_price !== null && body.reward_price !== undefined && body.reward_price !== ''
  const reward_price = hasRewardPrice ? number(body.reward_price) : null
  const percent = isCouponOrder || reward_price !== null ? 0 : number(body.discount_percent)
  let min_order_amount: number | null = null
  let coupon_amount: number | null = null
  let coupon_days = 7

  if (isCouponOrder) {
    min_order_amount = number(body.min_order_amount)
    coupon_amount = number(body.coupon_amount)
    coupon_days = body.coupon_days === undefined || body.coupon_days === '' ? 7 : Math.floor(Number(body.coupon_days))
    if (!Number.isFinite(min_order_amount) || min_order_amount < 1 || min_order_amount > 10_000) {
      return { ok: false, error: 'Minimalna kwota zamówienia musi wynosić od 1 do 10 000 zł.' }
    }
    if (!Number.isFinite(coupon_amount) || coupon_amount < 1 || coupon_amount > 1000) {
      return { ok: false, error: 'Wartość kuponu musi wynosić od 1 do 1000 zł.' }
    }
    if (!Number.isInteger(coupon_days) || coupon_days < 1 || coupon_days > 365) {
      return { ok: false, error: 'Ważność kuponu musi wynosić od 1 do 365 dni.' }
    }
  } else if (reward_price !== null) {
    if (!Number.isFinite(reward_price) || reward_price < 0 || reward_price > 999) return { ok: false, error: 'Cena nagrody musi wynosić od 0 do 999 zł.' }
  } else if (!Number.isFinite(percent) || percent <= 0 || percent > 90) {
    return { ok: false, error: 'Rabat musi wynosić od 1 do 90%.' }
  }
  const buy_quantity = kind === 'nth_item' || kind === 'next_order' ? Math.floor(Number(body.buy_quantity)) : 1
  if (!Number.isInteger(buy_quantity) || buy_quantity < 1 || buy_quantity > 9) return { ok: false, error: kind === 'next_order' ? 'Numer zamówienia z nagrodą: od 2 do 10.' : 'Liczba sztuk do kupienia: od 1 do 9.' }
  if (kind === 'next_order' && body.in_store === true && body.online === false) return { ok: false, error: 'Nagroda za kolejne zamówienie działa tylko dla zamówień ze strony.' }
  const scope = isCouponOrder ? 'all' : body.scope === 'categories' || body.scope === 'products' ? body.scope : 'all'
  const category_ids = scope === 'categories' ? ids(body.category_ids) : []
  const product_ids = scope === 'products' ? ids(body.product_ids) : []
  const excluded_product_ids = isCouponOrder || scope === 'products' ? [] : ids(body.excluded_product_ids)
  if (scope === 'categories' && !category_ids.length) return { ok: false, error: 'Wybierz przynajmniej jedną kategorię.' }
  if (scope === 'products' && !product_ids.length) return { ok: false, error: 'Wybierz przynajmniej jeden produkt.' }
  const days = Array.isArray(body.days) ? [...new Set(body.days.map(Number).filter((day) => Number.isInteger(day) && day >= 1 && day <= 7))].sort() : []
  const start_time = typeof body.start_time === 'string' && body.start_time ? body.start_time.slice(0, 5) : null
  const end_time = typeof body.end_time === 'string' && body.end_time ? body.end_time.slice(0, 5) : null
  if ((start_time && !TIME.test(start_time)) || (end_time && !TIME.test(end_time))) return { ok: false, error: 'Nieprawidłowa godzina.' }
  if (start_time && end_time && start_time === end_time) return { ok: false, error: 'Godzina rozpoczęcia i zakończenia nie mogą być takie same.' }
  const valid_from = typeof body.valid_from === 'string' && DATE.test(body.valid_from) ? body.valid_from : null
  const valid_to = typeof body.valid_to === 'string' && DATE.test(body.valid_to) ? body.valid_to : null
  if (valid_from && valid_to && valid_from > valid_to) return { ok: false, error: 'Data końca jest przed datą początku.' }
  const online = kind === 'next_order' ? true : body.online !== false
  const in_store = kind === 'next_order' ? false : body.in_store !== false
  if (!online && !in_store) return { ok: false, error: 'Promocja musi działać online albo na miejscu.' }
  const online_pickup_only = body.online_pickup_only === true
  const members_only = kind === 'next_order' || kind === 'order_coupon' ? true : body.members_only === true
  return {
    ok: true,
    value: {
      title, headline, description, kind, discount_percent: percent, buy_quantity, reward_price,
      min_order_amount, coupon_amount, coupon_days,
      excluded_product_ids, scope, category_ids, product_ids, days,
      start_time, end_time, valid_from, valid_to, online, online_pickup_only, in_store, members_only,
      ...(typeof body.active === 'boolean' ? { active: body.active } : {}),
    },
  }
}

export const normalizePromotion = (row: Promotion): Promotion => ({
  ...row,
  kind: row.kind === 'nth_item' || row.kind === 'next_order' || row.kind === 'order_coupon' ? row.kind : 'percent',
  discount_percent: Number(row.discount_percent),
  buy_quantity: Number(row.buy_quantity ?? 1) || 1,
  reward_price: row.reward_price === null || row.reward_price === undefined ? null : Number(row.reward_price),
  min_order_amount: row.min_order_amount === null || row.min_order_amount === undefined ? null : Number(row.min_order_amount),
  coupon_amount: row.coupon_amount === null || row.coupon_amount === undefined ? null : Number(row.coupon_amount),
  coupon_days: Number(row.coupon_days ?? 7) || 7,
  excluded_product_ids: row.excluded_product_ids ?? [],
  online_pickup_only: Boolean(row.online_pickup_only),
  members_only: Boolean(row.members_only),
  days: (row.days ?? []).map(Number),
  category_ids: row.category_ids ?? [],
  product_ids: row.product_ids ?? [],
})

/** Compact, always-fitting text for round badges: one or two short lines, e.g. ["2.", "za 10 zł"]. */
export function promotionBadgeLines(promotion: LabelFields): string[] {
  if (promotion.kind === 'order_coupon') {
    const amount = Number(promotion.coupon_amount ?? 0)
    return [`+${amount.toLocaleString('pl-PL', { maximumFractionDigits: 2 })} zł`, 'KUPON']
  }
  const percent = `-${Number(promotion.discount_percent).toLocaleString('pl-PL')}%`
  const price = promotion.reward_price === null || promotion.reward_price === undefined
    ? null
    : Number(promotion.reward_price) === 0 ? 'gratis' : formatZl(Number(promotion.reward_price)).replace(/\s/g, ' ')
  if (promotion.kind === 'next_order') return [price === 'gratis' ? 'Gratis' : price ?? percent, `${(promotion.buy_quantity ?? 1) + 1}. zam.`]
  if (promotion.kind === 'nth_item') return [`${(promotion.buy_quantity ?? 1) + 1}. szt.`, price ?? percent]
  return [percent]
}
