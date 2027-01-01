'use client'

import { useState, type ReactNode } from 'react'
import useSWR from 'swr'
import { ArrowDownRight, ArrowLeftRight, ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, Loader2, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { STATS_SWR } from '@/lib/marketing-dashboard'
import {
  ANALYTICS_PERIOD_KEY, DAYS_PER_MONTH, FIXED_COST_CATEGORY_LABEL, fixedCostsForPeriod, jsonFetcher, rangeDays, ratio, shiftDay, warsawToday,
  type AnalyticsSummary, type FixedCost, type PeriodReport,
} from '@/lib/analytics'
import { monthEnd, monthStart, shiftMonth } from '@/lib/marketing-range'
import { useFixedCosts } from './use-fixed-costs'
import { formatCount, formatMoney, formatPercent } from './analytics-parts'
import { profitNumbers } from './profit-hero'

type Preset = 'today' | '7' | 'month' | 'custom'
export type ProfitMode = 'profit' | 'turnover'
type TaxBasis = 'gross' | 'net'
type Range = { from: string; to: string }
type PanelState = { preset: Preset; mode: ProfitMode; monthOffset: number; custom: Range }

const PRESETS: Array<{ id: Preset; label: string }> = [
  { id: 'today', label: 'Dzisiaj' },
  { id: '7', label: '7 dni' },
  { id: 'month', label: 'Ten mies.' },
  { id: 'custom', label: 'Własny' },
]
const MAX_DAYS = 365
const MAX_MONTH_BACK = 24
const DEFAULT_DAYS = 7
const PANEL_STATE_KEY = 'ui:profit-panel'

export const lastDays = (days: number, today = warsawToday()): Range => ({ from: shiftDay(today, -(days - 1)), to: today })
export const periodKey = ({ from, to }: Range, full = false) => `${ANALYTICS_PERIOD_KEY}?from=${from}&to=${to}${full ? '&full=1' : ''}`

function rangeForState(preset: Preset, monthOffset: number, custom: Range, today: string): Range {
  if (preset === 'today') return { from: today, to: today }
  if (preset === 'month') {
    if (monthOffset >= 0) return { from: monthStart(today), to: today }
    const start = shiftMonth(today, monthOffset)
    return { from: start, to: monthEnd(start) }
  }
  if (preset === 'custom') return custom
  return lastDays(7, today)
}

const monthNameFormat = new Intl.DateTimeFormat('pl-PL', { month: 'long', timeZone: 'UTC' })
function formatMonthChoice(today: string, offset: number) {
  const start = offset === 0 ? monthStart(today) : shiftMonth(today, offset)
  const date = new Date(`${start}T12:00:00Z`)
  const raw = monthNameFormat.format(date)
  const name = raw.charAt(0).toUpperCase() + raw.slice(1)
  const sameYear = start.slice(0, 4) === today.slice(0, 4)
  return sameYear ? name : `${name} ${start.slice(0, 4)}`
}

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
  const { data: state = { preset: String(DEFAULT_DAYS) as Preset, mode: 'profit', monthOffset: 0, custom: lastDays(14, today) }, mutate } = useSWR<PanelState>(PANEL_STATE_KEY, null, { revalidateOnMount: false, revalidateOnFocus: false })
  const update = (patch: Partial<PanelState>) => mutate({ ...state, ...patch }, { revalidate: false })
  const monthOffset = Math.max(-MAX_MONTH_BACK, Math.min(0, state.monthOffset ?? 0))
  const range = rangeForState(state.preset, monthOffset, state.custom, today)
  const customError = state.preset === 'custom'
    ? state.custom.from > state.custom.to ? 'Początek musi być przed końcem.' : rangeDays(state.custom.from, state.custom.to) > MAX_DAYS ? 'Maksymalnie 365 dni.' : null
    : null
  return {
    ...state,
    monthOffset,
    today,
    range,
    customError,
    key: (full = false) => (customError ? null : periodKey(range, full)),
    setPreset: (preset: Preset) => update({ preset, ...(preset === 'month' ? { monthOffset: 0 } : {}) }),
    stepMonth: (delta: number) => {
      const base = state.preset === 'month' ? monthOffset : 0
      const next = Math.max(-MAX_MONTH_BACK, Math.min(0, base + delta))
      update({ preset: 'month', monthOffset: next })
    },
    selectMonth: () => update({ preset: 'month', monthOffset }),
    setMode: (mode: ProfitMode) => update({ mode }),
    setCustom: (custom: Range) => update({ custom }),
  }
}
export type ProfitPeriod = ReturnType<typeof useProfitPeriod>

const dayFormat = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const formatDay = (day: string) => dayFormat.format(new Date(`${day}T00:00:00Z`))
const formatRange = ({ fromDay, toDay }: { fromDay: string; toDay: string }) => (fromDay === toDay ? formatDay(fromDay) : `${formatDay(fromDay)} - ${formatDay(toDay)}`)

