'use client'

import { useMemo, useState } from 'react'
import useSWR from 'swr'
import { AlertTriangle, CheckCircle2, ChevronDown, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { COSTS_KEY, LOW_MARGIN_PERCENT, jsonFetcher, marginPercent, type CostsData } from '@/lib/analytics'
import { PERFORMANCE_HOW_TO, explainVerdict } from '@/lib/promotion-performance'
import { PromotionComparisonTable, VerdictPill, usePromotionPerformance } from '../marketing/promotion-results'
import { LoadState, Section, Stat, ViewHeader, formatCount, formatMoney, formatPercent, inputClass, labelClass } from './analytics-parts'

type Item = { key: string; name: string; productId: string; category: string | null; price: number; cost: number; estimated: boolean }
const parse = (value: string) => Number(value.replace(',', '.')) || 0

export function PromoCalculator() {
  const { data, error, isLoading } = useSWR<CostsData>(COSTS_KEY, jsonFetcher, { revalidateOnFocus: false })
  const items = useMemo<Item[]>(() => {
    if (!data) return []
    return data.costs.map((c) => {
      const product = data.products.find((p) => p.id === c.product_id)
      const variant = data.variants.find((v) => v.id === c.variant_id)
      const price = variant?.price ?? product?.price ?? 0
      return {
        key: `${c.product_id}:${c.variant_id ?? ''}`, productId: c.product_id, category: product?.category ?? null,
        name: `${product?.name ?? c.product_id}${variant ? ` · ${variant.name}` : ''}`, price,
        cost: c.has_recipe ? c.cost ?? 0 : (price * data.foodCostPercent) / 100, estimated: !c.has_recipe,
      }
    }).filter((i) => i.price > 0)
  }, [data])

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ViewHeader title="Opłacalność promocji" description="Na górze: jak sprzedają się Twoje promocje w prawdziwych zamówieniach. Niżej: kalkulator, żeby sprawdzić nowy rabat, zanim go włączysz. Tu nic się nie zapisuje." />
      <PromotionSalesResults />
      <LoadState error={error} loading={isLoading && !data} />
      {data && (
        <>
          <Calculator items={items} />
          <ActivePromotionsCheck data={data} items={items} />
        </>
      )}
    </div>
  )
}

