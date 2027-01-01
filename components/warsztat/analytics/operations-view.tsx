'use client'

import { useState } from 'react'
import { orderTypeLabel, ratio } from '@/lib/analytics'
import { AlertTriangle, Flame, Timer } from 'lucide-react'
import { Bar, DataTable, HowTo, LoadState, PeriodPicker, Section, ViewHeader, formatCount, formatMoney, formatPercent, useAnalytics } from './analytics-parts'
import { HeroPanel, Insight } from './hero-panel'

const STAGE_LABEL: Record<string, string> = { new: 'zanim kuchnia zaczęła', preparing: 'w trakcie robienia', ready: 'już gotowe', '-': 'nie wiadomo kiedy' }
const WHO_LABEL: Record<string, string> = { staff: 'obsługa', customer: 'klient', nieznane: '' }
const HOW_TO: Array<[string, string]> = [
  ['Czas robienia', 'Od kliknięcia „zaczynam” do „gotowe”. Zamówienia bez tych kliknięć pomijamy.'],
  ['9 na 10 zamówień', 'Tyle minut wystarczyło, żeby zrobić 9 z 10 zamówień. Pokazuje najgorsze chwile, a nie średnią.'],
  ['Spóźnione', 'Gotowe (dostawa: wydane kierowcy) ponad 5 minut po obiecanej godzinie. Obiecana = godzina na zamówieniu albo 15 min (odbiór) / 45 min (dostawa).'],
]
const minutes = (value: number | null) => (value === null ? '–' : `${formatCount(value)} min`)

type Operations = NonNullable<ReturnType<typeof useAnalytics>['data']>['operations']

function OperationsHero({ o, days }: { o: Operations; days: number }) {
  const latePct = ratio(o.late * 100, o.checked)
  const tone = latePct === null ? 'neutral' : latePct < 10 ? 'good' : latePct < 20 ? 'warn' : 'bad'
  const busiest = o.byHour.reduce<Operations['byHour'][number] | null>((top, h) => (!top || h.orders > top.orders ? h : top), null)
  const worst = o.byHour.filter((h) => h.orders >= 10).reduce<Operations['byHour'][number] | null>((top, h) => (!top || h.late / h.orders > top.late / top.orders ? h : top), null)
  const hour = (h: number) => `${String(h).padStart(2, '0')}:00`

  return (
    <>
      <HeroPanel id="ops-hero" eyebrow={`Spóźnione zamówienia · ostatnie ${days} dni`} value={formatPercent(latePct)} tone={tone} icon={Timer}
        sentence={latePct === null ? 'Brak zamówień ze zmierzonym czasem.' : <>Na każde <strong className="text-white">10 zamówień</strong> spóźnia się ok. <strong className="text-white">{formatCount(Math.round(latePct / 10))}</strong>. Średnio robimy zamówienie w <strong className="text-white">{minutes(o.avgPrep)}</strong>.</>}
        segments={[{ key: 'ok', label: 'Na czas', value: Math.max(0, o.checked - o.late), color: 'bg-emerald-400' }, { key: 'late', label: 'Spóźnione', value: o.late, color: 'bg-amber-400' }]}
        segmentsNote="Cały pasek = wszystkie sprawdzone zamówienia. Zielone na czas, pomarańczowe spóźnione."
        cells={[
          { label: 'Na czas', value: formatCount(Math.max(0, o.checked - o.late)), dot: 'bg-emerald-400', hint: `z ${formatCount(o.checked)} zamówień` },
          { label: 'Spóźnione', value: formatCount(o.late), dot: 'bg-amber-400', hint: `średnio o ${minutes(o.avgLateMinutes)}` },
          { label: 'Średni czas robienia', value: minutes(o.avgPrep), hint: `zmierzone na ${formatCount(o.timed)} zam.` },
          { label: '9 na 10 gotowe w', value: minutes(o.p90Prep), hint: 'najdłuższe czasy' },
        ]}
        footer="Spóźnione = gotowe (przy dostawie: wydane kierowcy) ponad 5 minut po obiecanej godzinie." />
      {busiest && busiest.orders > 0 && (
        <div className="grid gap-2.5 md:grid-cols-2">
          <Insight icon={Flame} title={`Największy ruch o ${hour(busiest.hour)}`}>
            {`${formatCount(busiest.orders)} zamówień, średnio ${minutes(busiest.avg_prep)} robienia. Wtedy najbardziej potrzeba ludzi na kuchni.`}
          </Insight>
          {worst && worst.late > 0 ? (
            <Insight icon={AlertTriangle} title={`Najwięcej spóźnień o ${hour(worst.hour)}`} tone="warn">
              {`${formatCount(worst.late)} z ${formatCount(worst.orders)} zamówień (${formatPercent(ratio(worst.late * 100, worst.orders))}). Warto dać wtedy dodatkową osobę albo wydłużyć obiecany czas.`}
            </Insight>
          ) : (
            <Insight icon={AlertTriangle} title="Brak godzin z dużą liczbą spóźnień" tone="good">Żadna godzina nie odstaje od reszty.</Insight>
          )}
        </div>
      )}
    </>
  )
}

