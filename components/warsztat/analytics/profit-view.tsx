'use client'

import { fixedCostsForPeriod, type FullPeriodReport } from '@/lib/analytics'
import { useFixedCosts } from './use-fixed-costs'
import { HowTo, LoadState, Section, ViewHeader, formatMoney, useAnalytics } from './analytics-parts'
import { ProfitPanel, ProfitTileSkeleton, usePeriodReport, useProfitPeriod, type ProfitMode } from './profit-snapshot'
import { DailyProfitChart } from './daily-profit-chart'
import { ChannelsSection } from './channels-section'
import { DiscountsSection } from './discounts-section'
import { ProductRanking } from './product-ranking'
import { MonthForecast } from './month-forecast'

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

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ViewHeader title="Zysk i sprzedaż" description="Pełny obrót, podatki VAT, promocje, koszty surowców i wynik lokalu. Zakres dat ustawisz w ciemnym kaflu (odpowiada 1:1 Raportom miesięcznym)." />
      <HowTo items={HOW_TO} />
      {data
        ? <ProfitPanel period={period} data={data} busy={isLoading || isValidating} onOpen={onOpen} />
        : error ? <LoadState error={error} loading={false} /> : <ProfitTileSkeleton />}
      {data && <ProfitBody data={data} mode={period.mode} />}
      {forecastReport && <MonthForecast report={forecastReport} fixedMonthly={fixedMonthly} />}
    </div>
  )
}

function VatBreakdownSection({ data }: { data: FullPeriodReport }) {
  const { summary } = data
  const turnover = Math.round((summary.net + summary.deliveryFees) * 100) / 100
  const vatRows = summary.vat ?? []
  const taxTotal = summary.vatTax ?? 0
  const netNoVat = summary.vatNet ?? Math.max(0, turnover - taxTotal)
  return (
    <Section title="Podatki VAT i rozbicie obrotu" description="Dokładne rozbicie obrotu brutto na wartość netto i podatek VAT według stawek z menu oraz dostaw.">
      <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl bg-zinc-50 p-3">
          <dt className="text-[11px] font-bold text-zinc-500">Obrót brutto</dt>
          <dd className="mt-1 text-base font-black tabular-nums text-zinc-900">{formatMoney(turnover)}</dd>
        </div>
        <div className="rounded-xl bg-zinc-50 p-3">
          <dt className="text-[11px] font-bold text-zinc-500">Netto bez VAT</dt>
          <dd className="mt-1 text-base font-black tabular-nums text-zinc-900">{formatMoney(netNoVat)}</dd>
        </div>
        <div className="rounded-xl bg-amber-50 p-3">
          <dt className="text-[11px] font-bold text-amber-800">Podatek VAT razem</dt>
          <dd className="mt-1 text-base font-black tabular-nums text-amber-900">{formatMoney(taxTotal)}</dd>
        </div>
        <div className="rounded-xl bg-red-50/70 p-3">
          <dt className="text-[11px] font-bold text-primary">Promocje i rabaty</dt>
          <dd className="mt-1 text-base font-black tabular-nums text-zinc-900">{formatMoney(summary.discounts)}</dd>
        </div>
      </dl>
      {vatRows.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-[11px] uppercase tracking-wide text-zinc-400">
                <th className="py-1.5 pr-3 font-bold">Stawka</th>
                <th className="py-1.5 pr-3 text-right font-bold">Netto</th>
                <th className="py-1.5 pr-3 text-right font-bold">VAT</th>
                <th className="py-1.5 text-right font-bold">Brutto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {vatRows.map((row) => (
                <tr key={row.vat}>
                  <td className="py-2 pr-3 font-bold text-zinc-800">{`VAT ${row.vat} (${row.rate}%)`}</td>
                  <td className="py-2 pr-3 text-right tabular-nums text-zinc-700">{formatMoney(row.net)}</td>
                  <td className="py-2 pr-3 text-right font-semibold tabular-nums text-amber-800">{formatMoney(row.tax)}</td>
                  <td className="py-2 text-right font-bold tabular-nums text-zinc-900">{formatMoney(row.gross)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  )
}

function ProfitBody({ data, mode }: { data: FullPeriodReport; mode: ProfitMode }) {

  const channels = <ChannelsSection channels={data.channels} range={data.range} />
  const discounts = <DiscountsSection kinds={data.discountKinds} range={data.range} />
  const vatSection = <VatBreakdownSection data={data} />
  const daily = (
    <Section title="Dzień po dniu" description="Każdy słupek to sprzedaż jednego dnia (bez dostaw). Szara część poszła na surowce, zielona została. Najedź lub dotknij słupka, żeby zobaczyć kwoty.">
      <DailyProfitChart daily={data.daily} />
    </Section>
  )

  return (
    <>
      {vatSection}
      {mode === 'turnover' ? (
        <>
          <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">{channels}{discounts}</div>
          {daily}
        </>
      ) : (
        <>
          {daily}
          <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">{channels}{discounts}</div>
        </>
      )}

      <ProductRanking products={data.products} range={data.range} />
    </>
  )
}

