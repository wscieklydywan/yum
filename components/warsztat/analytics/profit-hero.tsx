'use client'

import type { ReactNode } from 'react'
import { ChevronDown, TrendingDown, TrendingUp } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { AnalyticsSummary } from '@/lib/analytics'
import { formatMoney, formatPercent } from './analytics-parts'

const whole = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 0 })

export function profitNumbers(s: AnalyticsSummary) {
  const afterFood = s.net - s.cogs
  const profit = afterFood - s.adSpend
  const share = (value: number) => (s.net > 0 ? (value / s.net) * 100 : 0)
  return { afterFood, profit, cogsShare: share(s.cogs), adShare: share(s.adSpend), profitShare: share(profit), per100: s.net > 0 ? (profit / s.net) * 100 : null }
}

/** Dark headline card: the one number that matters (profit) plus the simple equation that produces it. */
export function ProfitHero({ summary, periodLabel, action, fixedCosts, onAddFixedCosts }: { summary: AnalyticsSummary; periodLabel: string; action?: ReactNode; fixedCosts?: number; onAddFixedCosts?: () => void }) {
  const n = profitNumbers(summary)
  const positive = n.profit >= 0
  const bar = [
    { key: 'cogs', label: 'Surowce i opakowania', value: summary.cogs, share: n.cogsShare, color: 'bg-zinc-500', dot: 'bg-zinc-400' },
    { key: 'ads', label: 'Reklamy', value: summary.adSpend, share: n.adShare, color: 'bg-amber-400', dot: 'bg-amber-400' },
    { key: 'profit', label: 'Zysk', value: Math.max(0, n.profit), share: Math.max(0, n.profitShare), color: 'bg-emerald-400', dot: 'bg-emerald-400' },
  ]

  return (
    <section aria-labelledby="profit-hero-title" className="overflow-hidden rounded-2xl bg-zinc-900 p-4 text-white sm:p-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <p id="profit-hero-title" className="text-xs font-bold uppercase tracking-[0.16em] text-white/55">{`Zysk · ${periodLabel}`}</p>
          <p className={cn('mt-1.5 flex flex-wrap items-center gap-2 text-4xl font-black tabular-nums tracking-tight sm:text-5xl', positive ? 'text-emerald-400' : 'text-red-400')}>
            {positive ? <TrendingUp className="size-8 shrink-0 sm:size-9" aria-hidden="true" /> : <TrendingDown className="size-8 shrink-0 sm:size-9" aria-hidden="true" />}
            {formatMoney(n.profit)}
          </p>
          <p className="mt-2 text-pretty text-sm text-white/75 sm:text-base">
            {n.per100 === null
              ? 'Brak sprzedaży w tym okresie.'
              : positive
                ? <>Z każdych <strong className="text-white">100 zł</strong> sprzedaży zostaje Ci <strong className="text-emerald-300">{`${whole.format(n.per100)} zł`}</strong>.</>
                : <>Na każdych <strong className="text-white">100 zł</strong> sprzedaży tracisz <strong className="text-red-300">{`${whole.format(Math.abs(n.per100))} zł`}</strong>.</>}
          </p>
        </div>
        {action}
      </div>

      <div className="mt-5">
        <div className="flex h-4 w-full overflow-hidden rounded-full bg-white/10" role="img" aria-label={`Ze sprzedaży ${formatMoney(summary.net)}: ${bar.map((b) => `${b.label} ${formatMoney(b.value)}`).join(', ')}`}>
          {summary.net > 0 && bar.map((part) => part.share > 0 && <div key={part.key} className={part.color} style={{ width: `${Math.min(100, part.share)}%` }} />)}
        </div>
        <p className="mt-1.5 text-[11px] text-white/50">Cały pasek = sprzedaż. Widać, na co poszła i ile z niej zostało.</p>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <HeroCell label="Sprzedaż" value={formatMoney(summary.net)} hint="po rabatach i zwrotach" />
        <HeroCell sign="-" dot="bg-zinc-400" label="Surowce" value={formatMoney(summary.cogs)} hint={`jedzenie i opakowania · ${formatPercent(n.cogsShare)}`} />
        <HeroCell sign="-" dot="bg-amber-400" label="Reklamy" value={formatMoney(summary.adSpend)} hint={summary.adSpend > 0 ? `${formatPercent(n.adShare)} sprzedaży` : 'nic nie wpisano'} />
        <HeroCell sign="=" dot="bg-emerald-400" label="Zysk" value={formatMoney(n.profit)} hint={`${formatPercent(n.profitShare)} sprzedaży`} strong />
      </dl>
      {fixedCosts && fixedCosts > 0 ? (
        <div className="mt-3 border-t border-white/10 pt-3">
          <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <HeroCell sign="-" dot="bg-sky-400" label="Koszty stałe" value={formatMoney(fixedCosts)} hint="pensje, czynsz, prąd · w tym okresie" />
            <HeroCell sign="=" label="Na czysto" value={formatMoney(n.profit - fixedCosts)} hint={n.profit - fixedCosts >= 0 ? 'zostaje dla Ciebie' : 'koszty stałe przewyższają zysk'} strong tone={n.profit - fixedCosts >= 0 ? 'good' : 'bad'} />
          </dl>
          <p className="mt-2 text-xs leading-relaxed text-white/50">Koszty stałe to kwoty miesięczne z zakładki „Koszty stałe”, rozłożone na dni tego okresu.</p>
        </div>
      ) : (
        <p className="mt-3 border-t border-white/10 pt-3 text-xs leading-relaxed text-white/50">
          Zysk nie uwzględnia pensji, czynszu ani prądu. To kwota, która zostaje na te opłaty i dla Ciebie.
          {onAddFixedCosts && <> <button type="button" onClick={onAddFixedCosts} className="font-semibold text-white/80 underline underline-offset-2 hover:text-white">Dodaj koszty stałe</button>, żeby zobaczyć zysk na czysto.</>}
        </p>
      )}
    </section>
  )
}

