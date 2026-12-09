'use client'

import { fixedCostsForPeriod, type FullPeriodReport } from '@/lib/analytics'
import { useFixedCosts } from './use-fixed-costs'
import { HowTo, LoadState, Section, ViewHeader, useAnalytics } from './analytics-parts'
import { ProfitPanel, ProfitTileSkeleton, usePeriodReport, useProfitPeriod, type ProfitMode } from './profit-snapshot'
import { DailyProfitChart } from './daily-profit-chart'
import { ChannelsSection } from './channels-section'
import { DiscountsSection } from './discounts-section'
import { ProductRanking } from './product-ranking'
import { MonthForecast } from './month-forecast'

const HOW_TO: Array<[string, string]> = [
  ['Sprzedaż', 'Ile zapłacili klienci za jedzenie, już po rabatach i zwrotach. Bez opłat za dostawę.'],
  ['Surowce', 'Ile kosztowało jedzenie i opakowania, które wydałeś. Liczymy z receptur. Gdy produkt nie ma receptury, zgadujemy: ' + 'cena z menu × procent food cost.'],
  ['Zostaje po surowcach (marża)', 'Sprzedaż minus surowce. To zielona część słupków na wykresie „Dzień po dniu”. Gdy nie wpisałeś reklam, jest równa zyskowi.'],
  ['Reklamy', 'Tylko to, co wpisałeś w „Kampanie” jako wydane danego dnia. Budżet kampanii nie jest tu liczony.'],
  ['Zysk', 'Sprzedaż minus surowce minus reklamy. Nie zawiera pensji, czynszu i prądu.'],
  ['Na czysto', 'Pojawia się, gdy wpiszesz coś w „Koszty stałe”. To zysk minus pensje, czynsz, prąd itp. Kwoty miesięczne rozkładamy na dni wybranego okresu.'],
  ['Yummy Club', 'Sprzedaż z zamówień złożonych przez klubowiczów (z kontem w klubie), z każdego źródła: kasy, strony i aplikacji. Widać ją w widoku „Obrót” i jako żółtą część pasków w „Skąd są zamówienia”.'],
  ['Kiedy liczby się odświeżają', 'Raport liczy się raz i czeka. Przelicza się dopiero, gdy coś się zmieni: nowe lub zmienione zamówienie, receptura, cena składnika, kampania albo wydatek. Bez zmian – nic się nie przelicza.'],
]

export function ProfitView({ onOpen }: { onOpen?: (id: string) => void }) {
  const period = useProfitPeriod()
  const { data, error, isLoading, isValidating } = usePeriodReport<FullPeriodReport>(period.key(true))
  const fixed = useFixedCosts()
  const forecastReport = useAnalytics(30).data
  const { monthly: fixedMonthly } = fixedCostsForPeriod(fixed.data?.costs, 30)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ViewHeader title="Zysk i sprzedaż" description="Ile sprzedałeś, ile poszło na jedzenie i reklamy, i ile zostało w kieszeni. Okres i widok zmieniasz w ciemnym kaflu." />
      <HowTo items={HOW_TO} />
      {data
        ? <ProfitPanel period={period} data={data} busy={isLoading || isValidating} onOpen={onOpen} />
        : error ? <LoadState error={error} loading={false} /> : <ProfitTileSkeleton />}
      {data && <ProfitBody data={data} mode={period.mode} />}
      {forecastReport && <MonthForecast report={forecastReport} fixedMonthly={fixedMonthly} />}
    </div>
  )
}

function ProfitBody({ data, mode }: { data: FullPeriodReport; mode: ProfitMode }) {

  const channels = <ChannelsSection channels={data.channels} range={data.range} />
  const discounts = <DiscountsSection kinds={data.discountKinds} range={data.range} />
  const daily = (
    <Section title="Dzień po dniu" description="Każdy słupek to sprzedaż jednego dnia. Szara część poszła na surowce, zielona została. Najedź lub dotknij słupka, żeby zobaczyć kwoty.">
      <DailyProfitChart daily={data.daily} />
    </Section>
  )

  return (
    <>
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

