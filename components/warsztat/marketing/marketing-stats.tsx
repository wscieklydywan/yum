'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { CalendarDays, CalendarRange, Coins, Crown, Gift, HeartPulse, Layers, Loader2, Repeat, Trophy, Users, Wallet, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatMoney } from '@/lib/marketing'
import { CLUB_SEGMENTS, dashboardFetcher, MARKETING_STATS_KEY, STATS_SWR, trendPercent, type MarketingKpi, type MarketingStats, type Trend, type WeekStat } from '@/lib/marketing-dashboard'
import { daysBetween, isFullMonth, presetRange, rangeLabel, rangeQuery, shortDate, type DateRange } from '@/lib/marketing-range'
import { ActivityChart, Card, CardHeading, KpiCard, type ActivityMetric } from './dashboard-parts'
import { StatsSkeleton } from './marketing-skeletons'
import { CompactValue } from './compact-value'
import { MarketingRangePicker } from './marketing-range-picker'

const number = new Intl.NumberFormat('pl-PL')

const tierIcon: Record<string, { icon: LucideIcon; className: string }> = {
  'Złoty Fan': { icon: Crown, className: 'text-amber-500' },
  'Srebrny Fan': { icon: Layers, className: 'text-zinc-400' },
  Fan: { icon: Users, className: 'text-zinc-600' },
}

const segments = CLUB_SEGMENTS

const metrics: { id: ActivityMetric; label: string }[] = [
  { id: 'customers', label: 'Klienci' },
  { id: 'orders', label: 'Zamówienia' },
  { id: 'revenue', label: 'Obrót' },
]

export function ClubAgeNote({ since }: { since?: string | null }) {
  if (!since) return null
  const days = Math.floor((Date.now() - new Date(since).getTime()) / 86_400_000)
  if (days >= 90) return null
  return <p className="mt-2 text-pretty text-[11px] text-zinc-500">{`Klub działa dopiero ${days} dni, więc w „Uśpieni” nikogo jeszcze nie będzie.`}</p>
}

