'use client'

import { CalendarClock } from 'lucide-react'
import type { AnalyticsReport } from '@/lib/analytics'
import { Section, Stat, formatMoney } from './analytics-parts'

const MONTH = new Intl.DateTimeFormat('pl-PL', { month: 'long', timeZone: 'UTC' })

export function monthForecast(report: AnalyticsReport, fixedMonthly: number) {
  const [year, month, dayOfMonth] = report.range.toDay.split('-').map(Number)
  if (!year || !month || !dayOfMonth) return null
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const prefix = report.range.toDay.slice(0, 8)
  const mtd = report.daily.filter((d) => d.day.startsWith(prefix))
  const mtdNet = mtd.reduce((s, d) => s + d.net, 0)
  const mtdMargin = mtd.reduce((s, d) => s + d.net - d.cogs, 0)
  const span = Math.max(1, report.range.days)
  const avgNet = report.daily.reduce((s, d) => s + d.net, 0) / span
  const avgMargin = report.daily.reduce((s, d) => s + d.net - d.cogs, 0) / span
  const remaining = Math.max(0, daysInMonth - dayOfMonth)
  const adMonth = (report.summary.adSpend / span) * daysInMonth
  const net = mtdNet + avgNet * remaining
  const profit = mtdMargin + avgMargin * remaining - adMonth
  return {
    monthLabel: MONTH.format(new Date(Date.UTC(year, month - 1, 1))),
    dayOfMonth, daysInMonth, remaining, mtdNet, net, profit, clean: profit - fixedMonthly,
  }
}

export function MonthForecast({ report, fixedMonthly }: { report: AnalyticsReport; fixedMonthly: number }) {
  const f = monthForecast(report, fixedMonthly)
  if (!f) return null
  return (
    <Section
      title={`Prognoza na koniec miesiąca (${f.monthLabel})`}
      description={`Dzień ${f.dayOfMonth} z ${f.daysInMonth}. To, co już sprzedałeś w tym miesiącu, plus średnia dzienna z ostatnich ${report.range.days} dni na pozostałe ${f.remaining} dni.`}
    >
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Stat icon={CalendarClock} label="Sprzedaż do dziś" value={formatMoney(f.mtdNet)} hint="od 1. dnia miesiąca" />
        <Stat label="Prognoza sprzedaży" value={formatMoney(f.net)} hint="na koniec miesiąca" />
        <Stat label="Prognoza zysku" value={formatMoney(f.profit)} hint="po surowcach i reklamach" tone={f.profit >= 0 ? 'good' : 'bad'} />
        {fixedMonthly > 0
          ? <Stat label="Prognoza na czysto" value={formatMoney(f.clean)} hint={`po kosztach stałych ${formatMoney(fixedMonthly)}`} tone={f.clean >= 0 ? 'good' : 'bad'} />
          : <Stat label="Prognoza na czysto" value="–" hint="dodaj koszty stałe" />}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-zinc-500">
        Prognoza zakłada, że reszta miesiąca będzie jak ostatnie tygodnie – nie uwzględnia świąt, pogody ani nowych promocji. To wynik operacyjny z danych w Warsztacie, nie wynik księgowy (bez podatków i amortyzacji).
      </p>
    </Section>
  )
}
