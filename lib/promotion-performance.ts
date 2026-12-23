export const PROMOTION_PERFORMANCE_KEY = '/api/workshop/promotions/performance'

/** Below this many orders the result is noise, not a verdict. */
export const MIN_ORDERS_FOR_VERDICT = 5
/** If at most this % of promo orders must be "extra" to break even, the bar is low enough to count as likely worth it. */
export const EASY_BREAK_EVEN = 20
/** Above this % the promotion would need most of its orders to be extra – unlikely. */
export const HARD_BREAK_EVEN = 50

/** How many earlier same weekdays (7, 14, … 42 days back) serve as the "normal day" yardstick. */
export const BASELINE_WEEKS = 6
/** At least this many usable same weekdays are needed before a promo day is compared at all. */
export const MIN_BASELINE_DAYS = 2
/** A comparison day with fewer orders than this is treated as "closed / not recorded" and skipped. */
export const MIN_DAY_ORDERS = 10
/** A comparison day with fewer orders than this share of a typical one (late opening, early close, breakdown) is skipped. */
export const SHORT_DAY_SHARE = 0.5
/** Days on each side of a promo day used to read the current trend. */
export const TREND_RADIUS = 3
/** The trend correction is capped at ×1.3 / ÷1.3 – beyond that it's more likely a one-off than a trend. */
export const TREND_LIMIT = 1.3
/** A first-time customer counts as "returned" when they order again within this many days. */
export const RETURN_DAYS = 30
/** Below this many first-time customers with a full 30 days behind them the later value is not estimated. */
export const MIN_MATURED_FOR_VALUE = 10

export type PromotionVerdict = 'gains' | 'pays_later' | 'hurts' | 'no_effect' | 'pays_basket' | 'pays_new' | 'likely' | 'uncertain' | 'unlikely' | 'loss' | 'few' | 'unused'

export type DayTotals = { orders: number; revenue: number; profit: number; newCustomers: number }

/** Whole-restaurant result on days the promotion ran vs what a normal day would have brought. */
export type PromotionComparison = {
  /** Promotion days that had enough usable normal days to compare with (today is skipped – it isn't over). */
  days: string[]
  /** Promotion days left out because they were holidays – their sales don't follow the weekday pattern. */
  skipped: string[]
  /** Hour window when the promotion only works part of the day, e.g. "16:00–17:00". */
  window: string | null
  actual: DayTotals
  /** Median of the same weekdays in the previous weeks, corrected by the current trend, summed over the promotion days. */
  baseline: DayTotals
  /** Trend correction applied to the normal profit, e.g. 1.08 = the neighbouring days were 8% above their usual level. Null when there was nothing to read it from. */
  trend: number | null
  /** First-time customers above the usual number for these days. */
  extraCustomers: number
  /** What those extra new customers are expected to leave after raw materials within 30 days (from how earlier new customers behaved). */
  laterValue: number | null
  /** How much "left after raw materials" normally swings between weeks for these days. Differences below this are noise. */
  noise: number
  /** Other promotions that were also used on these days – their effect is mixed in. */
  overlap: string[]
}

/** How first-time customers who came with this promotion behaved afterwards. */
export type PromotionRetention = {
  /** First orders that used this promotion (whole history loaded). */
  customers: number
  /** Of those, the ones whose first order is at least 30 days old. */
  matured: number
  returned: number
  /** % of matured ones who ordered again within 30 days. Null below 5 matured customers. */
  rate: number | null
  /** Same for new customers who came without any promotion. */
  normalRate: number | null
}

