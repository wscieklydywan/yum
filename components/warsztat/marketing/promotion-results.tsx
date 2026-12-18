'use client'

import useSWR from 'swr'
import { ChevronRight, TrendingDown, TrendingUp } from 'lucide-react'
import { cn } from '@/lib/utils'
import { jsonFetcher } from '@/lib/analytics'
import { STATS_SWR } from '@/lib/marketing-dashboard'
import { formatMoney } from '@/lib/marketing'
import { PROMOTION_PERFORMANCE_KEY, VERDICT, explainVerdict, type PromotionPerformance, type PromotionResult } from '@/lib/promotion-performance'
import { CompactValue } from './compact-value'

const count = new Intl.NumberFormat('pl-PL')
const pct = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 })

export function usePromotionPerformance(days = 30) {
  return useSWR<PromotionPerformance>(`${PROMOTION_PERFORMANCE_KEY}?days=${days}`, jsonFetcher, STATS_SWR)
}

const toneClass = {
  good: 'bg-emerald-50 text-emerald-700',
  warn: 'bg-amber-50 text-amber-700',
  bad: 'bg-red-50 text-red-700',
  muted: 'bg-zinc-100 text-zinc-600',
} as const

export function VerdictPill({ result, className }: { result: PromotionResult; className?: string }) {
  const verdict = VERDICT[result.verdict]
  return <span className={cn('inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-bold', toneClass[verdict.tone], className)}>{verdict.label}</span>
}

function Trend({ result }: { result: PromotionResult }) {
  if (!result.orders && !result.previousOrders) return null
  const diff = result.orders - result.previousOrders
  if (!diff) return <span className="text-[11px] text-zinc-400">tyle samo co wcześniej</span>
  const Icon = diff > 0 ? TrendingUp : TrendingDown
  return (
    <span className={cn('inline-flex items-center gap-0.5 text-[11px] font-semibold', diff > 0 ? 'text-emerald-600' : 'text-amber-600')}>
      <Icon className="size-3" aria-hidden="true" />
      {`${diff > 0 ? '+' : ''}${count.format(diff)} zam. vs okres wcześniej`}
    </span>
  )
}

/** Compact "is it selling" block for a single promotion card. */
export function PromotionResultStrip({ result, days, avgWithout, regular }: { result: PromotionResult | undefined; days: number; avgWithout: number | null; regular: number | null }) {
  if (!result) return <p className="rounded-lg bg-zinc-50 px-3 py-2 text-xs text-zinc-500">{`Wyniki pojawią się po pierwszym wydanym zamówieniu z tą promocją.`}</p>
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-zinc-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wide text-zinc-500">{`Wynik · ostatnie ${days} dni`}</span>
        <VerdictPill result={result} />
      </div>
      {result.orders ? (
        <>
          <dl className="grid grid-cols-3 gap-2 text-center">
            <Metric label="Zamówień" value={count.format(result.orders)} />
            <Metric label="Oddany rabat" value={formatMoney(result.discount)} />
            <Metric label="Zostaje na zamówieniu" value={formatMoney(result.profitPerOrder ?? 0)} tone={result.profit <= 0 ? 'bad' : undefined} />
          </dl>
          <PromotionComparisonTable result={result} />
          <p className="text-pretty text-xs leading-snug text-zinc-700">{explainVerdict(result, regular)}</p>
          <p className="text-pretty text-[11px] leading-snug text-zinc-500">
            {`Śr. koszyk ${formatMoney(result.avgBasket ?? 0)}`}
            {avgWithout !== null && ` (bez promocji ${formatMoney(avgWithout)})`}
            {` · ${pct.format(result.share)}% wszystkich zamówień · `}
            <Trend result={result} />
          </p>
        </>
      ) : (
        <p className="text-xs text-zinc-500">{result.active ? 'Promocja jest włączona, ale nikt jeszcze z niej nie skorzystał. Sprawdź godziny, dni i czy klienci o niej wiedzą.' : explainVerdict(result, regular)}</p>
      )}
    </div>
  )
}

