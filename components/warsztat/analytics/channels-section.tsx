'use client'

import { SOURCE_LABEL, marginPercent, orderTypeLabel, ratio, type AnalyticsReport } from '@/lib/analytics'
import { Bar, Section, formatCount, formatMoney, formatPercent } from './analytics-parts'
import { PeriodBody, SectionPeriodPicker, SectionTotal, useSectionPeriod, type BaseRange } from './section-period'

type Channel = AnalyticsReport['channels'][number]
type Totals = { net: number; turnover: number; orders: number; cogs: number; discounts: number; clubTurnover: number; clubOrders: number }
type Group = Totals & { source: string; types: Array<Totals & { label: string }> }

const empty = (): Totals => ({ net: 0, turnover: 0, orders: 0, cogs: 0, discounts: 0, clubTurnover: 0, clubOrders: 0 })
function add(t: Totals, c: Channel) {
  const rowTurnover = c.turnover ?? (c.net + (c.delivery_fees ?? 0))
  const rowClubTurnover = c.club_turnover ?? c.club_net ?? 0
  t.net += c.net; t.turnover += rowTurnover; t.orders += c.orders; t.cogs += c.cogs; t.discounts += c.discounts
  t.clubTurnover += rowClubTurnover; t.clubOrders += c.club_orders ?? 0
}

/** Sales per source (kasa, strona, Glovo...), each split into na miejscu / na wynos / dostawa, with the Yummy Club part. */
export function ChannelsSection({ channels: base, range }: { channels: Channel[]; range: BaseRange }) {
  const period = useSectionPeriod(range)
  const channels = (period.own ? period.data?.channels : base) ?? []
  const total = channels.reduce((sum, c) => sum + (c.turnover ?? (c.net + (c.delivery_fees ?? 0))), 0)
  const groups = Object.values(
    channels.reduce<Record<string, Group>>((acc, c) => {
      const g = (acc[c.source] ??= { source: c.source, ...empty(), types: [] })
      add(g, c)
      const label = orderTypeLabel(c.type)
      let t = g.types.find((x) => x.label === label)
      if (!t) g.types.push((t = { label, ...empty() }))
      add(t, c)
      return acc
    }, {}),
  ).sort((a, b) => b.turnover - a.turnover)
  const max = Math.max(...groups.map((g) => g.turnover), 0)

  return (
    <Section title="Skąd są zamówienia" description="Ile obrotu (po zwrotach, z dostawą) wygenerowało każde źródło."
      aside={!period.loading && !period.error ? <SectionTotal label="Obrót" value={formatMoney(total)} /> : null}>
      <div className="flex flex-col gap-3">
      <SectionPeriodPicker period={period} label="Okres źródeł zamówień" />
      <PeriodBody period={period}>
      {groups.length === 0 ? <p className="text-sm text-zinc-500">{period.customError ?? 'Brak zamówień w tym okresie.'}</p> : (
        <div className="flex flex-col gap-3">
        <ul className="flex flex-col divide-y divide-zinc-100">
          {groups.map((g) => {
            const clubShare = ratio(g.clubTurnover * 100, g.turnover) ?? 0
            return (
              <li key={g.source} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate font-bold text-zinc-900">{SOURCE_LABEL[g.source] ?? g.source}</span>
                  <span className="shrink-0 tabular-nums">
                    <span className="font-bold text-zinc-900">{formatMoney(g.turnover)}</span>
                    <span className="ml-1.5 text-xs text-zinc-500">{formatPercent(ratio(g.turnover * 100, total))}</span>
                  </span>
                </div>
                <div className="relative">
                  <Bar value={g.turnover} max={max} />
                  {g.clubTurnover > 0 && (
                    <div className="pointer-events-none absolute inset-y-0 left-0 overflow-hidden rounded-full" style={{ width: `${max > 0 ? Math.max(2, Math.min(100, (g.turnover / max) * 100)) : 0}%` }} aria-hidden="true">
                      <div className="h-full bg-amber-400" style={{ width: `${Math.min(100, clubShare)}%` }} />
                    </div>
                  )}
                </div>
                <p className="text-xs text-zinc-500">
                  {`${formatCount(g.orders)} zamówień · śr. ${formatMoney(ratio(g.turnover, g.orders) ?? 0)} · marża na jedzeniu ${formatPercent(g.net > 0 ? marginPercent(g.net, g.cogs) : null)}`}
                  {g.clubTurnover > 0 && (
                    <>
                      {' · '}
                      <span className="whitespace-nowrap font-bold text-yellow-600">{`Yummy Club ${formatMoney(g.clubTurnover)} (${formatPercent(clubShare)})`}</span>
                    </>
                  )}
                </p>
                <ul className="flex flex-wrap gap-1.5">
                  {[...g.types].sort((a, b) => b.turnover - a.turnover).map((t) => (
                    <li key={t.label} className="rounded-md bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700">
                      <span className="font-semibold">{t.label}</span>{` ${formatMoney(t.turnover)} · ${formatCount(t.orders)} zam.`}
                    </li>
                  ))}
                </ul>
              </li>
            )
          })}
        </ul>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-zinc-100 pt-3 text-[11px] text-zinc-600" aria-label="Legenda">
          <li className="flex items-center gap-1.5"><span className="h-2 w-4 rounded-full bg-amber-400" aria-hidden="true" />Klubowicze Yummy Club</li>
          <li className="flex items-center gap-1.5"><span className="h-2 w-4 rounded-full bg-primary" aria-hidden="true" />Pozostali klienci</li>
        </ul>
        </div>
      )}
      </PeriodBody>
      </div>
    </Section>
  )
}
