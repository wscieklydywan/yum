'use client'

import { type ReactNode } from 'react'
import useSWR from 'swr'
import { ArrowDownRight, ArrowUpRight, ChevronRight, Loader2, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { STATS_SWR } from '@/lib/marketing-dashboard'
import {
  ANALYTICS_PERIOD_KEY, fixedCostsForPeriod, jsonFetcher, rangeDays, ratio, shiftDay, warsawToday,
  type AnalyticsSummary, type PeriodReport,
} from '@/lib/analytics'
import { useFixedCosts } from './use-fixed-costs'
import { formatCount, formatMoney, formatPercent } from './analytics-parts'
import { HeroCell, profitNumbers } from './profit-hero'

type Preset = '7' | '30' | '90' | 'custom'
export type ProfitMode = 'profit' | 'turnover'
type Range = { from: string; to: string }
type PanelState = { preset: Preset; mode: ProfitMode; custom: Range }

const PRESETS: Array<{ id: Preset; label: string }> = [
  { id: '7', label: '7 dni' },
  { id: '30', label: '30 dni' },
  { id: '90', label: '90 dni' },
  { id: 'custom', label: 'Własny' },
]
const MAX_DAYS = 365
const DEFAULT_DAYS = 7
const PANEL_STATE_KEY = 'ui:profit-panel'

export const lastDays = (days: number, today = warsawToday()): Range => ({ from: shiftDay(today, -(days - 1)), to: today })
export const periodKey = ({ from, to }: Range, full = false) => `${ANALYTICS_PERIOD_KEY}?from=${from}&to=${to}${full ? '&full=1' : ''}`

/** Key of the panel's first view, so the dashboard can load it together with its own data and show both at once. */
export const defaultProfitKey = () => periodKey(lastDays(DEFAULT_DAYS))

export function usePeriodReport<T = PeriodReport>(key: string | null) {
  return useSWR<T>(key, jsonFetcher, STATS_SWR)
}

/**
 * Period and Zysk/Obrót choice shared by the dashboard tile and the details view,
 * so "Szczegóły" opens on exactly what was on screen.
 */
export function useProfitPeriod() {
  const today = warsawToday()
  const { data: state = { preset: String(DEFAULT_DAYS) as Preset, mode: 'profit', custom: lastDays(14, today) }, mutate } = useSWR<PanelState>(PANEL_STATE_KEY, null, { revalidateOnMount: false, revalidateOnFocus: false })
  const update = (patch: Partial<PanelState>) => mutate({ ...state, ...patch }, { revalidate: false })
  const range = state.preset === 'custom' ? state.custom : lastDays(Number(state.preset), today)
  const customError = state.preset === 'custom'
    ? state.custom.from > state.custom.to ? 'Początek musi być przed końcem.' : rangeDays(state.custom.from, state.custom.to) > MAX_DAYS ? 'Maksymalnie 365 dni.' : null
    : null
  return {
    ...state, today, range, customError,
    key: (full = false) => (customError ? null : periodKey(range, full)),
    setPreset: (preset: Preset) => update({ preset }),
    setMode: (mode: ProfitMode) => update({ mode }),
    setCustom: (custom: Range) => update({ custom }),
  }
}
export type ProfitPeriod = ReturnType<typeof useProfitPeriod>

const dayFormat = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const formatDay = (day: string) => dayFormat.format(new Date(`${day}T00:00:00Z`))
const formatRange = ({ fromDay, toDay }: { fromDay: string; toDay: string }) => (fromDay === toDay ? formatDay(fromDay) : `${formatDay(fromDay)} – ${formatDay(toDay)}`)

const turnover = (s: AnalyticsSummary) => s.net + s.deliveryFees
const change = (current: number, previous: number) => (previous === 0 ? null : ((current - previous) / Math.abs(previous)) * 100)

/** Arrow with the change against the previous period of the same length. `lowerIsBetter` flips the colour for costs. */
function Trend({ current, previous, lowerIsBetter, large }: { current: number; previous: number; lowerIsBetter?: boolean; large?: boolean }) {
  const pct = change(current, previous)
  const flat = pct !== null && Math.abs(pct) < 0.5
  const up = current > previous
  const good = lowerIsBetter ? !up : up
  const Icon = pct === null || flat ? Minus : up ? ArrowUpRight : ArrowDownRight
  const text = pct === null ? (current === 0 ? '0%' : 'nowe') : `${pct > 0 ? '+' : ''}${formatPercent(pct)}`
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 rounded-full font-bold tabular-nums',
        large ? 'px-2.5 py-1 text-sm' : 'px-1.5 py-0.5 text-[11px]',
        pct === null || flat ? 'bg-white/10 text-white/70' : good ? 'bg-emerald-400/15 text-emerald-300' : 'bg-red-400/15 text-red-300',
      )}
    >
      <Icon className={large ? 'size-4' : 'size-3'} aria-hidden="true" />
      {text}
      <span className="sr-only"> względem poprzedniego okresu</span>
    </span>
  )
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ id: T; label: string }>; onChange: (id: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-xl bg-white/10 p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            'h-8 rounded-[10px] px-2.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
            value === o.id ? 'bg-white text-zinc-900' : 'text-white/70 hover:text-white',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

const dateInput = 'h-9 min-w-0 rounded-lg border border-white/15 bg-white/5 px-2 text-sm text-white [color-scheme:dark] outline-none focus-visible:border-white/60'

/** The dark tile: period, Zysk/Obrót switch, headline with comparison and the breakdown cells. */
export function ProfitPanel({ period, data, busy, action, onOpen }: { period: ProfitPeriod; data: PeriodReport; busy: boolean; action?: ReactNode; onOpen?: (id: string) => void }) {
  const fixed = useFixedCosts()
  const { mode, preset, custom, today, customError } = period
  const s = data.summary
  const p = data.previous.summary
  const days = data.range.days
  const n = profitNumbers(s)
  const pn = profitNumbers(p)
  const fixedCosts = fixedCostsForPeriod(fixed.data?.costs, days).period
  const prevLabel = formatRange(data.previous.range)
  const periodLabel = preset === 'custom' ? formatRange(data.range) : `ostatnie ${days} dni`

  const headline = mode === 'profit'
    ? { label: 'Zysk', value: n.profit, prev: pn.profit, positive: n.profit >= 0 }
    : { label: 'Obrót', value: turnover(s), prev: turnover(p), positive: true }

  return (
    <div className={cn('overflow-hidden rounded-2xl bg-zinc-900 p-4 text-white transition-opacity sm:p-6', busy && 'opacity-80')} aria-busy={busy}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented label="Co pokazać" value={mode} onChange={period.setMode} options={[{ id: 'profit', label: 'Zysk' }, { id: 'turnover', label: 'Obrót' }]} />
        <div className="flex items-center gap-2">
          {busy && <Loader2 className="size-4 animate-spin text-white/60" aria-label="Odświeżanie" />}
          <Segmented label="Okres" value={preset} onChange={period.setPreset} options={PRESETS} />
        </div>
      </div>

      {preset === 'custom' && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-[11px] font-semibold text-white/60">
            Od
            <input type="date" className={dateInput} value={custom.from} max={today} min={shiftDay(today, -730)} onChange={(e) => e.target.value && period.setCustom({ ...custom, from: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-semibold text-white/60">
            Do
            <input type="date" className={dateInput} value={custom.to} max={today} min={shiftDay(today, -730)} onChange={(e) => e.target.value && period.setCustom({ ...custom, to: e.target.value })} />
          </label>
          {customError && <p role="alert" className="pb-2 text-xs font-semibold text-red-300">{customError}</p>}
        </div>
      )}

      <div className="mt-4 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-white/55">{`${headline.label} · ${periodLabel}`}</p>
          <p className={cn('mt-1.5 flex flex-wrap items-center gap-3 text-4xl font-black tabular-nums tracking-tight sm:text-5xl', headline.positive ? (mode === 'profit' ? 'text-emerald-400' : 'text-white') : 'text-red-400')}>
            {formatMoney(headline.value)}
            <Trend current={headline.value} previous={headline.prev} large />
          </p>
          <p className="mt-2 text-pretty text-sm text-white/70">
            {`Poprzednio (${prevLabel}): `}<strong className="font-semibold text-white">{formatMoney(headline.prev)}</strong>
            {mode === 'turnover' && <span className="text-white/50">{` · wszystko, co zapłacili klienci${s.deliveryFees > 0 ? `, w tym ${formatMoney(s.deliveryFees)} za dostawę` : ''}`}</span>}
          </p>
        </div>
        {action}
      </div>

      {mode === 'profit'
        ? <ProfitCells s={s} p={p} fixedCosts={fixedCosts} onAddFixedCosts={onOpen && fixed.data ? () => onOpen('fixed-costs') : undefined} />
        : <TurnoverCells s={s} p={p} />}
    </div>
  )
}

export function ProfitSnapshot({ onOpen }: { onOpen: (id: string) => void }) {
  const period = useProfitPeriod()
  const { data, error, isLoading, isValidating } = usePeriodReport(period.key())

  if (!data) {
    return error
      ? <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error.message}</p>
      : <ProfitPanelSkeleton />
  }

  const s = data.summary

  return (
    <section aria-label="Zysk i sprzedaż" className="flex flex-col gap-3">
      <ProfitPanel
        period={period}
        data={data}
        busy={isLoading || isValidating}
        onOpen={onOpen}
        action={(
          <button type="button" onClick={() => onOpen('profit')} className="inline-flex h-10 shrink-0 items-center gap-1 self-start rounded-xl bg-white/10 px-3 text-sm font-bold text-white hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
            {period.mode === 'profit' ? 'Szczegóły zysku' : 'Szczegóły sprzedaży'}<ChevronRight className="size-4" aria-hidden="true" />
          </button>
        )}
      />
    </section>
  )
}

function ProfitCells({ s, p, fixedCosts, onAddFixedCosts }: { s: AnalyticsSummary; p: AnalyticsSummary; fixedCosts: number; onAddFixedCosts?: () => void }) {
  const n = profitNumbers(s)
  const pn = profitNumbers(p)
  const bar = [
    { key: 'cogs', label: 'Surowce', value: s.cogs, share: n.cogsShare, color: 'bg-zinc-500' },
    { key: 'ads', label: 'Reklamy', value: s.adSpend, share: n.adShare, color: 'bg-amber-400' },
    { key: 'profit', label: 'Zysk', value: Math.max(0, n.profit), share: Math.max(0, n.profitShare), color: 'bg-emerald-400' },
  ]
  return (
    <>
      <div className="mt-5 flex h-3 w-full overflow-hidden rounded-full bg-white/10" role="img" aria-label={`Ze sprzedaży ${formatMoney(s.net)}: ${bar.map((b) => `${b.label} ${formatMoney(b.value)}`).join(', ')}`}>
        {s.net > 0 && bar.map((part) => part.share > 0 && <div key={part.key} className={part.color} style={{ width: `${Math.min(100, part.share)}%` }} />)}
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <HeroCell label="Sprzedaż" value={formatMoney(s.net)} hint="po rabatach i zwrotach" trend={<Trend current={s.net} previous={p.net} />} />
        <HeroCell sign="−" dot="bg-zinc-400" label="Surowce" value={formatMoney(s.cogs)} hint={`jedzenie i opakowania · ${formatPercent(n.cogsShare)}`} trend={<Trend current={s.cogs} previous={p.cogs} lowerIsBetter />} />
        <HeroCell sign="−" dot="bg-amber-400" label="Marketing" value={formatMoney(s.adSpend)} hint={s.adSpend > 0 ? `reklamy · ${formatPercent(n.adShare)} sprzedaży` : 'nic nie wpisano'} trend={<Trend current={s.adSpend} previous={p.adSpend} lowerIsBetter />} />
        <HeroCell sign="=" dot="bg-emerald-400" label="Zysk" value={formatMoney(n.profit)} hint={`${formatPercent(n.profitShare)} sprzedaży`} strong tone={n.profit >= 0 ? 'good' : 'bad'} trend={<Trend current={n.profit} previous={pn.profit} />} />
      </dl>
      {fixedCosts > 0 ? (
        <dl className="mt-2 grid grid-cols-2 gap-2 lg:grid-cols-4">
          <HeroCell sign="−" dot="bg-sky-400" label="Koszty stałe" value={formatMoney(fixedCosts)} hint="pensje, czynsz, prąd · w tym okresie" />
          <HeroCell sign="=" label="Na czysto" value={formatMoney(n.profit - fixedCosts)} hint={n.profit - fixedCosts >= 0 ? 'zostaje dla Ciebie' : 'koszty stałe przewyższają zysk'} strong tone={n.profit - fixedCosts >= 0 ? 'good' : 'bad'} />
        </dl>
      ) : (
        <p className="mt-3 text-xs leading-relaxed text-white/50">
          Zysk nie uwzględnia pensji, czynszu ani prądu.
          {onAddFixedCosts && <> <button type="button" onClick={onAddFixedCosts} className="font-semibold text-white/80 underline underline-offset-2 hover:text-white">Dodaj koszty stałe</button>, żeby zobaczyć zysk na czysto.</>}
        </p>
      )}
      {s.estimatedShare > 0.05 && (
        <p className="mt-2 text-xs leading-relaxed text-amber-300/90">
          {`${formatPercent(s.estimatedShare * 100)} sprzedaży to produkty bez receptury – ich surowce są szacowane.`}
        </p>
      )}
    </>
  )
}

function ClubShare({ s, p }: { s: AnalyticsSummary; p: AnalyticsSummary }) {
  const clubNet = s.clubNet ?? 0
  const share = ratio(clubNet * 100, s.net) ?? 0
  return (
    <div className="mt-5 flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
        <span className="font-bold text-white">
          <span className="mr-1.5 inline-block size-2 rounded-full bg-amber-400" aria-hidden="true" />
          {`Yummy Club ${formatMoney(clubNet)}`}
          <span className="ml-1.5 font-semibold text-white/60">{`${formatPercent(share)} sprzedaży`}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 text-white/60">
          {`${formatCount(s.clubOrders ?? 0)} zam. od ${formatCount(s.clubMembers ?? 0)} klubowiczów`}
          <Trend current={clubNet} previous={p.clubNet ?? 0} />
        </span>
      </div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-white/15" role="img" aria-label={`Yummy Club ${formatPercent(share)} sprzedaży, reszta ${formatPercent(100 - share)}`}>
        <div className="bg-amber-400" style={{ width: `${Math.min(100, share)}%` }} />
      </div>
      <p className="text-xs text-white/50">{`Reszta klientów (bez konta w klubie): ${formatMoney(Math.max(0, s.net - clubNet))} · klub dostał ${formatMoney(s.clubDiscounts ?? 0)} rabatów`}</p>
    </div>
  )
}

function TurnoverCells({ s, p }: { s: AnalyticsSummary; p: AnalyticsSummary }) {
  return (
    <>
    <ClubShare s={s} p={p} />
    <dl className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
      <HeroCell label="Zamówienia" value={formatCount(s.orders)} hint="zrealizowane" trend={<Trend current={s.orders} previous={p.orders} />} />
      <HeroCell label="Średni koszyk" value={formatMoney(s.avgBasket)} hint="na jedno zamówienie, po rabatach" trend={<Trend current={s.avgBasket} previous={p.avgBasket} />} />
      <HeroCell
        label="Rabaty"
        value={formatMoney(s.discounts)}
        hint={`${formatPercent(ratio(s.discounts * 100, s.gross))} pełnych cen${s.refunds > 0 ? ` · zwroty ${formatMoney(s.refunds)}` : ''}`}
        trend={<Trend current={s.discounts} previous={p.discounts} lowerIsBetter />}
      />
      <HeroCell
        label="Anulowane"
        value={formatCount(s.cancelled)}
        hint={s.cancelled ? `za ${formatMoney(s.cancelledValue)} · nie wliczone` : 'żadnych w tym okresie'}
        trend={<Trend current={s.cancelled} previous={p.cancelled} lowerIsBetter />}
      />
    </dl>
    </>
  )
}

function Bone({ className }: { className: string }): ReactNode {
  return <div className={cn('animate-pulse rounded-md', className)} />
}

/** Dark tile only – used by the details view while the report loads. */
export function ProfitTileSkeleton() {
  return (
    <div className="flex flex-col gap-4 rounded-2xl bg-zinc-900 p-4 sm:p-6" aria-hidden="true">
      <div className="flex justify-between gap-2"><Bone className="h-9 w-32 rounded-xl bg-white/10" /><Bone className="h-9 w-56 rounded-xl bg-white/10" /></div>
      <Bone className="h-3 w-40 bg-white/10" />
      <Bone className="h-12 w-56 bg-white/10" />
      <Bone className="h-3 w-full rounded-full bg-white/10" />
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Bone key={i} className="h-20 rounded-xl bg-white/5" />)}</div>
    </div>
  )
}

/** Same footprint as the loaded panel, so nothing jumps when the numbers arrive. */
export function ProfitPanelSkeleton() {
  return (
    <ProfitTileSkeleton />
  )
}