const turnoverGross = (s: AnalyticsSummary) => Math.round((s.net + s.deliveryFees) * 100) / 100
const turnoverVatTax = (s: AnalyticsSummary) => s.vatTax ?? 0
const turnoverNet = (s: AnalyticsSummary) => s.vatNet ?? Math.max(0, Math.round((turnoverGross(s) - turnoverVatTax(s)) * 100) / 100)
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
        'inline-flex shrink-0 items-center gap-0.5 rounded-full font-bold tabular-nums',
        large ? 'px-2.5 py-1 text-xs sm:text-sm' : 'px-1.5 py-0.5 text-[11px]',
        pct === null || flat
          ? 'bg-zinc-100 text-zinc-600'
          : good
            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200/80'
            : 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-200/80',
      )}
    >
      <Icon className={large ? 'size-3.5 sm:size-4' : 'size-3'} aria-hidden="true" />
      {text}
      <span className="sr-only"> względem poprzedniego okresu</span>
    </span>
  )
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  stretch,
}: {
  label: string
  value: T | null
  options: Array<{ id: T; label: string }>
  onChange: (id: T) => void
  stretch?: boolean
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-xl bg-zinc-100 p-1 [scrollbar-width:none]', stretch && 'w-full sm:w-auto')}
    >
      {options.map((o) => {
        const selected = value === o.id
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(o.id)}
            className={cn(
              'h-8 shrink-0 whitespace-nowrap rounded-lg px-2.5 text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              stretch && 'flex-1 sm:flex-initial',
              selected ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-800',
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

function MonthStepper({
  label,
  active,
  canPrev,
  canNext,
  onPrev,
  onNext,
  onSelect,
}: {
  label: string
  active: boolean
  canPrev: boolean
  canNext: boolean
  onPrev: () => void
  onNext: () => void
  onSelect: () => void
}) {
  return (
    <div
      className={cn(
        'inline-flex h-10 shrink-0 items-center rounded-xl p-1 transition-colors',
        active ? 'bg-zinc-900 text-white shadow-sm' : 'bg-zinc-100 text-zinc-700',
      )}
      aria-label="Wybór miesiąca"
    >
      <button
        type="button"
        onClick={onPrev}
        disabled={!canPrev}
        aria-label="Poprzedni miesiąc"
        className={cn(
          'grid size-8 place-items-center rounded-lg transition-colors disabled:opacity-30',
          active ? 'hover:bg-white/15' : 'hover:bg-white hover:text-zinc-900',
        )}
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onSelect}
        className="min-w-[5.75rem] px-2 text-center text-xs font-bold whitespace-nowrap"
      >
        {label}
      </button>
      <button
        type="button"
        onClick={onNext}
        disabled={!canNext}
        aria-label="Następny miesiąc"
        className={cn(
          'grid size-8 place-items-center rounded-lg transition-colors disabled:opacity-30',
          active ? 'hover:bg-white/15' : 'hover:bg-white hover:text-zinc-900',
        )}
      >
        <ChevronRight className="size-4" aria-hidden="true" />
      </button>
    </div>
  )
}

const dateInput = 'h-9 min-w-0 rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 text-sm font-medium text-zinc-900 outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20'

type DetailLine = { label: string; value: string; sign?: '-' | '+' | '='; muted?: boolean; bold?: boolean }

function LedgerRow({
  sign,
  dot,
  label,
  sublabel,
  value,
  trend,
  highlight,
  expanded,
  onToggle,
  details,
  note,
  footerAction,
}: {
  sign?: '-' | '+' | '='
  dot?: string
  label: string
  sublabel?: string
  value: string
  trend?: ReactNode
  highlight?: 'good' | 'bad' | 'neutral' | 'subtotal'
  expanded?: boolean
  onToggle?: () => void
  details?: DetailLine[]
  note?: string
  footerAction?: ReactNode
}) {
  const rowBg = highlight === 'good'
    ? 'bg-emerald-50/70'
    : highlight === 'bad'
      ? 'bg-red-50/70'
      : highlight === 'neutral'
        ? 'bg-zinc-50'
        : highlight === 'subtotal'
          ? 'bg-zinc-50/60'
          : ''

  const valueColor = highlight === 'good'
    ? 'text-emerald-700'
    : highlight === 'bad'
      ? 'text-red-700'
      : sign === '-'
        ? 'text-zinc-700'
        : sign === '+'
          ? 'text-sky-700'
          : 'text-zinc-900'

  const signBadge = sign === '-'
    ? 'bg-rose-50 text-rose-600 ring-rose-200/70'
    : sign === '+'
      ? 'bg-sky-50 text-sky-600 ring-sky-200/70'
      : sign === '='
        ? highlight === 'bad'
          ? 'bg-red-100 text-red-700 ring-red-200'
          : highlight === 'good'
            ? 'bg-emerald-100 text-emerald-700 ring-emerald-200'
            : 'bg-zinc-200 text-zinc-800 ring-zinc-300'
        : 'bg-zinc-100 text-zinc-500 ring-zinc-200/70'

  const isFinal = highlight === 'good' || highlight === 'bad' || highlight === 'neutral'

  const headerContent = (
    <div className="flex w-full items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        {sign ? (
          <span className={cn('grid size-6 shrink-0 place-items-center rounded-lg text-xs font-black ring-1 ring-inset', signBadge)} aria-hidden="true">
            {sign}
          </span>
        ) : (
          <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-zinc-100" aria-hidden="true">
            <span className={cn('size-2 rounded-full', dot ?? 'bg-zinc-400')} />
          </span>
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className={cn('text-sm', isFinal ? 'font-extrabold text-zinc-900' : highlight === 'subtotal' ? 'font-bold text-zinc-800' : 'font-semibold text-zinc-800')}>
              {label}
            </span>
            {sublabel && <span className="text-xs font-medium text-zinc-500">{sublabel}</span>}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <div className="hidden sm:block">{trend}</div>
        <span className={cn('text-right tabular-nums', isFinal ? 'text-base font-black sm:text-lg' : 'text-sm font-bold sm:text-base', valueColor)}>
          {value}
        </span>
        {onToggle ? (
          <ChevronDown className={cn('size-4 shrink-0 text-zinc-400 transition-transform', expanded && 'rotate-180 text-zinc-700')} aria-hidden="true" />
        ) : (
          <span className="w-4 shrink-0" aria-hidden="true" />
        )}
      </div>
    </div>
  )

  return (
    <div className={rowBg}>
      {onToggle ? (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="flex w-full items-center px-3.5 py-3 text-left transition-colors hover:bg-zinc-50/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:px-4"
        >
          {headerContent}
        </button>
      ) : (
        <div className="flex w-full items-center px-3.5 py-3 sm:px-4">
          {headerContent}
        </div>
      )}

      {expanded && (details || note || footerAction) && (
        <div className="border-t border-zinc-100 bg-zinc-50/90 px-4 py-3 text-xs sm:pl-12">
          {details && (
            <dl className="flex flex-col gap-1.5">
              {details.map((row) => (
                <div key={row.label} className={cn('flex items-baseline justify-between gap-3', row.bold && 'mt-1 border-t border-zinc-200/80 pt-1.5')}>
                  <dt className={cn('min-w-0', row.bold ? 'font-bold text-zinc-900' : row.muted ? 'text-zinc-500' : 'text-zinc-700')}>
                    {row.sign && (
                      <span className={cn('mr-1.5 font-black', row.sign === '-' ? 'text-rose-600' : row.sign === '+' ? 'text-sky-600' : 'text-emerald-700')}>
                        {row.sign}
                      </span>
                    )}
                    {row.label}
                  </dt>
                  <dd className={cn('shrink-0 tabular-nums', row.bold ? 'font-black text-zinc-900' : row.sign === '-' ? 'font-semibold text-rose-700' : 'font-semibold text-zinc-800')}>
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {note && <p className="mt-2.5 border-t border-zinc-200/70 pt-2 text-[11px] leading-relaxed text-zinc-500">{note}</p>}
          {footerAction && <div className="mt-2.5">{footerAction}</div>}
        </div>
      )}
    </div>
  )
}

/** High-contrast financial card: period, Zysk/Obrót switch, headline metric and vertical step-by-step ledger. */
export function ProfitPanel({
  period,
  data,
  busy,
  action,
  onOpen,
}: {
  period: ProfitPeriod
  data: PeriodReport
  busy: boolean
  action?: ReactNode
  onOpen?: (id: string) => void
  compact?: boolean
}) {
  const { preset, mode, monthOffset, custom, today, customError } = period
  const [taxBasis, setTaxBasis] = useState<TaxBasis>('gross')
  const fixed = useFixedCosts()
  const s = data.summary
  const p = data.previous.summary
  const days = data.range.days
  const n = profitNumbers(s)
  const pn = profitNumbers(p)
  const activeFixed = (fixed.data?.costs ?? []).filter((c) => c.active)
  const fixedCosts = fixedCostsForPeriod(fixed.data?.costs, days).period
  const prevLabel = formatRange(data.previous.range)
  const monthLabel = formatMonthChoice(today, monthOffset)

  const periodLabel =
    preset === 'today'
      ? 'dzisiaj'
      : preset === 'month'
        ? monthOffset === 0
          ? `${monthLabel.toLowerCase()} (do dziś)`
          : monthLabel.toLowerCase()
        : preset === 'custom'
          ? formatRange(data.range)
          : `ostatnie ${days} dni`

  const finalProfit = n.profit - fixedCosts
  const prevFinalProfit = pn.profit - fixedCosts

  const grossTurnover = turnoverGross(s)
  const prevGrossTurnover = turnoverGross(p)
  const netTurnover = turnoverNet(s)
  const prevNetTurnover = turnoverNet(p)
  const vatTax = turnoverVatTax(s)
  const showGross = taxBasis === 'gross'

  const turnoverHeadlineValue = showGross ? grossTurnover : netTurnover
  const turnoverHeadlinePrev = showGross ? prevGrossTurnover : prevNetTurnover
  const avgBasket = s.orders > 0 ? turnoverHeadlineValue / s.orders : 0

  const headline = mode === 'profit'
    ? {
        label: fixedCosts > 0 ? 'Zysk (po wszystkich kosztach)' : 'Zysk (po surowcach i reklamach)',
        value: finalProfit,
        prev: prevFinalProfit,
        positive: finalProfit >= 0,
      }
    : {
        label: showGross ? 'Obrót brutto' : 'Obrót netto',
        value: turnoverHeadlineValue,
        prev: turnoverHeadlinePrev,
        positive: true,
      }

  const per100 = s.net > 0 ? Math.round((finalProfit / s.net) * 100) : null
  const activePresetPill: Preset | null = preset === 'month' && monthOffset < 0 ? null : preset

  return (
    <div
      className={cn(
        'overflow-hidden rounded-2xl border border-zinc-200/90 bg-white p-4 text-zinc-900 shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition-opacity sm:p-6',
        busy && 'opacity-80',
      )}
      aria-busy={busy}
    >
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <Segmented
          label="Co pokazać"
          value={mode}
          onChange={period.setMode}
          stretch
          options={[{ id: 'profit', label: 'Zysk' }, { id: 'turnover', label: 'Obrót' }]}
        />
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
          {busy && <Loader2 className="hidden size-4 shrink-0 animate-spin text-zinc-400 sm:block" aria-label="Odświeżanie" />}
          <Segmented label="Okres" value={activePresetPill} onChange={period.setPreset} options={PRESETS} stretch />
          <div className="flex items-center justify-between gap-2 sm:justify-end">
            {busy && <Loader2 className="size-4 shrink-0 animate-spin text-zinc-400 sm:hidden" aria-label="Odświeżanie" />}
            <MonthStepper
              label={monthLabel}
              active={preset === 'month' && monthOffset < 0}
              canPrev={monthOffset > -MAX_MONTH_BACK}
              canNext={monthOffset < 0}
              onPrev={() => period.stepMonth(-1)}
              onNext={() => period.stepMonth(1)}
              onSelect={period.selectMonth}
            />
          </div>
        </div>
      </div>

      {preset === 'custom' && (
        <div className="mt-3 flex flex-wrap items-end gap-2 border-b border-zinc-100 pb-3">
          <label className="flex flex-col gap-1 text-[11px] font-semibold text-zinc-500">
            Od
            <input type="date" className={dateInput} value={custom.from} max={today} min={shiftDay(today, -730)} onChange={(e) => e.target.value && period.setCustom({ ...custom, from: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-semibold text-zinc-500">
            Do
            <input type="date" className={dateInput} value={custom.to} max={today} min={shiftDay(today, -730)} onChange={(e) => e.target.value && period.setCustom({ ...custom, to: e.target.value })} />
          </label>
          {customError && <p role="alert" className="pb-2 text-xs font-semibold text-red-600">{customError}</p>}
        </div>
      )}

      <div className="mt-5 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">{`${headline.label} · ${periodLabel}`}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 sm:gap-2.5">
            <div className="flex items-baseline gap-1.5">
              <p className={cn('text-3xl font-black tabular-nums tracking-tight sm:text-5xl', headline.positive ? (mode === 'profit' ? 'text-emerald-600' : 'text-zinc-900') : 'text-red-600')}>
                {formatMoney(headline.value)}
              </p>
              {mode === 'turnover' && (
                <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-zinc-600 sm:text-xs">
                  {showGross ? 'brutto' : 'netto'}
                </span>
              )}
            </div>
            {mode === 'turnover' && (
              <button
                type="button"
                onClick={() => setTaxBasis((cur) => (cur === 'gross' ? 'net' : 'gross'))}
                aria-pressed={taxBasis === 'net'}
                aria-label={showGross ? 'Przełącz na obrót netto (bez VAT)' : 'Przełącz na obrót brutto (z VAT)'}
                title={showGross ? 'Przełącz na obrót netto (bez VAT)' : 'Przełącz na obrót brutto (z VAT)'}
                className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-600 transition-colors hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:h-7 sm:w-auto sm:gap-1 sm:px-2.5 sm:text-xs sm:font-bold"
              >
                <ArrowLeftRight className="size-3.5 shrink-0 text-zinc-500" aria-hidden="true" />
                <span className="hidden sm:inline">{showGross ? 'na netto' : 'na brutto'}</span>
              </button>
            )}
            <Trend current={headline.value} previous={headline.prev} large />
          </div>
          <p className="mt-2 text-pretty text-sm text-zinc-500">
            {`Poprzednio (${prevLabel}): `}
            <strong className="font-bold text-zinc-800">{formatMoney(headline.prev)}</strong>
            {mode === 'profit' && per100 !== null && (
              <span>{per100 >= 0 ? ` · z każdych 100 zł zostaje ${per100} zł` : ` · dopłacasz ${Math.abs(per100)} zł na 100 zł sprzedaży`}</span>
            )}
            {mode === 'turnover' && (
              <span>
                {` · ${showGross ? `netto ${formatMoney(netTurnover)}` : `brutto ${formatMoney(grossTurnover)}`} (VAT ${formatMoney(vatTax)}) · ${formatCount(s.orders)} zam., śr. ${formatMoney(avgBasket)}`}
              </span>
            )}
          </p>
        </div>
        {action}
      </div>

      {mode === 'profit'
        ? <ProfitLedger data={data} fixedCosts={fixedCosts} activeFixed={activeFixed} days={days} onOpenFixedCosts={onOpen && fixed.data ? () => onOpen('fixed-costs') : undefined} />
        : <TurnoverLedger data={data} taxBasis={taxBasis} />}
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

  return (
    <section aria-label="Zysk i sprzedaż" className="flex flex-col gap-3">
      <ProfitPanel
        period={period}
        data={data}
        busy={isLoading || isValidating}
        onOpen={onOpen}
        action={(
          <button
            type="button"
            onClick={() => onOpen('profit')}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 self-stretch rounded-xl bg-zinc-900 px-4 text-sm font-bold text-white shadow-sm transition-all hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 sm:self-start"
          >
            {period.mode === 'profit' ? 'Szczegóły zysku' : 'Szczegóły sprzedaży'}
            <ChevronRight className="size-4 text-primary" aria-hidden="true" />
          </button>
        )}
      />
    </section>
  )
}

type ProfitRowId = 'sales' | 'cogs' | 'ads' | 'fixed'

function ProfitLedger({
  data,
  fixedCosts,
  activeFixed,
  days,
  onOpenFixedCosts,
}: {
  data: PeriodReport
  fixedCosts: number
  activeFixed: FixedCost[]
  days: number
  onOpenFixedCosts?: () => void
}) {
  const s = data.summary
  const p = data.previous.summary
  const [openRow, setOpenRow] = useState<ProfitRowId | null>(null)
  const n = profitNumbers(s)
  const pn = profitNumbers(p)
  const pkgCogs = data.packaging?.cogs ?? 0
  const pkgRevenue = data.packaging?.revenue ?? 0
  const foodCogs = Math.max(0, s.cogs - pkgCogs)
  const campaignsWithSpend = (data.campaigns ?? []).filter((c) => c.spend > 0)
  const toggle = (id: ProfitRowId) => setOpenRow((cur) => (cur === id ? null : id))

  const fixedShare = s.net > 0 ? (fixedCosts / s.net) * 100 : 0
  const finalProfit = n.profit - fixedCosts
  const finalProfitShare = s.net > 0 ? (finalProfit / s.net) * 100 : 0

  const bar = [
    { key: 'cogs', label: 'Surowce', value: s.cogs, share: n.cogsShare, color: 'bg-zinc-400' },
    { key: 'ads', label: 'Reklamy', value: s.adSpend, share: n.adShare, color: 'bg-amber-400' },
    ...(fixedCosts > 0 ? [{ key: 'fixed', label: 'Koszty stałe', value: fixedCosts, share: fixedShare, color: 'bg-sky-400' }] : []),
    { key: 'profit', label: 'Zysk', value: Math.max(0, finalProfit), share: Math.max(0, finalProfitShare), color: 'bg-emerald-500' },
  ]

  return (
    <div className="mt-5 flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <div
          className="flex h-2.5 w-full overflow-hidden rounded-full bg-zinc-100"
          role="img"
          aria-label={`Ze sprzedaży ${formatMoney(s.net)}: ${bar.map((b) => `${b.label} ${formatMoney(b.value)}`).join(', ')}`}
        >
          {s.net > 0 && bar.map((part) => part.share > 0 && <div key={part.key} className={part.color} style={{ width: `${Math.min(100, part.share)}%` }} />)}
        </div>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-600">
          {bar.map((part) => (
            <li key={part.key} className="flex items-center gap-1.5">
              <span className={cn('size-2 rounded-full', part.color)} aria-hidden="true" />
              <span>{part.label}</span>
              <span className="font-bold tabular-nums text-zinc-900">{formatPercent(part.share)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="overflow-hidden rounded-xl border border-zinc-200/80 bg-white divide-y divide-zinc-100">
        <LedgerRow
          dot="bg-zinc-700"
          label="Sprzedaż (jedzenie i opakowania)"
          sublabel={`${formatCount(s.orders)} zam. · bez kosztów`}
          value={formatMoney(s.net)}
          trend={<Trend current={s.net} previous={p.net} />}
          expanded={openRow === 'sales'}
          onToggle={() => toggle('sales')}
          details={[
            { label: 'Ceny z menu (przed rabatami)', value: formatMoney(s.gross) },
            ...(s.discounts > 0 ? [{ label: 'Promocje, kody i rabaty', value: `- ${formatMoney(s.discounts)}`, sign: '-' as const }] : []),
            ...(s.refunds > 0 ? [{ label: 'Zwroty pozycji', value: `- ${formatMoney(s.refunds)}`, sign: '-' as const }] : []),
            { label: `Sprzedaż razem (w tym opakowania ${formatMoney(pkgRevenue)})`, value: formatMoney(s.net), sign: '=', bold: true },
          ]}
          note={`Dostawy (${formatMoney(s.deliveryFees)}) są poza marżą na jedzeniu - pełny obrót z dowozem to ${formatMoney(turnoverGross(s))} (zakładka „Obrót” u góry).`}
        />

        <LedgerRow
          sign="-"
          label="Surowce i opakowania"
          sublabel={`${formatPercent(n.cogsShare)} · zostaje ${formatMoney(n.afterFood)}`}
          value={`- ${formatMoney(s.cogs)}`}
          trend={<Trend current={s.cogs} previous={p.cogs} lowerIsBetter />}
          expanded={openRow === 'cogs'}
          onToggle={() => toggle('cogs')}
          details={[
            { label: 'Składniki jedzenia i napojów', value: formatMoney(foodCogs) },
            { label: `Opakowania wydane (${formatCount(data.packaging?.qty ?? 0)} szt.)`, value: formatMoney(pkgCogs) },
            ...(data.packaging?.kinds ?? []).slice(0, 5).map((k) => ({
              label: `- ${k.name} (${formatCount(k.qty)} szt.)`,
              value: formatMoney(k.cogs),
              muted: true,
            })),
            { label: 'Razem surowce i opakowania', value: formatMoney(s.cogs), sign: '=', bold: true },
          ]}
          note={s.estimatedShare > 0.05 ? `${formatPercent(s.estimatedShare * 100)} sprzedaży stanowią produkty bez wpisanej receptury - ich koszt jest szacowany wg % food cost.` : undefined}
        />

        <LedgerRow
          sign="-"
          label="Reklamy"
          sublabel={s.adSpend > 0 ? formatPercent(n.adShare) : 'brak wydatków'}
          value={s.adSpend > 0 ? `- ${formatMoney(s.adSpend)}` : formatMoney(0)}
          trend={s.adSpend > 0 || p.adSpend > 0 ? <Trend current={s.adSpend} previous={p.adSpend} lowerIsBetter /> : undefined}
          expanded={s.adSpend > 0 && openRow === 'ads'}
          onToggle={s.adSpend > 0 ? () => toggle('ads') : undefined}
          details={s.adSpend > 0 ? [
            ...(campaignsWithSpend.length > 0
              ? campaignsWithSpend.map((c) => ({ label: `${c.name} (${c.orders} zam.)`, value: formatMoney(c.spend) }))
              : [{ label: 'Wydatki wpisane w Kampaniach', value: formatMoney(s.adSpend) }]),
            { label: 'Razem wydatki na reklamy', value: formatMoney(s.adSpend), sign: '=', bold: true },
          ] : undefined}
        />

        {fixedCosts > 0 ? (
          <>
            <LedgerRow
              sign="="
              label="Zysk bez kosztów stałych"
              sublabel={`${formatPercent(n.profitShare)} sprzedaży`}
              value={formatMoney(n.profit)}
              highlight="subtotal"
              trend={<Trend current={n.profit} previous={pn.profit} />}
            />

            <LedgerRow
              sign="-"
              label="Koszty stałe"
              sublabel={`pensje, czynsz, prąd (${days === 1 ? '1 dzień' : `${days} dni`})`}
              value={`- ${formatMoney(fixedCosts)}`}
              expanded={openRow === 'fixed'}
              onToggle={() => toggle('fixed')}
              details={[
                ...activeFixed.map((c) => ({
                  label: `${c.name} (${FIXED_COST_CATEGORY_LABEL[c.category] ?? c.category})`,
                  value: formatMoney((c.monthly_amount * days) / DAYS_PER_MONTH),
                })),
                { label: `Razem za ${days === 1 ? '1 dzień' : `${days} dni`} okresu`, value: formatMoney(fixedCosts), sign: '=', bold: true },
              ]}
              note={`Miesięczne koszty stałe (${formatMoney(fixedCostsForPeriod(activeFixed, days).monthly)}) rozłożone na wybrane dni - średnio ok. ${formatMoney(fixedCostsForPeriod(activeFixed, 1).period)} na dzień.`}
              footerAction={onOpenFixedCosts && (
                <button
                  type="button"
                  onClick={onOpenFixedCosts}
                  className="font-bold text-zinc-800 underline underline-offset-2 hover:text-primary"
                >
                  Edytuj koszty stałe
                </button>
              )}
            />

            <LedgerRow
              sign="="
              label="Zysk na czysto"
              sublabel={finalProfit >= 0 ? 'po wszystkich kosztach' : 'koszty przewyższają zysk'}
              value={formatMoney(finalProfit)}
              highlight={finalProfit >= 0 ? 'good' : 'bad'}
              trend={<Trend current={finalProfit} previous={pn.profit - fixedCosts} />}
            />
          </>
        ) : (
          <LedgerRow
            sign="="
            label="Zysk (bez kosztów stałych)"
            sublabel={`${formatPercent(n.profitShare)} sprzedaży`}
            value={formatMoney(n.profit)}
            highlight={n.profit >= 0 ? 'good' : 'bad'}
            trend={<Trend current={n.profit} previous={pn.profit} />}
          />
        )}
      </div>

      <p className="text-xs leading-relaxed text-zinc-500">
        Dotknij wiersz, żeby rozwinąć szczegóły.
        {fixedCosts === 0 && (
          <>
            {' '}Zysk nie zawiera jeszcze pensji, czynszu ani prądu -{' '}
            {onOpenFixedCosts && (
              <button type="button" onClick={onOpenFixedCosts} className="font-bold text-zinc-800 underline underline-offset-2 hover:text-primary">
                dodaj koszty stałe
              </button>
            )}
            {!onOpenFixedCosts && 'dodaj koszty stałe'}
            , żeby widzieć wynik po wszystkim.
          </>
        )}
      </p>

      {s.estimatedShare > 0.05 && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 ring-1 ring-inset ring-amber-200/70">
          {`${formatPercent(s.estimatedShare * 100)} sprzedaży to produkty bez receptury - ich surowce są szacowane.`}
        </p>
      )}
    </div>
  )
}

type TurnoverRowId = 'gross' | 'discounts' | 'delivery' | 'turnover' | 'vat'

function TurnoverLedger({ data, taxBasis }: { data: PeriodReport; taxBasis: TaxBasis }) {
  const s = data.summary
  const p = data.previous.summary
  const [openRow, setOpenRow] = useState<TurnoverRowId | null>(null)
  const grossTotal = turnoverGross(s)
  const prevGrossTotal = turnoverGross(p)
  const netTotal = turnoverNet(s)
  const prevNetTotal = turnoverNet(p)
  const vatTax = turnoverVatTax(s)
  const avgTurnoverBasket = s.orders > 0 ? grossTotal / s.orders : 0
  const discountsAndRefunds = Math.round((s.discounts + s.refunds) * 100) / 100
  const prevDiscountsAndRefunds = Math.round((p.discounts + p.refunds) * 100) / 100
  const pkgRevenue = data.packaging?.revenue ?? 0
  const clubNet = s.clubNet ?? 0
  const clubShare = ratio(clubNet * 100, s.net) ?? 0
  const toggle = (id: TurnoverRowId) => setOpenRow((cur) => (cur === id ? null : id))
  const showGross = taxBasis === 'gross'

  const vatDetails: DetailLine[] = [
    ...(s.vat ?? []).map((v) => ({
      label: `VAT ${v.vat} (${v.rate}%) z ${formatMoney(v.gross)}`,
      value: formatMoney(v.tax),
    })),
    { label: 'Podatek VAT razem', value: formatMoney(vatTax), sign: '=', bold: true },
  ]

  return (
    <div className="mt-5 flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
          <span className="font-bold text-zinc-800">
            <span className="mr-1.5 inline-block size-2 rounded-full bg-amber-400" aria-hidden="true" />
            {`Yummy Club: ${formatMoney(clubNet)} (${formatPercent(clubShare)})`}
          </span>
          <span className="text-zinc-500">
            {`${formatCount(s.clubOrders ?? 0)} zam. od ${formatCount(s.clubMembers ?? 0)} klubowiczów · pozostali ${formatMoney(Math.max(0, s.net - clubNet))}`}
          </span>
        </div>
        <div
          className="flex h-2.5 w-full overflow-hidden rounded-full bg-zinc-100"
          role="img"
          aria-label={`Yummy Club ${formatPercent(clubShare)} sprzedaży, pozostali ${formatPercent(100 - clubShare)}`}
        >
          <div className="bg-amber-400" style={{ width: `${Math.min(100, clubShare)}%` }} />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-zinc-200/80 bg-white divide-y divide-zinc-100">
        <LedgerRow
          dot="bg-zinc-700"
          label="Ceny z menu (przed rabatami)"
          value={formatMoney(s.gross)}
          trend={<Trend current={s.gross} previous={p.gross} />}
          expanded={openRow === 'gross'}
          onToggle={() => toggle('gross')}
          details={[
            { label: 'Jedzenie i napoje (przed rabatami)', value: formatMoney(Math.max(0, s.gross - pkgRevenue)) },
            { label: `Opakowania na paragonach (${formatCount(data.packaging?.qty ?? 0)} szt.)`, value: formatMoney(pkgRevenue) },
            { label: 'Wartość cennikowa razem', value: formatMoney(s.gross), sign: '=', bold: true },
          ]}
        />

        <LedgerRow
          sign="-"
          label="Promocje, kody i zwroty"
          sublabel={discountsAndRefunds > 0 ? `${formatPercent(ratio(s.discounts * 100, s.gross))} menu` : 'brak'}
          value={discountsAndRefunds > 0 ? `- ${formatMoney(discountsAndRefunds)}` : formatMoney(0)}
          trend={discountsAndRefunds > 0 || prevDiscountsAndRefunds > 0 ? <Trend current={discountsAndRefunds} previous={prevDiscountsAndRefunds} lowerIsBetter /> : undefined}
          expanded={discountsAndRefunds > 0 && openRow === 'discounts'}
          onToggle={discountsAndRefunds > 0 ? () => toggle('discounts') : undefined}
          details={discountsAndRefunds > 0 ? [
            ...(s.discounts > 0 ? [{ label: 'Promocje, kody i Stars razem', value: formatMoney(s.discounts) }] : []),
            ...(data.discountKinds ?? []).slice(0, 4).map((d) => ({
              label: `- ${d.label} (${formatCount(d.uses)}×)`,
              value: formatMoney(d.amount),
              muted: true,
            })),
            ...(s.refunds > 0 ? [{ label: 'Zwroty pozycji', value: formatMoney(s.refunds) }] : []),
            { label: 'Razem promocje i zwroty', value: formatMoney(discountsAndRefunds), sign: '=', bold: true },
          ] : undefined}
        />

        <LedgerRow
          sign="+"
          label="Dostawy (opłaty za dowóz)"
          value={`+ ${formatMoney(s.deliveryFees)}`}
          trend={s.deliveryFees > 0 || p.deliveryFees > 0 ? <Trend current={s.deliveryFees} previous={p.deliveryFees} /> : undefined}
          expanded={openRow === 'delivery' && (s.deliveryFees > 0 || s.cancelled > 0)}
          onToggle={s.deliveryFees > 0 || s.cancelled > 0 ? () => toggle('delivery') : undefined}
          details={(s.deliveryFees > 0 || s.cancelled > 0) ? [
            { label: 'Opłaty za dowóz doliczone do obrotu', value: formatMoney(s.deliveryFees) },
            ...(s.cancelled > 0 ? [{ label: `Anulowane zamówienia (${formatCount(s.cancelled)} szt. - poza obrotem)`, value: formatMoney(s.cancelledValue), muted: true }] : []),
          ] : undefined}
        />

        <LedgerRow
          sign="="
          label="Obrót brutto"
          sublabel={`${formatCount(s.orders)} zam. · śr. ${formatMoney(avgTurnoverBasket)}`}
          value={formatMoney(grossTotal)}
          highlight={showGross ? 'neutral' : 'subtotal'}
          trend={<Trend current={grossTotal} previous={prevGrossTotal} />}
          expanded={openRow === 'turnover'}
          onToggle={() => toggle('turnover')}
          details={[
            { label: 'Wartość netto (bez VAT)', value: formatMoney(netTotal) },
            { label: 'Podatek VAT razem', value: formatMoney(vatTax) },
            ...(s.vat ?? []).map((v) => ({
              label: `- VAT ${v.vat} (${v.rate}%) z ${formatMoney(v.gross)}`,
              value: formatMoney(v.tax),
              muted: true,
            })),
            { label: 'Obrót brutto (po zwrotach, z dostawą)', value: formatMoney(grossTotal), sign: '=', bold: true },
          ]}
        />

        {!showGross && (
          <>
            <LedgerRow
              sign="-"
              label="Podatek VAT"
              sublabel="wg stawek z paragonów"
              value={`- ${formatMoney(vatTax)}`}
              expanded={openRow === 'vat'}
              onToggle={() => toggle('vat')}
              details={vatDetails}
            />
            <LedgerRow
              sign="="
              label="Obrót netto (bez VAT)"
              sublabel="kwota po odliczeniu VAT"
              value={formatMoney(netTotal)}
              highlight="neutral"
              trend={<Trend current={netTotal} previous={prevNetTotal} />}
            />
          </>
        )}
      </div>

      <p className="text-xs text-zinc-500">
        Dotknij dowolny wiersz, żeby rozwinąć skład (opakowania, promocje, dostawy, stawki VAT).
      </p>
    </div>
  )
}

function Bone({ className }: { className: string }): ReactNode {
  return <div className={cn('animate-pulse rounded-md', className)} />
}

/** Light financial card skeleton - matches the ProfitPanel footprint while the report loads. */
export function ProfitTileSkeleton() {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-zinc-200/90 bg-white p-4 sm:p-6" aria-hidden="true">
      <div className="flex flex-wrap justify-between gap-2">
        <Bone className="h-10 w-36 rounded-xl bg-zinc-100" />
        <Bone className="h-10 w-64 rounded-xl bg-zinc-100" />
      </div>
      <div className="flex flex-col gap-2 pt-1">
        <Bone className="h-3 w-44 bg-zinc-100" />
        <Bone className="h-12 w-56 bg-zinc-100" />
        <Bone className="h-4 w-72 bg-zinc-100" />
      </div>
      <Bone className="h-2.5 w-full rounded-full bg-zinc-100" />
      <div className="overflow-hidden rounded-xl border border-zinc-100 divide-y divide-zinc-100">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex items-center justify-between px-4 py-3">
            <Bone className="h-4 w-44 bg-zinc-100" />
            <Bone className="h-4 w-24 bg-zinc-100" />
          </div>
        ))}
      </div>
    </div>
  )
}

/** Same footprint as the loaded panel, so nothing jumps when the numbers arrive. */
export function ProfitPanelSkeleton() {
  return <ProfitTileSkeleton />
}