const dayLabel = new Intl.DateTimeFormat('pl-PL', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' })

/** Promo days vs the same weekdays without the promotion – the actual test of whether it pays. */
export function PromotionComparisonTable({ result }: { result: PromotionResult }) {
  const c = result.comparison
  if (!c) return null
  const basket = (t: { orders: number; revenue: number }) => (t.orders ? t.revenue / t.orders : 0)
  const rows: Array<[string, number, number, (v: number) => string, boolean]> = [
    ['Zamówień', c.actual.orders, c.baseline.orders, (v) => count.format(Math.round(v)), false],
    ['Utarg', c.actual.revenue, c.baseline.revenue, formatMoney, false],
    ['Śr. koszyk', basket(c.actual), basket(c.baseline), formatMoney, false],
    ['Zostaje po surowcach', c.actual.profit, c.baseline.profit, formatMoney, true],
  ]
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[11px] font-bold uppercase tracking-wide text-zinc-500">
        {`Cały lokal: dni z promocją vs zwykłe ${c.window ? `· tylko ${c.window}` : ''}`}
      </p>
      <table className="w-full text-xs tabular-nums">
        <thead>
          <tr className="text-[10px] text-zinc-500">
            <th scope="col" className="py-1 text-left font-semibold"><span className="sr-only">Miara</span></th>
            <th scope="col" className="whitespace-nowrap py-1 pl-2 text-right font-semibold">Z promocją</th>
            <th scope="col" className="whitespace-nowrap py-1 pl-2 text-right font-semibold">Zwykle</th>
            <th scope="col" className="whitespace-nowrap py-1 pl-2 text-right font-semibold">Różnica</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-200/70">
          {rows.map(([label, actual, base, fmt, key]) => {
            const diff = actual - base
            const significant = key ? Math.abs(diff) > c.noise : false
            return (
              <tr key={label} className={key ? 'font-bold' : undefined}>
                <th scope="row" className="py-1.5 pr-1 text-left leading-tight font-medium text-zinc-700">{label}</th>
                <td className="whitespace-nowrap py-1.5 pl-2 text-right text-zinc-900"><CompactValue>{fmt(actual)}</CompactValue></td>
                <td className="whitespace-nowrap py-1.5 pl-2 text-right text-zinc-500"><CompactValue>{fmt(base)}</CompactValue></td>
                <td className={cn('py-1 text-right', diff > 0 ? 'text-emerald-700' : diff < 0 ? 'text-red-600' : 'text-zinc-500', key && !significant && 'text-zinc-500')}>
                  <CompactValue>{`${diff > 0 ? '+' : diff < 0 ? '−' : ''}${fmt(Math.abs(diff))}`}</CompactValue>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="text-pretty text-[10px] leading-snug text-zinc-500">
        {`Dni: ${c.days.map((d) => dayLabel.format(new Date(`${d}T12:00:00Z`))).join(', ')}. „Zwykle” = te same dni tygodnia z poprzednich tygodni. Zwykłe wahania zarobku: ±${formatMoney(c.noise)}.`}
      </p>
    </div>
  )
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: 'bad' }) {
  return (
    <div className="min-w-0">
      <dd className={cn('truncate text-sm font-black tabular-nums text-zinc-900', tone === 'bad' && 'text-red-600')}><CompactValue>{value}</CompactValue></dd>
      <dt className="text-[10px] leading-tight text-zinc-500">{label}</dt>
    </div>
  )
}

/** Dashboard card: which promotions sell and earn, at a glance. */
export function PromotionsPulse({ onOpen, className }: { onOpen: (id: string) => void; className?: string }) {
  const { data, error } = usePromotionPerformance(30)
  const rows = data?.promotions ?? []
  const used = rows.filter((r) => r.orders > 0)
  return (
    <section aria-labelledby="mk-promo-pulse" className={cn('min-w-0 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-5', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id="mk-promo-pulse" className="text-sm font-extrabold text-zinc-900 sm:text-base">Czy promocje sprzedają i zarabiają</h3>
          <p className="mt-0.5 text-xs text-zinc-500">Ostatnie 30 dni · tylko wydane zamówienia, w których promocja obniżyła cenę</p>
        </div>
        <button type="button" onClick={() => onOpen('promo-calculator')} className="inline-flex shrink-0 items-center gap-0.5 text-xs font-bold text-primary hover:underline">
          Szczegóły<ChevronRight className="size-3.5" aria-hidden="true" />
        </button>
      </div>

      {error ? <p className="mt-3 text-sm text-red-700">{error.message}</p> : !data ? (
        <div className="mt-3 h-24 animate-pulse rounded-xl bg-zinc-100" />
      ) : !rows.length ? (
        <p className="mt-3 text-sm text-zinc-500">Brak włączonych promocji. Dodaj ją w zakładce Promocje i kody.</p>
      ) : (
        <>
          <dl className="mt-3 grid grid-cols-3 gap-2">
            <Summary label="Zamówień z promocją" value={count.format(used.reduce((s, r) => s + r.orders, 0))} hint={data.totals.orders ? `z ${count.format(data.totals.orders)} wszystkich` : undefined} />
            <Summary label="Oddany rabat" value={formatMoney(data.totals.discount)} hint={data.totals.revenue ? `${pct.format((data.totals.discount / (data.totals.revenue + data.totals.discount)) * 100)}% ceny katalogowej` : undefined} />
            <Summary label="Zostaje po surowcach" value={formatMoney(data.totals.profit)} hint={`z ${formatMoney(data.totals.revenue)} utargu`} tone={data.totals.profit < 0 ? 'bad' : undefined} />
          </dl>
          <ul className="mt-3 flex flex-col divide-y divide-zinc-100">
            {rows.slice(0, 5).map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-zinc-900">{r.title}{!r.active && <span className="ml-1.5 text-[11px] font-semibold text-zinc-400">(wyłączona)</span>}</p>
                  <p className="truncate text-[11px] text-zinc-500">{r.orders ? `${count.format(r.orders)} zam. · rabat ${formatMoney(r.discount)} · zostaje ${formatMoney(r.profitPerOrder ?? 0)}/zam.${data.totals.profitPerOrderWithout !== null ? ` (zwykłe ${formatMoney(data.totals.profitPerOrderWithout)})` : ''}` : 'brak zamówień z tą promocją'}</p>
                  {r.comparison ? (
                    <p className="truncate text-[11px] text-zinc-500">
                      {`Zarobek lokalu w dni promocji: ${formatMoney(r.comparison.actual.profit)} vs zwykle ${formatMoney(r.comparison.baseline.profit)} (${r.comparison.actual.profit >= r.comparison.baseline.profit ? '+' : '−'}${formatMoney(Math.abs(r.comparison.actual.profit - r.comparison.baseline.profit))})${r.comparison.laterValue ? ` · nowi klienci ${r.comparison.laterValue > 0 ? '+' : '−'}${formatMoney(Math.abs(r.comparison.laterValue))}` : ''}`}
                    </p>
                  ) : r.breakEvenShare !== null && r.breakEvenShare > 0 && <p className="truncate text-[11px] text-zinc-500">{`Próg opłacalności: ${pct.format(r.breakEvenShare)}% zamówień musi być dodatkowych${r.newCustomerShare !== null ? ` · nowi klienci ${pct.format(r.newCustomerShare)}%` : ''}`}</p>}
                </div>
                <VerdictPill result={r} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

function Summary({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'bad' }) {
  return (
    <div className="min-w-0 rounded-xl bg-zinc-50 px-2.5 py-2">
      <dd className={cn('truncate text-base font-black tabular-nums text-zinc-900', tone === 'bad' && 'text-red-600')}><CompactValue>{value}</CompactValue></dd>
      <dt className="text-[11px] leading-tight text-zinc-600">{label}</dt>
      {hint && <p className="truncate text-[10px] text-zinc-400">{hint}</p>}
    </div>
  )
}