export function HeroCell({
  label,
  value,
  hint,
  sign,
  dot,
  strong,
  tone = 'good',
  trend,
  expanded,
  onToggle,
}: {
  label: string
  value: string
  hint: string
  sign?: string
  dot?: string
  strong?: boolean
  tone?: 'good' | 'bad' | 'neutral'
  trend?: ReactNode
  expanded?: boolean
  onToggle?: () => void
}) {
  const isMinus = sign === '-' || sign === '−'
  const isPlus = sign === '+'
  const isResult = Boolean(strong || sign === '=')
  const bad = isResult && tone === 'bad'
  const neutral = isResult && tone === 'neutral'
  const shownSign = isMinus ? '-' : sign
  const formattedValue = isMinus ? `- ${value}` : isPlus ? `+ ${value}` : sign === '=' ? `= ${value}` : value

  const body = (
    <>
      <dt className="flex items-center gap-1.5 text-[11px] font-semibold text-white/65">
        {shownSign && (
          <span
            className={cn(
              'grid size-4 shrink-0 place-items-center rounded text-[11px] font-black leading-none',
              isMinus
                ? 'bg-rose-400/15 text-rose-300'
                : isPlus
                  ? 'bg-sky-400/15 text-sky-300'
                  : bad
                    ? 'bg-red-400/20 text-red-200'
                    : neutral
                      ? 'bg-white/15 text-white'
                      : 'bg-emerald-400/20 text-emerald-200',
            )}
            aria-hidden="true"
          >
            {shownSign}
          </span>
        )}
        {dot && <span className={cn('size-2 shrink-0 rounded-full', dot)} aria-hidden="true" />}
        <span className="truncate">{label}</span>
        {onToggle && (
          <ChevronDown
            className={cn('ml-auto size-3.5 shrink-0 text-white/50 transition-transform duration-200', expanded && 'rotate-180 text-white')}
            aria-hidden="true"
          />
        )}
      </dt>
      <dd
        className={cn(
          'mt-1.5 flex flex-wrap items-baseline gap-x-2 text-lg font-black tabular-nums sm:text-xl',
          isResult && (bad ? 'text-red-300' : neutral ? 'text-white' : 'text-emerald-300'),
          isMinus && 'text-white/90',
        )}
      >
        {formattedValue}
        {trend}
      </dd>
      <dd className="mt-0.5 text-[11px] text-white/45">{hint}</dd>
    </>
  )

  const boxClass = cn(
    'min-w-0 rounded-xl transition-colors',
    bad
      ? 'bg-red-400/12 ring-1 ring-red-400/35'
      : neutral
        ? 'bg-white/12 ring-1 ring-white/25'
        : isResult
          ? 'bg-emerald-400/12 ring-1 ring-emerald-400/35'
          : 'bg-white/5',
    expanded && 'ring-1 ring-white/40 bg-white/[0.11]',
  )

  if (onToggle) {
    return (
      <div className={boxClass}>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="flex size-full flex-col rounded-xl p-3 text-left transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          {body}
        </button>
      </div>
    )
  }

  return <div className={cn(boxClass, 'p-3')}>{body}</div>
}