export type PromotionResult = {
  id: string
  title: string
  kind: string
  active: boolean
  /** Handed-off orders in the period where this promotion lowered the price. */
  orders: number
  /** Same, in the equally long period right before – for the trend. */
  previousOrders: number
  /** Money given away by this promotion (sum of its discount lines). */
  discount: number
  /** What customers actually paid for those whole orders (after every discount, without delivery). */
  revenue: number
  /** Raw materials for those whole orders – recipes, or the food-cost % where a recipe is missing. */
  cogs: number
  profit: number
  marginPercent: number | null
  avgBasket: number | null
  /** Average "left after raw materials" per order with this promotion. */
  profitPerOrder: number | null
  /** % of all handed-off orders in the period. */
  share: number
  /** % of promo orders (with a known customer) that were the customer's very first order. Null when it can't be told or makes no sense (next-order rewards). */
  newCustomerShare: number | null
  /** Minimum % of promo orders that must be extra (would not have happened without it) to earn back the discount. 0 = already earns more than a normal order. */
  breakEvenShare: number | null
  comparison: PromotionComparison | null
  retention: PromotionRetention | null
  verdict: PromotionVerdict
}

export type PromotionPerformance = {
  days: number
  from: string
  totals: {
    orders: number
    avgBasketWithout: number | null
    /** Average "left after raw materials" per order without any promotion – the yardstick. */
    profitPerOrderWithout: number | null
    /** What a new customer leaves after raw materials on later orders within 30 days, on average. */
    customerValue: number | null
    discount: number
    revenue: number
    profit: number
  }
  promotions: PromotionResult[]
}

type Tone = 'good' | 'warn' | 'bad' | 'muted'

export const VERDICT: Record<PromotionVerdict, { label: string; tone: Tone }> = {
  gains: { label: 'Opłaca się', tone: 'good' },
  pays_later: { label: 'Opłaca się z czasem', tone: 'good' },
  hurts: { label: 'Nie opłaca się', tone: 'bad' },
  no_effect: { label: 'Nie widać efektu', tone: 'warn' },
  pays_basket: { label: 'Opłaca się', tone: 'good' },
  pays_new: { label: 'Opłaca się', tone: 'good' },
  likely: { label: 'Raczej się opłaca', tone: 'good' },
  uncertain: { label: 'Niepewna', tone: 'warn' },
  unlikely: { label: 'Raczej się nie opłaca', tone: 'bad' },
  loss: { label: 'Dokłada do zamówień', tone: 'bad' },
  few: { label: 'Za mało danych', tone: 'muted' },
  unused: { label: 'Nikt nie skorzystał', tone: 'muted' },
}

/**
 * The promotion pays off when the extra orders it brings make up for the discount given on orders that would have happened anyway.
 * p = what a promo order leaves, r = what a normal order leaves. If a share f of promo orders is extra:
 *   gain = f·p, loss = (1 − f)·(r − p)  →  break-even at f = (r − p) / r.
 */
export function judgePromotion(input: { orders: number; profitPerOrder: number | null; regular: number | null; newCustomerShare: number | null; comparison: PromotionComparison | null }): { verdict: PromotionVerdict; breakEvenShare: number | null } {
  const { orders, profitPerOrder: p, regular: r, newCustomerShare, comparison } = input
  if (!orders || p === null) return { verdict: 'unused', breakEvenShare: null }
  if (p <= 0) return { verdict: 'loss', breakEvenShare: null }
  const fallbackBreakEven = r !== null && r > 0 && p < r ? Math.round(((r - p) / r) * 1000) / 10 : null
  if (comparison) {
    const diff = comparison.actual.profit - comparison.baseline.profit
    const total = diff + (comparison.laterValue ?? 0)
    const verdict: PromotionVerdict = total > comparison.noise ? (diff > comparison.noise ? 'gains' : 'pays_later') : total < -comparison.noise ? 'hurts' : 'no_effect'
    return { verdict, breakEvenShare: fallbackBreakEven }
  }
  if (r === null || r <= 0) return { verdict: orders < MIN_ORDERS_FOR_VERDICT ? 'few' : 'uncertain', breakEvenShare: null }
  if (p >= r) return { verdict: orders < MIN_ORDERS_FOR_VERDICT ? 'few' : 'pays_basket', breakEvenShare: 0 }
  const breakEvenShare = Math.round(((r - p) / r) * 1000) / 10
  if (orders < MIN_ORDERS_FOR_VERDICT) return { verdict: 'few', breakEvenShare }
  if (newCustomerShare !== null && newCustomerShare >= breakEvenShare) return { verdict: 'pays_new', breakEvenShare }
  if (breakEvenShare <= EASY_BREAK_EVEN) return { verdict: 'likely', breakEvenShare }
  if (breakEvenShare <= HARD_BREAK_EVEN) return { verdict: 'uncertain', breakEvenShare }
  return { verdict: 'unlikely', breakEvenShare }
}