export function MarketingStatsView({ onOpen }: { onOpen: (id: string) => void }) {
  const [range, setRange] = useState<DateRange>(() => presetRange('month'))
  const { data, error, isLoading, isValidating } = useSWR<MarketingStats>(`${MARKETING_STATS_KEY}?${rangeQuery(range)}`, dashboardFetcher, STATS_SWR)
  const [metric, setMetric] = useState<ActivityMetric>('customers')

  const picker = <MarketingRangePicker value={range} onChange={setRange} />
  if (error) return <div className="flex flex-col gap-4">{picker}<p className="rounded-2xl bg-red-50 p-4 text-sm text-red-700">{error.message}</p></div>
  if (isLoading && !data) return <div className="flex flex-col gap-4">{picker}<StatsSkeleton /></div>
  if (!data) return null

  const { kpi, stars } = data
  const lifecycle = kpi.lifecycle
  const metricTotal = data.activity.reduce((acc, day) => acc + day[metric], 0)
  const clubRevenueTotal = data.activity.reduce((acc, day) => acc + (day.clubRevenue ?? 0), 0)
  const period = periodWords(data)
  const stale = isValidating && (data.range.from !== range.from || data.range.to !== range.to)

  return (
    <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
      {picker}
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500">
        <CalendarDays className="size-3.5" aria-hidden="true" />
        <span>{period.comparison}</span>
        <span aria-hidden="true">·</span>
        <span>Aktualizacja {new Date(data.generatedAt).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' })}</span>
        {stale && <Loader2 className="size-3.5 animate-spin text-primary" aria-label="Przeliczanie" />}
      </p>

      <div className={cn('flex min-w-0 flex-col gap-4 transition-opacity lg:gap-5', stale && 'opacity-60')}>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5">
        <SalesCard kpi={kpi} period={period.short} />
        <CostCard kpi={kpi} onOpen={onOpen} period={period.short} />
      </div>

      <WeeklyBreakdown weeks={data.weeks} />

      <section aria-label="Klienci klubu" className="grid grid-cols-2 gap-2.5 sm:gap-3">
        <KpiCard icon={Users} value={number.format(kpi.activeCustomers.value)} label="Aktywni teraz · 30 dni" trend={kpi.activeCustomers} hint={`z ${number.format(kpi.activeCustomers.total)} członków · +${number.format(kpi.activeCustomers.newMembers)} nowych w okresie`} />
        <KpiCard icon={Repeat} value={`${kpi.repeatRate.value}%`} label="Powroty w okresie" trend={kpi.repeatRate} points hint={`${kpi.repeatRate.repeatCustomers} z ${kpi.repeatRate.customers} członków zamówiło 2+ razy`} />
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-5">
        <Card className="min-w-0 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-zinc-900 sm:text-base">Aktywność dzienna</h3>
            <div role="tablist" aria-label="Miara na wykresie" className="flex rounded-xl bg-zinc-100 p-0.5">
              {metrics.map((item) => (
                <button key={item.id} type="button" role="tab" aria-selected={metric === item.id} onClick={() => setMetric(item.id)}
                  className={cn('rounded-lg px-2.5 py-1 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', metric === item.id ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-800')}>
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Razem: <span className="font-bold tabular-nums text-zinc-900">{metric === 'revenue' ? formatMoney(metricTotal) : number.format(metricTotal)}</span>
            {metric === 'customers' && ' wizyt klientów (unikalni dziennie)'}
            {metric === 'orders' && ` zamówień klubowych z ${number.format(data.activity.reduce((acc, day) => acc + day.allOrders, 0))} wszystkich`}
            {metric === 'revenue' && ` (w tym ${formatMoney(clubRevenueTotal)} Yummy Club · oszczędności klubowiczów ${formatMoney(kpi.revenue.savings)}) ${period.short}`}
          </p>
          <div className="mt-3"><ActivityChart data={data.activity} metric={metric} /></div>
        </Card>

        <Card className="flex min-w-0 flex-col p-4 sm:p-5">
          <CardHeading icon={HeartPulse} title="Zdrowie klubu" action={<span className="text-xs tabular-nums text-zinc-500">{number.format(lifecycle.total)} osób</span>} />
          <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-zinc-100" role="img" aria-label={segments.map((s) => `${s.label}: ${lifecycle[s.key]}`).join(', ')}>
            {segments.map((s) => lifecycle[s.key] > 0 && <div key={s.key} className={s.className} style={{ width: `${(lifecycle[s.key] / Math.max(1, lifecycle.total)) * 100}%` }} />)}
          </div>
          <ul className="mt-3 grid grid-cols-2 gap-2">
            {segments.map((s) => (
              <li key={s.key} className="min-w-0 rounded-xl bg-zinc-50 px-3 py-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-zinc-700"><span className={cn('size-2 shrink-0 rounded-full', s.className)} aria-hidden="true" /><span className="truncate">{s.label}</span></span>
                <span className="block text-lg font-black tabular-nums text-zinc-900"><CompactValue>{number.format(lifecycle[s.key])}</CompactValue></span>
                <span className="block text-pretty text-[11px] leading-tight text-zinc-500">{s.hint}</span>
              </li>
            ))}
          </ul>
          <ClubAgeNote since={lifecycle.since} />
          <ul className="mt-3 flex flex-col divide-y divide-zinc-100 border-t border-zinc-100">
            {data.tiers.map((tier) => {
              const meta = tierIcon[tier.name] ?? tierIcon.Fan
              return (
                <li key={tier.name} className="flex items-center gap-2.5 py-1.5 text-sm">
                  <meta.icon className={cn('size-4 shrink-0', meta.className)} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-zinc-700">{tier.name}</span>
                  <span className="text-xs tabular-nums text-zinc-400">{tier.count}</span>
                  <span className="w-10 text-right font-black tabular-nums text-zinc-900">{tier.percent}%</span>
                </li>
              )
            })}
          </ul>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5">
        <Card className="min-w-0 p-4 sm:p-5">
          <CardHeading icon={Coins} title="Ekonomia Stars" action={<button type="button" onClick={() => onOpen('overview-budget')} className="shrink-0 text-xs font-bold text-zinc-600 hover:text-primary">Budżet</button>} />
          <dl className="mt-3 grid grid-cols-3 gap-2">
            <Stat label="Wydane" value={number.format(stars.earned)} />
            <Stat label="Wymienione" value={number.format(stars.redeemed)} />
            <Stat label="Wymiana" value={`${stars.redemptionRate}%`} tone={stars.redemptionRate < 20 ? 'warn' : undefined} />
          </dl>
          <p className="mt-2 text-xs text-zinc-500">
            {stars.paid > 0
              ? `W tym płatność za zamówienia: ${number.format(stars.paid)} Stars · ${stars.paidOrders} zam. · −${formatMoney(stars.paidValue)} z paragonów`
              : 'Brak płatności Stars za zamówienia w tym okresie.'}
          </p>
          <div className="mt-3 rounded-xl bg-zinc-50 p-3">
            <p className="flex items-baseline justify-between gap-2 text-sm">
              <span className="text-zinc-600">Stars w obiegu</span>
              <span className="font-black tabular-nums text-zinc-900"><CompactValue>{number.format(stars.balance)}</CompactValue></span>
            </p>
            {stars.balanceValue !== null && <p className="mt-0.5 text-[11px] text-zinc-500">{`≈ ${formatMoney(stars.balanceValue)} w wartości menu do wydania przez klientów`}</p>}
          </div>
          <p className="mt-3 text-xs text-zinc-500">{`${period.capital}: ${stars.claimedRewards} nagród · ${stars.claimedCodes} użytych kodów`}</p>
          {data.budget.limit !== null && data.range.previousKind === 'month' && (isFullMonth(data.range) || data.range.to >= data.range.lastDay) && (
            <div className="mt-3">
              <p className="flex justify-between gap-2 text-xs"><span className="text-zinc-600">Budżet koła</span><span className="font-bold tabular-nums text-zinc-900">{formatMoney(data.budget.spent)} / {formatMoney(data.budget.limit)}</span></p>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-zinc-100" role="progressbar" aria-label="Wykorzystanie budżetu koła" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round((data.budget.spent / Math.max(1, data.budget.limit)) * 100))}>
                <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (data.budget.spent / Math.max(1, data.budget.limit)) * 100)}%` }} />
              </div>
            </div>
          )}
        </Card>

        <Card className="min-w-0 p-4 sm:p-5">
          <CardHeading icon={Trophy} title="Najpopularniejsze nagrody" action={<button type="button" onClick={() => onOpen('club-rewards')} className="shrink-0 text-xs font-bold text-zinc-600 hover:text-primary">Zarządzaj</button>} />
          {data.topRewards.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-500">Brak wymian w wybranym okresie. Sprawdź, czy nagrody są atrakcyjne i osiągalne.</p>
          ) : (
            <ol className="mt-3 flex flex-col gap-2.5">
              {data.topRewards.map((reward, index) => (
                <li key={reward.name} className="flex min-w-0 items-center gap-3">
                  <span className="w-4 shrink-0 text-xs font-black tabular-nums text-zinc-400">{index + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate font-bold text-zinc-900">{reward.name}</span>
                      <span className="shrink-0 text-xs tabular-nums text-zinc-500">{reward.count}×</span>
                    </span>
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-zinc-100"><span className="block h-full rounded-full bg-primary" style={{ width: `${(reward.count / data.topRewards[0].count) * 100}%` }} /></span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
      </div>
    </div>
  )
}

function periodWords(data: MarketingStats) {
  const { range } = data
  const label = rangeLabel(range)
  const clipped = range.lastDay < range.to
  const toDate = clipped ? ' (do dziś)' : ''
  const prevFrom = new Date(range.previousFrom)
  const prevLast = new Date(new Date(range.previousTo).getTime() - 1)
  const fmtDay = (d: Date) => d.toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', timeZone: 'Europe/Warsaw' })
  const comparison = range.previousKind === 'month'
    ? `${label}${toDate} vs ten sam okres miesiąca ${prevFrom.toLocaleDateString('pl-PL', { month: 'long', timeZone: 'Europe/Warsaw' })}`
    : `${label}${toDate} vs poprzednie ${daysBetween(range.from, range.lastDay)} dni (${fmtDay(prevFrom)} – ${fmtDay(prevLast)})`
  const short = isFullMonth(range) ? `w ${monthLocative(range.from)}` : 'w okresie'
  return { comparison, short, capital: short.charAt(0).toUpperCase() + short.slice(1) }
}

const MONTH_LOCATIVE = ['styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu', 'lipcu', 'sierpniu', 'wrześniu', 'październiku', 'listopadzie', 'grudniu']
const monthLocative = (date: string) => MONTH_LOCATIVE[Number(date.slice(5, 7)) - 1]

function WeeklyBreakdown({ weeks }: { weeks: WeekStat[] }) {
  if (weeks.length < 2) return null
  const best = weeks.reduce((top, w) => (w.revenue > top.revenue ? w : top), weeks[0])
  const max = Math.max(1, ...weeks.map((w) => w.revenue))
  const total = weeks.reduce((acc, w) => ({ orders: acc.orders + w.orders, revenue: acc.revenue + w.revenue, newMembers: acc.newMembers + w.newMembers, cost: acc.cost + w.cost }), { orders: 0, revenue: 0, newMembers: 0, cost: 0 })
  return (
    <Card className="min-w-0 p-4 sm:p-5">
      <CardHeading icon={CalendarRange} title="Tydzień po tygodniu" action={<span className="text-xs tabular-nums text-zinc-500">pon – niedz</span>} />
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[30rem] text-sm">
          <caption className="sr-only">Sprzedaż, zamówienia, klienci i koszt marketingu w kolejnych tygodniach wybranego okresu</caption>
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-zinc-400">
              <th scope="col" className="py-1.5 pr-2 font-bold">Tydzień</th>
              <th scope="col" className="py-1.5 pr-2 font-bold">Sprzedaż</th>
              <th scope="col" className="py-1.5 pr-2 text-right font-bold">Zam.</th>
              <th scope="col" className="py-1.5 pr-2 text-right font-bold">Śr. koszyk</th>
              <th scope="col" className="py-1.5 pr-2 text-right font-bold">Klienci</th>
              <th scope="col" className="py-1.5 pr-2 text-right font-bold">Nowi</th>
              <th scope="col" className="py-1.5 text-right font-bold">Koszt mkt.</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {weeks.map((w) => (
              <tr key={w.from} className={cn(w === best && w.revenue > 0 && 'bg-primary/5')}>
                <th scope="row" className="whitespace-nowrap py-2 pr-2 text-left font-bold text-zinc-800">
                  {w.from === w.to ? shortDate(w.from) : `${shortDate(w.from)} – ${shortDate(w.to)}`}
                  {w === best && w.revenue > 0 && <span className="ml-1.5 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">najlepszy</span>}
                </th>
                <td className="py-2 pr-2">
                  <span className="block font-black tabular-nums text-zinc-900">{formatMoney(w.revenue)}</span>
                  <span className="mt-1 block h-1 w-full max-w-24 overflow-hidden rounded-full bg-zinc-100"><span className="block h-full rounded-full bg-primary" style={{ width: `${(w.revenue / max) * 100}%` }} /></span>
                </td>
                <td className="py-2 pr-2 text-right tabular-nums text-zinc-700">{number.format(w.orders)}</td>
                <td className="py-2 pr-2 text-right tabular-nums text-zinc-700">{w.orders ? formatMoney(w.avgBasket) : '–'}</td>
                <td className="py-2 pr-2 text-right tabular-nums text-zinc-700">{number.format(w.customers)}</td>
                <td className="py-2 pr-2 text-right tabular-nums text-zinc-700">{w.newMembers ? `+${w.newMembers}` : '0'}</td>
                <td className="py-2 text-right tabular-nums text-zinc-700">{formatMoney(w.cost)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-zinc-200 font-black text-zinc-900">
              <th scope="row" className="py-2 pr-2 text-left">Razem</th>
              <td className="py-2 pr-2 tabular-nums">{formatMoney(total.revenue)}</td>
              <td className="py-2 pr-2 text-right tabular-nums">{number.format(total.orders)}</td>
              <td className="py-2 pr-2 text-right tabular-nums">{total.orders ? formatMoney(total.revenue / total.orders) : '–'}</td>
              <td className="py-2 pr-2 text-right text-zinc-400">–</td>
              <td className="py-2 pr-2 text-right tabular-nums">{`+${total.newMembers}`}</td>
              <td className="py-2 text-right tabular-nums">{formatMoney(total.cost)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Card>
  )
}

function SalesCard({ kpi, period }: { kpi: MarketingKpi; period: string }) {
  const { sales, revenue } = kpi
  const guestOrders = sales.orders - revenue.orders
  const max = Math.max(1, ...sales.channels.map((channel) => channel.revenue))
  return (
    <Card className="min-w-0 p-4 sm:p-5">
      <CardHeading icon={Wallet} title="Sprzedaż" action={<TrendBadge trend={sales} />} />
      <p className="mt-2 text-2xl font-black tabular-nums text-zinc-900"><CompactValue>{formatMoney(sales.value)}</CompactValue></p>
      <p className="text-xs text-zinc-500">
        {number.format(sales.orders)} {sales.orders === 1 ? 'zamówienie' : [2, 3, 4].includes(sales.orders % 10) && ![12, 13, 14].includes(sales.orders % 100) ? 'zamówienia' : 'zamówień'} · śr. koszyk {formatMoney(sales.avgBasket)} · {sales.days} {sales.days === 1 ? 'dzień' : 'dni'} ze sprzedażą
      </p>
      <p className="mt-0.5 text-[11px] text-zinc-400">Wszystkie zamówienia bez anulowanych, {period}.</p>

      <h4 className="mt-4 text-xs font-bold uppercase tracking-wide text-zinc-400">Kanały</h4>
      {sales.channels.length === 0 ? (
        <p className="mt-2 text-sm text-zinc-500">{`Brak zamówień ${period}.`}</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2.5">
          {sales.channels.map((channel) => (
            <li key={channel.source} className="min-w-0">
              <span className="flex items-baseline justify-between gap-2 text-sm">
                <span className="min-w-0 truncate font-bold text-zinc-800">{channel.label}</span>
                <span className="shrink-0 tabular-nums text-zinc-900"><CompactValue>{formatMoney(channel.revenue)}</CompactValue> <span className="text-xs text-zinc-400">· {channel.orders}</span></span>
              </span>
              <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-zinc-100"><span className="block h-full rounded-full bg-primary" style={{ width: `${(channel.revenue / max) * 100}%` }} /></span>
            </li>
          ))}
        </ul>
      )}

      <h4 className="mt-4 text-xs font-bold uppercase tracking-wide text-zinc-400">Kto zamawiał</h4>
      <dl className="mt-2 grid grid-cols-2 gap-2">
        <div className="min-w-0 rounded-xl bg-primary/5 px-3 py-2">
          <dt className="truncate text-[11px] font-bold text-primary">Członkowie klubu</dt>
          <dd className="truncate text-base font-black tabular-nums text-zinc-900"><CompactValue>{formatMoney(revenue.value)}</CompactValue></dd>
          <dd className="truncate text-[11px] text-zinc-500">{revenue.orders} zam. · {revenue.clubShare}%</dd>
        </div>
        <div className="min-w-0 rounded-xl bg-zinc-50 px-3 py-2">
          <dt className="truncate text-[11px] font-bold text-zinc-600">Bez konta w klubie</dt>
          <dd className="truncate text-base font-black tabular-nums text-zinc-900"><CompactValue>{formatMoney(Math.max(0, sales.value - revenue.value))}</CompactValue></dd>
          <dd className="truncate text-[11px] text-zinc-500">{guestOrders} zam. · {sales.orders ? 100 - revenue.clubShare : 0}%</dd>
        </div>
      </dl>
    </Card>
  )
}

function CostCard({ kpi, onOpen, period }: { kpi: MarketingKpi; onOpen: (id: string) => void; period: string }) {
  const cost = kpi.rewardCost
  const rows = [
    { label: 'Rabaty poziomów klubu', hint: 'Srebrny i Złoty Fan', value: cost.clubDiscounts },
    { label: 'Promocje i kody', hint: 'obniżki naliczone w zamówieniach', value: cost.otherDiscounts },
    { label: 'Nagrody za Stars', hint: 'koszt produktów (food cost)', value: cost.rewards },
    { label: 'Koło fortuny', hint: 'koszt wygranych nagród', value: cost.wheel },
  ]
  return (
    <Card className="min-w-0 p-4 sm:p-5">
      <CardHeading icon={Gift} title="Koszt marketingu" action={<TrendBadge trend={cost} invert />} />
      <p className="mt-2 text-2xl font-black tabular-nums text-zinc-900"><CompactValue>{formatMoney(cost.value)}</CompactValue></p>
      <p className="text-xs text-zinc-500">{cost.costRatio === null ? 'Brak sprzedaży do porównania' : `${cost.costRatio}% sprzedaży ${period}`}</p>
      <ul className="mt-3 flex flex-col divide-y divide-zinc-100">
        {rows.map((row) => (
          <li key={row.label} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold text-zinc-800">{row.label}</span>
              <span className="block truncate text-[11px] text-zinc-500">{row.hint}</span>
            </span>
            <span className="shrink-0 text-sm font-black tabular-nums text-zinc-900"><CompactValue>{formatMoney(row.value)}</CompactValue></span>
          </li>
        ))}
      </ul>
      {cost.wheel === 0 && (
        <button type="button" onClick={() => onOpen('wheel')} className="mt-2 w-full rounded-xl bg-amber-50 px-3 py-2 text-left text-[11px] text-amber-800 hover:bg-amber-100">
          Nagrody koła nie mają ustawionego kosztu, więc liczą się jako 0 zł. Uzupełnij koszt przy nagrodach koła.
        </button>
      )}
    </Card>
  )
}

function TrendBadge({ trend, invert }: { trend: Trend; invert?: boolean }) {
  if (trend.previous === 0 && trend.value === 0) return null
  const change = trendPercent(trend)
  if (change === null) {
    return (
      <span title="Okres porównawczy nie ma jeszcze wystarczająco danych" className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold text-zinc-500">
        brak porównania
      </span>
    )
  }
  const good = invert ? change <= 0 : change >= 0
  return (
    <span title="vs okres porównawczy" className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums', good ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700')}>
      {`${change > 0 ? '+' : ''}${change}%`}
    </span>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'warn' }) {
  return (
    <div className="min-w-0 rounded-xl bg-zinc-50 px-2 py-2 text-center">
      <dd className={cn('truncate text-base font-black tabular-nums', tone === 'warn' ? 'text-amber-600' : 'text-zinc-900')}><CompactValue>{value}</CompactValue></dd>
      <dt className="truncate text-[11px] text-zinc-500">{label}</dt>
    </div>
  )
}
