'use client'

import { useState } from 'react'
import { Info } from 'lucide-react'
import { cn } from '@/lib/utils'
import { fixedCostsForPeriod, ratio, type FullPeriodReport } from '@/lib/analytics'
import { useFixedCosts } from './use-fixed-costs'
import { LoadState, Section, formatMoney, formatPercent, useAnalytics } from './analytics-parts'
import { ProfitPanel, ProfitTileSkeleton, usePeriodReport, useProfitPeriod } from './profit-snapshot'
import { DailyProfitChart } from './daily-profit-chart'
import { ChannelsSection } from './channels-section'
import { DiscountsSection } from './discounts-section'
import { ProductRanking } from './product-ranking'
import { MonthForecast } from './month-forecast'
import { ScheduledRevenuePanel, useScheduledRevenue } from '../scheduled-revenue-panel'

type DetailTab = 'trend' | 'vat-channels' | 'discounts' | 'products' | 'scheduled'

const DETAIL_TABS: Array<{ id: DetailTab; label: string }> = [
  { id: 'trend', label: 'Wykres i prognoza' },
  { id: 'vat-channels', label: 'VAT i kanały' },
  { id: 'discounts', label: 'Rabaty' },
  { id: 'products', label: 'Produkty' },
]

const HOW_TO: Array<[string, string]> = [
  ['Obrót (po zwrotach)', 'Pełna kwota zapłacona przez klientów ze wszystkich nieanulowanych zamówień (jedzenie, opakowania i dostawy) po odjęciu rabatów i zwrotów. Liczy się tak samo jak w Raportach miesięcznych i Statystykach klubu.'],
  ['Sprzedaż (jedzenie i opakowania)', 'Obrót pomniejszony o opłaty za dostawę. Od tej kwoty liczymy marżę na surowcach i zysk.'],
  ['Podatki (VAT)', 'Rozbicie obrotu brutto na netto bez VAT oraz należny podatek VAT wg stawek z pozycji i dostaw (identycznie jak w Raportach dnia/miesiąca).'],
  ['Surowce', 'Ile kosztowało jedzenie i opakowania, które wydałeś. Liczymy z receptur. Gdy produkt nie ma receptury, szacujemy: cena z menu * procent food cost.'],
  ['Reklamy', 'Tylko to, co wpisałeś w „Kampanie” jako wydane danego dnia. Budżet kampanii nie jest tu liczony.'],
  ['Zysk', 'Sprzedaż minus surowce minus reklamy. Nie zawiera pensji, czynszu i prądu.'],
  ['Na czysto', 'Pojawia się, gdy wpiszesz coś w „Koszty stałe”. To zysk minus pensje, czynsz, prąd itp. Kwoty miesięczne rozkładamy na dni wybranego okresu.'],
  ['Okresy i daty', 'Zakres „Od - Do” liczy pełne dni kalendarzowe włącznie (np. cały listopad to 01.11 - 30.11). Użyj skrótu „Poprz. mies.” lub „Ten mies.”, żeby porównać dane 1:1 z Raportem miesięcznym.'],
]