const money = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' })
const pct = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 0 })

/** One or two plain sentences: why this promotion got its rating. */
export function explainVerdict(result: PromotionResult, regular: number | null) {
  const p = result.profitPerOrder
  const base = p !== null && regular !== null
    ? `Zamówienie z tą promocją zostawia śr. ${money.format(p)}, zwykłe zamówienie ${money.format(regular)}.`
    : ''
  const needed = result.breakEvenShare !== null ? `Żeby rabat się zwrócił, co najmniej ${pct.format(result.breakEvenShare)}% tych zamówień musi być dodatkowych – takich, których bez promocji by nie było.` : ''
  const fresh = result.newCustomerShare !== null ? ` Pierwsze zamówienie nowego klienta: ${pct.format(result.newCustomerShare)}%.` : ''
  const c = result.comparison
  if (c && (result.verdict === 'gains' || result.verdict === 'pays_later' || result.verdict === 'hurts' || result.verdict === 'no_effect')) {
    const diff = c.actual.profit - c.baseline.profit
    const total = diff + (c.laterValue ?? 0)
    const trendText = c.trend !== null && Math.abs(c.trend - 1) >= 0.02 ? ` (już z poprawką na trend: sąsiednie dni bez promocji były ${c.trend > 1 ? 'o ' + pct.format((c.trend - 1) * 100) + '% powyżej' : 'o ' + pct.format((1 - c.trend) * 100) + '% poniżej'} normy)` : ''
    const when = `W ${c.days.length} ${c.days.length === 1 ? 'dzień' : 'dni'} z promocją${c.window ? ` (${c.window})` : ''} lokal zarobił po surowcach ${money.format(c.actual.profit)}, a normalnie zarobiłby ok. ${money.format(c.baseline.profit)}${trendText}.`
    const orders = c.actual.orders - c.baseline.orders
    const basketNow = c.actual.orders ? c.actual.revenue / c.actual.orders : null
    const basketUsual = c.baseline.orders ? c.baseline.revenue / c.baseline.orders : null
    const basketText = basketNow !== null && basketUsual !== null && Math.abs(basketNow - basketUsual) >= 1 ? ` Średni koszyk ${money.format(basketNow)} zamiast ${money.format(basketUsual)}${basketNow < basketUsual ? ' (część to sam rabat, reszta – mniej dobieranych dodatków).' : '.'}` : ''
    const ordersText = `Zamówień ${orders === 0 ? 'tyle samo' : `${orders > 0 ? 'o ' + orders + ' więcej' : 'o ' + -orders + ' mniej'}`}, utarg ${money.format(c.actual.revenue)} zamiast ${money.format(c.baseline.revenue)}.${basketText}`
    const later = c.laterValue !== null && c.extraCustomers !== 0
      ? ` Nowych klientów ${c.extraCustomers > 0 ? 'o ' + c.extraCustomers + ' więcej' : 'o ' + -c.extraCustomers + ' mniej'} niż zwykle – w ciągu 30 dni ${c.extraCustomers > 0 ? 'zostawią' : 'zabraknie'} ok. ${money.format(Math.abs(c.laterValue))} zarobku na kolejnych zamówieniach.`
      : ''
    const r = result.retention
    const back = r && r.rate !== null ? ` Z nowych klientów z tą promocją wróciło ${pct.format(r.rate)}% (${r.returned} z ${r.matured})${r.normalRate !== null ? `, bez promocji wraca ${pct.format(r.normalRate)}%` : ''}.` : ''
    const skipped = c.skipped.length ? ` Pominięto święta: ${c.skipped.join(', ')}.` : ''
    const mixed = c.overlap.length ? ` Tego dnia działały też: ${c.overlap.join(', ')} – wynik jest wspólny.` : ''
    const tail = `${later}${back}${skipped}${mixed}`
    if (result.verdict === 'gains') return `${when} To o ${money.format(diff)} więcej – więcej niż zwykłe wahania (±${money.format(c.noise)}). ${ordersText}${tail}`
    if (result.verdict === 'pays_later') return `${when} Od razu ${diff >= 0 ? '+' : '−'}${money.format(Math.abs(diff))} (w granicach wahań ±${money.format(c.noise)}), ale z nowymi klientami razem ok. +${money.format(total)}. ${ordersText}${tail}`
    if (result.verdict === 'hurts') return `${when} To o ${money.format(-diff)} mniej – więcej niż zwykłe wahania (±${money.format(c.noise)}). ${ordersText} Promocja nie przyciągnęła tylu klientów, żeby oddany rabat ${money.format(result.discount)} się zwrócił.${tail}`
    return `${when} Różnica ${diff >= 0 ? '+' : '−'}${money.format(Math.abs(diff))} mieści się w zwykłych wahaniach (±${money.format(c.noise)}). ${ordersText} Oddaliście ${money.format(result.discount)} rabatu bez wyraźnego zysku.${tail}`
  }
  switch (result.verdict) {
    case 'gains': case 'pays_later': case 'hurts': case 'no_effect': return ''
    case 'unused': return 'W tym okresie żadne wydane zamówienie nie dostało tej obniżki.'
    case 'loss': return 'Po odjęciu surowców zamówienia z tą promocją są na minusie – każde takie zamówienie kosztuje Cię pieniądze.'
    case 'few': return `Tylko ${result.orders} zam. – poczekaj na min. ${MIN_ORDERS_FOR_VERDICT}, zanim ocenisz. ${base}`.trim()
    case 'pays_basket': return `${base} Klienci z promocją kupują na tyle więcej, że rabat zwraca się od razu.`
    case 'pays_new': return `${base} ${needed}${fresh} To wystarcza, bo sami nowi klienci przekraczają próg.`
    case 'likely': return `${base} ${needed} To niski próg (do ${EASY_BREAK_EVEN}%).${fresh}`
    case 'uncertain': return `${base} ${needed}${fresh} Obserwuj, czy rośnie liczba zamówień.`
    case 'unlikely': return `${base} ${needed}${fresh} Większość klientów musiałaby przyjść tylko dla promocji – to mało prawdopodobne.`
  }
}