function Calculator({ items }: { items: Item[] }) {
  const [mode, setMode] = useState<'percent' | 'bundle'>('percent')
  const [picked, setPicked] = useState<string[]>([])
  const [discount, setDiscount] = useState('20')
  const [bundlePrice, setBundlePrice] = useState('')
  const [baseVolume, setBaseVolume] = useState('100')
  const [uplift, setUplift] = useState('30')

  const chosen = picked.map((key) => items.find((i) => i.key === key)).filter((i): i is Item => Boolean(i))
  const listPrice = chosen.reduce((s, i) => s + i.price, 0)
  const cost = chosen.reduce((s, i) => s + i.cost, 0)
  const promoPrice = mode === 'percent' ? listPrice * (1 - Math.min(100, parse(discount)) / 100) : parse(bundlePrice)
  const before = listPrice - cost
  const after = promoPrice - cost
  const marginAfter = marginPercent(promoPrice, cost)
  const volume = parse(baseVolume)
  const promoVolume = volume * (1 + parse(uplift) / 100)
  const breakEvenUplift = after > 0 ? (before / after - 1) * 100 : null
  const delta = promoVolume * after - volume * before
  const tone = !chosen.length ? null : after <= 0 ? 'bad' : marginAfter < LOW_MARGIN_PERCENT || delta < 0 ? 'warn' : 'good'

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[1fr_1.1fr]">
      <Section title="Ustawienia">
        <div className="flex flex-col gap-3">
          <div role="radiogroup" aria-label="Rodzaj promocji" className="inline-flex self-start rounded-xl bg-zinc-100 p-1">
            {(['percent', 'bundle'] as const).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={cn('rounded-lg px-3 py-1.5 text-xs font-bold', mode === m ? 'bg-white shadow-sm' : 'text-zinc-500')}>
                {m === 'percent' ? 'Rabat w %' : 'Zestaw za stałą cenę'}
              </button>
            ))}
          </div>
          <label className={labelClass}>{mode === 'percent' ? '1. Wybierz produkty z rabatem' : '1. Wybierz produkty do zestawu'}
            <select className={inputClass} value="" onChange={(e) => e.target.value && setPicked((p) => [...p, e.target.value])}>
              <option value="">Dodaj produkt…</option>
              {items.map((i) => <option key={i.key} value={i.key}>{`${i.name} – ${formatMoney(i.price)}`}</option>)}
            </select>
          </label>
          {chosen.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {chosen.map((i, index) => (
                <li key={`${i.key}-${index}`} className="inline-flex items-center gap-1 rounded-lg bg-zinc-100 py-1 pl-2 pr-1 text-xs font-semibold text-zinc-700">
                  {i.name}{i.estimated && <span className="text-zinc-400">(szac.)</span>}
                  <button type="button" aria-label={`Usuń ${i.name}`} className="rounded p-0.5 hover:bg-zinc-200" onClick={() => setPicked((p) => p.filter((_, x) => x !== index))}><X className="size-3" aria-hidden="true" /></button>
                </li>
              ))}
            </ul>
          )}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {mode === 'percent'
              ? <label className={labelClass}>Rabat %<input className={inputClass} inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} /></label>
              : <label className={labelClass}>Cena zestawu<input className={inputClass} inputMode="decimal" value={bundlePrice} onChange={(e) => setBundlePrice(e.target.value)} placeholder={listPrice ? listPrice.toFixed(2) : ''} /></label>}
            <label className={labelClass}>Ile sprzedajesz zwykle (szt.)<input className={inputClass} inputMode="numeric" value={baseVolume} onChange={(e) => setBaseVolume(e.target.value)} /></label>
            <label className={labelClass}>O ile % więcej sprzedasz z rabatem<input className={inputClass} inputMode="decimal" value={uplift} onChange={(e) => setUplift(e.target.value)} /></label>
          </div>
        </div>
      </Section>
      <Section title="Wynik">
        {!chosen.length ? <p className="text-sm text-zinc-500">Wybierz produkty po lewej.</p> : (
          <div className="flex flex-col gap-3">
            <div className={cn('flex items-start gap-2 rounded-xl p-3 text-sm', tone === 'good' ? 'bg-emerald-50 text-emerald-800' : tone === 'warn' ? 'bg-amber-50 text-amber-800' : 'bg-red-50 text-red-800')}>
              {tone === 'good' ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
              <p>{tone === 'bad' ? 'Za tanio – na każdej sztuce tracisz pieniądze.' : marginAfter < LOW_MARGIN_PERCENT ? `Po rabacie zostaje tylko ${formatPercent(marginAfter)} ceny – mniej niż bezpieczne ${LOW_MARGIN_PERCENT}%.` : delta < 0 ? 'Nawet jeśli sprzedasz tyle więcej, zarobisz mniej niż bez rabatu.' : 'Opłaca się – zarobisz więcej niż bez rabatu.'}</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Stat label="Cena z rabatem" value={`${formatMoney(promoPrice)}`} hint={`z ${formatMoney(listPrice)}`} />
              <Stat label="Surowce" value={formatMoney(cost)} hint={chosen.some((i) => i.estimated) ? 'część zgadywana – brak receptury' : 'z receptur'} />
              <Stat label="Zostaje z 1 sztuki" value={formatMoney(after)} hint={`bez rabatu: ${formatMoney(before)}`} tone={after <= 0 ? 'bad' : undefined} />
              <Stat label="Ile więcej musisz sprzedać" value={breakEvenUplift === null ? 'nie da się' : `+${formatPercent(breakEvenUplift)}`} hint="żeby zarobić tyle co bez rabatu" />
              <Stat label="Zarobisz bez rabatu" value={formatMoney(volume * before)} hint={`${formatCount(volume)} szt.`} />
              <Stat label="Zarobisz z rabatem" value={formatMoney(promoVolume * after)} hint={`${formatCount(promoVolume)} szt. · ${delta >= 0 ? '+' : ''}${formatMoney(delta)}`} tone={delta >= 0 ? 'good' : 'bad'} />
            </div>
          </div>
        )}
      </Section>
    </div>
  )
}

type Promo = CostsData['promotions'][number]

/** Rewards (n-th item, next order) give one item at a special price; percent promotions lower every covered item. */
const isReward = (promo: Promo) => promo.kind === 'nth_item' || promo.kind === 'next_order'

/** Price the customer pays for one discounted unit. */
function discountedPrice(promo: Promo, price: number) {
  if (isReward(promo) && promo.reward_price !== null) return Math.min(price, promo.reward_price)
  if (promo.discount_percent) return price * (1 - promo.discount_percent / 100)
  return price
}

function rewardLabel(promo: Promo) {
  if (promo.reward_price === 0 || (promo.reward_price === null && (promo.discount_percent ?? 0) >= 100)) return 'gratis'
  if (promo.reward_price !== null) return `za ${formatMoney(promo.reward_price)}`
  return `-${formatPercent(promo.discount_percent)}`
}

function describeDiscount(promo: Promo) {
  const nth = (promo.buy_quantity ?? 1) + 1
  if (promo.kind === 'nth_item') return `${nth}. sztuka ${rewardLabel(promo)}`
  if (promo.kind === 'next_order') return `Przy ${nth}. zamówieniu produkt ${rewardLabel(promo)}`
  return `-${formatPercent(promo.discount_percent)} na produkty`
}