export function OperationsView() {
  const [days, setDays] = useState(30)
  const { data, error, isLoading } = useAnalytics(days)
  const o = data?.operations
  const hourMax = o ? Math.max(...o.byHour.map((h) => h.orders), 0) : 0

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ViewHeader title="Analityka operacyjna" description="Jak szybko robimy zamówienia, ile się spóźnia i dlaczego ludzie anulują." action={<PeriodPicker value={days} onChange={setDays} />} />
      <HowTo items={HOW_TO} />
      <LoadState error={error} loading={isLoading && !data} />
      {o && (
        <>
          <OperationsHero o={o} days={days} />
          <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
            <Section title="Dostawa, odbiór, na miejscu">
              <DataTable empty="Brak danych."
                head={[{ label: 'Rodzaj' }, { label: 'Zamówienia', align: 'right' }, { label: 'Średni czas', align: 'right' }, { label: 'Spóźnione', align: 'right' }]}
                rows={o.byType.map((t) => [orderTypeLabel(t.type), formatCount(t.orders), minutes(t.avg_prep), formatCount(t.late)])} />
            </Section>
            <Section title="Dlaczego anulowano">
              <DataTable empty="Brak anulowań w tym okresie."
                head={[{ label: 'Powód' }, { label: 'Kiedy / kto' }, { label: 'Ile', align: 'right' }, { label: 'Na kwotę', align: 'right' }]}
                rows={o.cancelReasons.map((r) => [r.reason, <span key="s" className="text-zinc-500">{[STAGE_LABEL[r.stage] ?? r.stage, WHO_LABEL[r.who] ?? r.who].filter(Boolean).join(' · ')}</span>, formatCount(r.count), formatMoney(r.value)])} />
            </Section>
          </div>
          <Section title="Godzina po godzinie" description="Długość paska = ile zamówień przyszło o tej godzinie. Obok: średni czas robienia i liczba spóźnionych.">
            <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs font-semibold text-zinc-700" aria-label="Legenda">
              <li className="flex items-center gap-2"><span className="size-3 rounded-sm bg-primary" aria-hidden="true" />Spóźnia się mniej niż 1 na 5</li>
              <li className="flex items-center gap-2"><span className="size-3 rounded-sm bg-amber-500" aria-hidden="true" />Spóźnia się więcej niż 1 na 5</li>
            </ul>
            <ul className="flex flex-col gap-2">
              {o.byHour.map((h) => (
                <li key={h.hour} className="grid grid-cols-[3rem_1fr_auto] items-center gap-3 text-sm">
                  <span className="tabular-nums text-zinc-500">{`${String(h.hour).padStart(2, '0')}:00`}</span>
                  <Bar value={h.orders} max={hourMax} className={h.late > h.orders * 0.2 ? 'bg-amber-500' : undefined} />
                  <span className="w-44 text-right text-xs tabular-nums text-zinc-600">{`${formatCount(h.orders)} zam. · ${minutes(h.avg_prep)} · ${formatCount(h.late)} spóźn.`}</span>
                </li>
              ))}
            </ul>
          </Section>
        </>
      )}
    </div>
  )
}