export function ProfitView({ onOpen }: { onOpen?: (id: string) => void }) {
  const period = useProfitPeriod()
  const { data, error, isLoading, isValidating } = usePeriodReport<FullPeriodReport>(period.key(true))
  const fixed = useFixedCosts()
  const forecastReport = useAnalytics(30).data
  const { monthly: fixedMonthly } = fixedCostsForPeriod(fixed.data?.costs, 30)
  const { data: scheduled } = useScheduledRevenue(true)
  const hasScheduled = Boolean(scheduled && scheduled.totalCount > 0)
  const [tab, setTab] = useState<DetailTab>('trend')
  const activeTab: DetailTab = tab === 'scheduled' && !hasScheduled ? 'trend' : tab
  const [showHelp, setShowHelp] = useState(false)
  const tabs = hasScheduled && scheduled
    ? [...DETAIL_TABS, { id: 'scheduled' as const, label: `Zaplanowane (${scheduled.totalCount})` }]
    : DETAIL_TABS

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="sr-only">Zysk i sprzedaż</h2>
          <p className="text-sm font-medium text-zinc-600">
            Dane odpowiadają 1:1 Raportom miesięcznym. Wybierz okres w karcie poniżej.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowHelp((v) => !v)}
          aria-expanded={showHelp}
          className={cn(
            'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-colors',
            showHelp
              ? 'border-sky-200 bg-sky-50 text-sky-800'
              : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900',
          )}
        >
          <Info className="size-3.5" aria-hidden="true" />
          {showHelp ? 'Ukryj słownik' : 'Jak to liczymy?'}
        </button>
      </div>

      {showHelp && (
        <div className="rounded-2xl border border-sky-100 bg-sky-50/70 p-4 text-xs text-sky-950 sm:p-5">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 md:grid-cols-2">
            {HOW_TO.map(([term, text]) => (
              <div key={term}>
                <dt className="font-bold text-sky-950">{term}</dt>
                <dd className="mt-0.5 text-pretty leading-relaxed text-sky-900/80">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {data
        ? <ProfitPanel period={period} data={data} busy={isLoading || isValidating} onOpen={onOpen} />
        : error ? <LoadState error={error} loading={false} /> : <ProfitTileSkeleton />}

      {data && (
        <>
          <div
            role="tablist"
            aria-label="Szczegóły wyniku"
            className="flex gap-1 overflow-x-auto rounded-2xl border border-zinc-200/80 bg-zinc-100/90 p-1 [scrollbar-width:none]"
          >
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={activeTab === t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  'h-9 flex-1 shrink-0 whitespace-nowrap rounded-xl px-3.5 text-xs font-bold transition-all sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                  activeTab === t.id ? 'bg-white text-zinc-900 shadow-sm' : t.id === 'scheduled' ? 'text-sky-700 hover:text-sky-900' : 'text-zinc-500 hover:text-zinc-800',
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          {activeTab === 'trend' && (
            <div className="flex flex-col gap-4">
              <Section
                title="Dzień po dniu"
                description="Każdy słupek to sprzedaż jednego dnia (bez dostaw). Szara część poszła na surowce, zielona została."
              >
                <DailyProfitChart daily={data.daily} />
              </Section>
              {forecastReport && <MonthForecast report={forecastReport} fixedMonthly={fixedMonthly} />}
            </div>
          )}

          {activeTab === 'vat-channels' && (
            <div className="flex flex-col gap-4">
              <VatBreakdownSection data={data} />
              <ChannelsSection channels={data.channels} range={data.range} />
            </div>
          )}

          {activeTab === 'discounts' && (
            <DiscountsSection kinds={data.discountKinds} range={data.range} />
          )}

          {activeTab === 'products' && (
            <ProductRanking products={data.products} range={data.range} />
          )}

          {activeTab === 'scheduled' && scheduled && (
            <ScheduledRevenuePanel scheduled={scheduled} />
          )}
        </>
      )}
    </div>
  )
}

function VatBreakdownSection({ data }: { data: FullPeriodReport }) {
  const { summary } = data
  const turnover = Math.round((summary.net + summary.deliveryFees) * 100) / 100
  const vatRows = summary.vat ?? []
  const taxTotal = summary.vatTax ?? 0
  const netNoVat = summary.vatNet ?? Math.max(0, turnover - taxTotal)
  const netShare = ratio(netNoVat * 100, turnover) ?? 0
  const taxShare = ratio(taxTotal * 100, turnover) ?? 0

  return (
    <Section
      title="Podatki VAT i netto"
      description="Podział obrotu brutto (po zwrotach, z dostawą) na wartość netto oraz należny podatek VAT."
      aside={(
        <span className="shrink-0 text-right tabular-nums">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">Obrót brutto</span>
          <span className="text-sm font-black text-zinc-900 sm:text-base">{formatMoney(turnover)}</span>
        </span>
      )}
    >
      <div className="flex flex-col gap-3">
        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-zinc-100" role="img" aria-label={`Netto ${formatMoney(netNoVat)}, VAT ${formatMoney(taxTotal)}`}>
          {turnover > 0 && (
            <>
              <div className="bg-zinc-800" style={{ width: `${Math.min(100, netShare)}%` }} />
              <div className="bg-amber-400" style={{ width: `${Math.min(100, taxShare)}%` }} />
            </>
          )}
        </div>

        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="flex items-center justify-between rounded-xl border border-zinc-100 bg-zinc-50/70 px-3.5 py-2.5">
            <dt className="flex items-center gap-2 text-xs font-bold text-zinc-600">
              <span className="size-2.5 rounded-full bg-zinc-800" aria-hidden="true" />
              Netto (bez VAT)
            </dt>
            <dd className="text-sm font-black tabular-nums text-zinc-900 sm:text-base">{formatMoney(netNoVat)}</dd>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-amber-200/60 bg-amber-50/70 px-3.5 py-2.5">
            <dt className="flex items-center gap-2 text-xs font-bold text-amber-900">
              <span className="size-2.5 rounded-full bg-amber-400" aria-hidden="true" />
              Podatek VAT razem
            </dt>
            <dd className="text-sm font-black tabular-nums text-amber-950 sm:text-base">{formatMoney(taxTotal)}</dd>
          </div>
        </dl>

        {vatRows.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-zinc-100">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-zinc-100 bg-zinc-50/70 text-left text-[11px] uppercase tracking-wide text-zinc-400">
                  <th className="px-3 py-2 font-bold">Stawka</th>
                  <th className="px-3 py-2 text-right font-bold">Netto</th>
                  <th className="px-3 py-2 text-right font-bold">VAT</th>
                  <th className="px-3 py-2 text-right font-bold">Brutto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {vatRows.map((row) => (
                  <tr key={row.vat}>
                    <td className="px-3 py-2.5 font-bold text-zinc-800">{`VAT ${row.vat} (${row.rate}%)`}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-zinc-600">{formatMoney(row.net)}</td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-amber-800">{formatMoney(row.tax)}</td>
                    <td className="px-3 py-2.5 text-right font-bold tabular-nums text-zinc-900">{formatMoney(row.gross)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Section>
  )
}