type Unit = Item & { promoPrice: number; left: number; given: number; margin: number | null }

function UnitMath({ unit, reward }: { unit: Unit; reward: boolean }) {
  return (
    <span className="text-xs">
      <span className="font-semibold text-zinc-800">{unit.name}{unit.estimated && <span className="font-normal text-zinc-400"> (szac.)</span>}</span>
      <span className="block text-zinc-500">
        {reward
          ? `klient płaci ${formatMoney(unit.promoPrice)}, surowce ${formatMoney(unit.cost)} → jedna nagroda kosztuje Cię ${formatMoney(Math.max(0, -unit.left))}`
          : `klient płaci ${formatMoney(unit.promoPrice)} − surowce ${formatMoney(unit.cost)} = zostaje ${formatMoney(unit.left)} (bez rabatu ${formatMoney(unit.price - unit.cost)})`}
      </span>
    </span>
  )
}

function ActivePromotionsCheck({ data, items }: { data: CostsData; items: Item[] }) {
  const categoryOf = new Map(data.products.map((p) => [p.id, p.category_id ?? '']))
  const rows = data.promotions.filter((p) => p.discount_percent || p.reward_price !== null).map((promo) => {
    const scoped = items.filter((i) => promo.product_ids.includes(i.productId) || promo.category_ids.includes(categoryOf.get(i.productId) ?? ''))
    const units: Unit[] = scoped.map((i) => {
      const price = discountedPrice(promo, i.price)
      return { ...i, promoPrice: price, left: price - i.cost, given: i.price - price, margin: marginPercent(price, i.cost) }
    })
    const weakest = units.reduce<Unit | null>((w, i) => (!w || i.left < w.left ? i : w), null)
    return {
      promo, reward: isReward(promo), units, weakest,
      losing: units.filter((i) => i.left <= 0).length,
      low: units.filter((i) => i.left > 0 && (i.margin ?? 0) < LOW_MARGIN_PERCENT).length,
    }
  })
  return (
    <Section
      title="Ile kosztuje Cię promocja na jednej sztuce"
      description="To tylko rachunek na jednym produkcie, z receptur. Czy promocja się opłaca, mówi ocena w tabeli wyżej – ona liczy całe prawdziwe zamówienia."
    >
      {!rows.length ? <p className="rounded-xl bg-zinc-50 px-3 py-4 text-center text-sm text-zinc-500">Teraz nie ma żadnej włączonej promocji z obniżką ceny.</p> : (
        <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {rows.map((r) => (
            <li key={r.promo.id} className="flex min-w-0 flex-col gap-2 rounded-xl border border-zinc-200/80 p-3">
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                <p className="min-w-0 break-words text-sm font-bold text-zinc-900">{r.promo.title}<span className="block text-[11px] font-normal text-zinc-400">{`${describeDiscount(r.promo)} · ${formatCount(r.units.length)} prod.`}</span></p>
                {!r.units.length ? <span className="text-xs text-zinc-500">Brak produktów z ceną</span> : r.reward ? (
                  <span className="text-xs font-bold text-zinc-700">{`Nagroda kosztuje ${r.units.length > 1 ? 'do ' : ''}${formatMoney(Math.max(0, -(r.weakest?.left ?? 0)))}`}</span>
                ) : (
                  <span className={cn('text-xs font-bold', r.losing ? 'text-red-600' : r.low ? 'text-amber-600' : 'text-emerald-600')}>
                    {r.losing ? `Na ${r.losing} prod. tracisz` : r.low ? `Na ${r.low} prod. zarabiasz mało` : 'Na każdym zarabiasz'}
                  </span>
                )}
              </div>
              {r.weakest && (
                <div className="flex min-w-0 flex-col gap-0.5 rounded-lg bg-zinc-50 p-2.5">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-zinc-400">{r.reward ? (r.units.length > 1 ? 'Najdroższa nagroda' : 'Nagroda') : 'Najmniej zarabiasz na'}</span>
                  <UnitMath unit={r.weakest} reward={r.reward} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <HowItWorks title="Jak czytać ten rachunek" items={[
        ['Rabat w %', `pokazujemy produkt, na którym po rabacie zostaje Ci najmniej pieniędzy. Jeśli nawet na nim zarabiasz, zarabiasz na wszystkich. Bezpiecznie, gdy zostaje min. ${LOW_MARGIN_PERCENT}% ceny.`],
        ['Nagroda (np. frytki gratis przy 2. zamówieniu)', 'to nie rabat w %, tylko prezent. Na samym prezencie zawsze tracisz – pokazujemy, ile kosztuje jedna wydana nagroda. Opłaca się, jeśli dzięki niej klient wraca i zostawia resztę zamówienia.'],
      ]} />
    </Section>
  )
}

function PromotionSalesResults() {
  const [days, setDays] = useState(30)
  const { data, error } = usePromotionPerformance(days)
  return (
    <Section title="Czy promocje sprzedają – prawdziwe zamówienia" description="Wyniki z wydanych zamówień (bez anulowanych), w których promocja faktycznie obniżyła cenę. Porównanie z tak samo długim okresem wcześniej.">
      <div role="radiogroup" aria-label="Okres" className="mb-3 inline-flex rounded-xl bg-zinc-100 p-1">
        {[7, 30, 90].map((d) => (
          <button key={d} type="button" role="radio" aria-checked={days === d} onClick={() => setDays(d)} className={cn('rounded-lg px-3 py-1.5 text-xs font-bold', days === d ? 'bg-white shadow-sm' : 'text-zinc-500')}>{`${d} dni`}</button>
        ))}
      </div>
      {error ? <p className="text-sm text-red-700">{error.message}</p> : !data ? <div className="h-24 animate-pulse rounded-xl bg-zinc-100" /> : (
        <>
          {!data.promotions.length ? <p className="rounded-xl bg-zinc-50 px-3 py-4 text-center text-sm text-zinc-500">Brak promocji z zamówieniami w tym okresie.</p> : (
            <ul className="flex flex-col gap-3">
              {data.promotions.map((r) => (
                <li key={r.id} className="flex min-w-0 flex-col gap-3 rounded-xl border border-zinc-200/80 p-3 sm:p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="min-w-0 break-words text-sm font-bold text-zinc-900">{r.title}{!r.active && <span className="ml-1 text-[11px] font-semibold text-zinc-400">(wyłączona)</span>}</p>
                    <VerdictPill result={r} />
                  </div>
                  <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                    <Cell label="Zamówień" value={formatCount(r.orders)} hint={`wcześniej ${formatCount(r.previousOrders)}`} />
                    <Cell label="Oddany rabat" value={formatMoney(r.discount)} />
                    <Cell label="Śr. koszyk" value={r.avgBasket === null ? '–' : formatMoney(r.avgBasket)} />
                    <Cell label="Zostaje na zam." value={r.profitPerOrder === null ? '–' : formatMoney(r.profitPerOrder)} bad={r.profit <= 0 && r.orders > 0} />
                    <Cell label="Próg" value={r.breakEvenShare === null ? '–' : formatPercent(r.breakEvenShare)} />
                    <Cell label="Nowi klienci" value={r.newCustomerShare === null ? '–' : formatPercent(r.newCustomerShare)} />
                  </dl>
                  <p className="text-pretty text-xs leading-snug text-zinc-700">{explainVerdict(r, data.totals.profitPerOrderWithout)}</p>
                  {r.comparison && <div className="min-w-0 rounded-lg bg-zinc-50 p-2.5"><PromotionComparisonTable result={r} /></div>}
                </li>
              ))}
            </ul>
          )}
          {data.totals.profitPerOrderWithout !== null && <p className="mt-3 text-pretty text-xs text-zinc-500">{`Punkt odniesienia – zwykłe zamówienie bez żadnej promocji: koszyk ${formatMoney(data.totals.avgBasketWithout ?? 0)}, zostaje ${formatMoney(data.totals.profitPerOrderWithout)} po surowcach.`}</p>}
          <HowItWorks items={PERFORMANCE_HOW_TO} />
        </>
      )}
    </Section>
  )
}

function Cell({ label, value, hint, bad }: { label: string; value: string; hint?: string; bad?: boolean }) {
  return (
    <div className="min-w-0 rounded-lg bg-zinc-50 px-2.5 py-2">
      <dt className="text-[11px] leading-tight text-zinc-500">{label}</dt>
      <dd className={cn('truncate text-sm font-bold tabular-nums text-zinc-900', bad && 'text-red-600')}>{value}</dd>
      {hint && <dd className="truncate text-[10px] text-zinc-400">{hint}</dd>}
    </div>
  )
}

function HowItWorks({ items, title = 'Jak to liczymy' }: { items: Array<[string, string]>; title?: string }) {
  return (
    <details className="group mt-3 rounded-xl bg-zinc-50 text-xs text-zinc-600">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-xl p-3 font-bold text-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown className="size-4 shrink-0 text-zinc-500 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <dl className="grid gap-1.5 px-3 pb-3">
        {items.map(([term, desc]) => (
          <div key={term} className="text-pretty"><dt className="inline font-bold text-zinc-800">{`${term}: `}</dt><dd className="inline">{desc}</dd></div>
        ))}
      </dl>
    </details>
  )
}