export const PERFORMANCE_HOW_TO: Array<[string, string]> = [
  ['Zamówienia', 'Wydane klientowi zamówienia (bez anulowanych), w których ta promocja faktycznie obniżyła cenę.'],
  ['Oddany rabat', 'Ile złotych oddaliście klientom w ramach tej promocji.'],
  ['Zostaje na zamówieniu', 'Ile klient zapłacił (po rabatach, bez dowozu) minus surowce całego zamówienia. Bez pensji, czynszu i opakowań. Porównujemy ze zwykłym zamówieniem bez promocji.'],
  ['Próg opłacalności', 'Jaka część zamówień z promocją musi być „dodatkowa” (klient bez promocji by nie zamówił), żeby rabat się zwrócił. Im niższy, tym łatwiej promocji się opłacić.'],
  ['Nowi klienci', 'Ile zamówień z promocją było pierwszym zamówieniem klienta (po koncie lub telefonie). To pewne zamówienia dodatkowe – jeśli przekraczają próg, promocja się opłaca. Nie liczymy dla nagrody za kolejne zamówienie.'],
  ['Porównanie z normalnymi dniami', `Główny sprawdzian. Bierzemy dni, w których promocja działała, i cały lokal: wszystkie zamówienia, utarg i zarobek po surowcach i opakowaniach (przy promocji godzinowej – tylko te godziny). Porównujemy z tymi samymi dniami tygodnia z ${BASELINE_WEEKS} poprzednich tygodni – sobota z sobotą (bierzemy środkową wartość, żeby jeden dziwny dzień nie psuł wyniku). Do porównania nie bierzemy dni z tą samą promocją, świąt, dni z mniej niż ${MIN_DAY_ORDERS} zamówieniami, dni wyraźnie krótszych niż zwykle (poniżej ${pct.format(SHORT_DAY_SHARE * 100)}% typowej liczby zamówień) ani dzisiejszego, niezakończonego dnia.`],
  ['Poprawka na trend', `Jeśli sprzedaż od kilku tygodni rośnie albo spada, sama średnia z przeszłości byłaby za niska albo za wysoka. Dlatego patrzymy na dni bez promocji z tego samego tygodnia (do ${TREND_RADIUS} dni przed i po): jeśli były np. 10% powyżej swojej normy, oczekujemy też 10% więcej w dzień promocji. Poprawkę ograniczamy do ±30%.`],
  ['Nowi klienci i powroty', `Promocja może nie podnieść utargu od razu, ale ściągnąć nowych ludzi. Liczymy, ilu nowych klientów było ponad zwykłą liczbę w te dni, i mnożymy przez to, ile przeciętny nowy klient zostawia po surowcach na kolejnych zamówieniach w ciągu ${RETURN_DAYS} dni (z historii lokalu). Pokazujemy też, jaka część nowych klientów z promocji wróciła, w porównaniu z nowymi bez promocji.`],
  ['Zwykłe wahania', 'Nawet bez promocji soboty różnią się od siebie. Liczymy, o ile zwykle skacze zarobek między tygodniami (plus niepewność samej średniej z kilku tygodni). Dopiero różnica większa niż te wahania jest efektem promocji, a nie przypadkiem.'],
  ['Jak wystawiamy ocenę', `1) Brak zamówień z promocją – „Nikt nie skorzystał”. 2) Zamówienie z promocją po surowcach na minusie – „Dokłada do zamówień”. 3) Jeśli jest z czym porównać: zarobek lokalu w dni promocji wyższy niż normalnie o więcej niż wahania – „Opłaca się”; w granicach wahań, ale z wartością nowych klientów już powyżej – „Opłaca się z czasem”; niższy o więcej niż wahania – „Nie opłaca się”; w pozostałych przypadkach – „Nie widać efektu”. 4) Gdy historii jeszcze brak (np. nagroda za kolejne zamówienie, która działa z opóźnieniem) – szacujemy z progu opłacalności.`],
  ['Jak dostać najpewniejszy wynik', 'Puszczajcie jedną promocję naraz i najlepiej co drugi tydzień (np. co drugi weekend przez 4–6 tygodni). Wtedy pogoda, wypłaty i sezon rozkładają się po równo na dni z promocją i bez niej. Gdy działa kilka promocji jednocześnie, widać tylko ich wspólny efekt.'],
  ['Przykład', 'Zwykle w sobotę i niedzielę lokal zarabia po surowcach ok. 6 000 zł, wahania ±400 zł. W weekend z „drugim burgerem za 5 zł” było tyle samo zamówień, ale zarobek 5 200 zł. To o 800 zł mniej – więcej niż wahania, więc „Nie opłaca się”: klienci, którzy i tak by przyszli, po prostu zapłacili mniej.'],
]
