'use client'

import { SOURCE_LABEL, marginPercent, orderTypeLabel, ratio, type AnalyticsReport } from '@/lib/analytics'
import { Bar, Section, formatCount, formatMoney, formatPercent } from './analytics-parts'
import { PeriodBody, SectionPeriodPicker, SectionTotal, useSectionPeriod, type BaseRange } from './section-period'

type Channel = AnalyticsReport['channels'][number]
type Totals = { net: number; orders: number; cogs: number; discounts: number; clubNet: number; clubOrders: number }
type Group = Totals & { source: string; types: Array<Totals & { label: string }> }

const empty = (): Totals => ({ net: 0, orders: 0, cogs: 0, discounts: 0, clubNet: 0, clubOrders: 0 })
function add(t: Totals, c: Channel) {
  t.net += c.net; t.orders += c.orders; t.cogs += c.cogs; t.discounts += c.discounts
  t.clubNet += c.club_net ?? 0; t.clubOrders += c.club_orders ?? 0
}

/** Sales per source (kasa, strona, Glovo…), each split into na miejscu / na wynos / dostawa, with the Yummy Club part. */
export function ChannelsSection({ channels: base, range }: { channels: Channel[]; range: BaseRange }) {
  const period = useSectionPeriod(range)
  const channels = (period.own ? period.data?.channels : base) ?? []
  const total = channels.reduce((sum, c) => sum + c.net, 0)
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
  ).sort((a, b) => b.net - a.net)
  const max = Math.max(...groups.map((g) => g.net), 0)

  return (
    <Section title="Skąd są zamówienia" description="Ile sprzedało każde źródło i jaki to kawałek całego obrotu."
      aside={!period.loading && !period.error ? <SectionTotal label="Obrót" value={formatMoney(total)} /> : null}>
      <div className="flex flex-col gap-3">
      <SectionPeriodPicker period={period} label="Okres źródeł zamówień" />
      <PeriodBody period={period}>
      {groups.length === 0 ? <p className="text-sm text-zinc-500">{period.customError ?? 'Brak zamówień w tym okresie.'}</p> : (
        <div className="flex flex-col gap-3">
        <ul className="flex flex-col divide-y divide-zinc-100">
          {groups.map((g) => {
            const clubShare = ratio(g.clubNet * 100, g.net) ?? 0
            return (
              <li key={g.source} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate font-bold text-zinc-900">{SOURCE_LABEL[g.source] ?? g.source}</span>
                  <span className="shrink-0 tabular-nums">
                    <span className="font-bold text-zinc-900">{formatMoney(g.net)}</span>
                    <span className="ml-1.5 text-xs text-zinc-500">{formatPercent(ratio(g.net * 100, total))}</span>
                  </span>
                </div>
                <div className="relative">
                  <Bar value={g.net} max={max} />
                  {g.clubNet > 0 && (
                    <div className="pointer-events-none absolute inset-y-0 left-0 overflow-hidden rounded-full" style={{ width: `${max > 0 ? Math.max(2, Math.min(100, (g.net / max) * 100)) : 0}%` }} aria-hidden="true">
                      <div className="h-full bg-amber-400" style={{ width: `${Math.min(100, clubShare)}%` }} />
                    </div>
                  )}
                </div>
                <p className="text-xs text-zinc-500">
                  {`${formatCount(g.orders)} zamówień · śr. ${formatMoney(ratio(g.net, g.orders) ?? 0)} · zostaje ${formatPercent(g.net > 0 ? marginPercent(g.net, g.cogs) : null)}`}
                  {g.clubNet > 0 && (
                    <>
                      {' · '}
                      <span className="whitespace-nowrap font-bold text-yellow-600">{`Yummy Club ${formatMoney(g.clubNet)} (${formatPercent(clubShare)})`}</span>
                    </>
                  )}
                </p>
                <ul className="flex flex-wrap gap-1.5">
                  {[...g.types].sort((a, b) => b.net - a.net).map((t) => (
                    <li key={t.label} className="rounded-md bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700">
                      <span className="font-semibold">{t.label}</span>{` ${formatMoney(t.net)} · ${formatCount(t.orders)} zam.`}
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
