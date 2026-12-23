'use client'

import type { ReactNode } from 'react'
import useSWR from 'swr'
import { Info, Loader2, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatMoney } from '@/lib/marketing'
import { ANALYTICS_KEY, PERIODS, jsonFetcher, type AnalyticsReport } from '@/lib/analytics'

export { formatMoney }

const percent = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 })
const count = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 })
export const formatPercent = (value: number | null) => (value === null ? '–' : `${percent.format(value)}%`)
export const formatCount = (value: number | null) => (value === null ? '–' : count.format(value))
export const formatRatio = (value: number | null) => (value === null ? '–' : `${count.format(value)}×`)

export function useAnalytics(days: number) {
  return useSWR<AnalyticsReport>(`${ANALYTICS_KEY}?days=${days}`, jsonFetcher, { keepPreviousData: true, revalidateOnFocus: false })
}

export function PeriodPicker({ value, onChange }: { value: number; onChange: (days: number) => void }) {
  return (
    <div role="radiogroup" aria-label="Okres raportu" className="inline-flex rounded-xl bg-zinc-100 p-1">
      {PERIODS.map((period) => (
        <button key={period.days} type="button" role="radio" aria-checked={value === period.days} onClick={() => onChange(period.days)}
          className={cn('rounded-lg px-3 py-1.5 text-xs font-bold transition-colors', value === period.days ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-800')}>
          {period.label}
        </button>
      ))}
    </div>
  )
}

export function ViewHeader({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        {/* The marketing panel header already shows this title, so it is kept for screen readers only. */}
        <h2 className="sr-only">{title}</h2>
        <p className="text-pretty text-sm font-medium text-zinc-600 sm:text-base">{description}</p>
      </div>
      {action}
    </div>
  )
}

const toneIcon = { good: 'bg-emerald-50 text-emerald-600', bad: 'bg-red-50 text-red-600', warn: 'bg-amber-50 text-amber-600' } as const

export function Stat({ label, value, hint, tone, icon: Icon }: { label: string; value: string; hint?: string; tone?: 'good' | 'bad' | 'warn'; icon?: LucideIcon }) {
  return (
    <div className="flex min-w-0 flex-col rounded-2xl border border-zinc-200/80 bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:p-4">
      <div className="flex items-center gap-2">
        {Icon && (
          <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', tone ? toneIcon[tone] : 'bg-zinc-100 text-zinc-600')}>
            <Icon className="size-4" aria-hidden="true" />
          </span>
        )}
        <p className="min-w-0 text-xs font-bold text-zinc-600">{label}</p>
      </div>
      <p className={cn('mt-2 break-words text-xl font-black leading-tight tabular-nums sm:text-2xl', tone === 'good' && 'text-emerald-600', tone === 'bad' && 'text-red-600', tone === 'warn' && 'text-amber-600', !tone && 'text-zinc-900')}>{value}</p>
      {hint && <p className="mt-1 text-pretty text-xs leading-snug text-zinc-500">{hint}</p>}
    </div>
  )
}

/** Plain-language "how to read this screen" box, closed by default so it does not get in the way. */
export function HowTo({ items }: { items: Array<[string, string]> }) {
  return (
    <details className="group rounded-2xl border border-sky-100 bg-sky-50/60 p-3 text-sm text-sky-900 sm:p-4">
      <summary className="flex cursor-pointer list-none items-center gap-2 font-bold">
        <Info className="size-4 shrink-0" aria-hidden="true" />
        Jak to czytać?
        <span className="ml-auto text-xs font-semibold text-sky-700 group-open:hidden">pokaż</span>
        <span className="ml-auto hidden text-xs font-semibold text-sky-700 group-open:inline">ukryj</span>
      </summary>
      <dl className="mt-3 flex flex-col gap-2">
        {items.map(([term, text]) => (
          <div key={term}>
            <dt className="font-bold">{term}</dt>
            <dd className="text-pretty text-sky-900/80">{text}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

export function Section({ title, description, children, className, aside }: { title: string; description?: string; children: ReactNode; className?: string; aside?: ReactNode }) {
  return (
    <section className={cn('min-w-0 rounded-2xl border border-zinc-200/80 bg-white p-4 sm:p-5', className)}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-sm font-extrabold text-zinc-900 sm:text-base">{title}</h3>
        {aside}
      </div>
      {description && <p className="mt-0.5 text-pretty text-xs text-zinc-500">{description}</p>}
      <div className="mt-3">{children}</div>
    </section>
  )
}

export function DataTable({ head, rows, empty }: { head: Array<{ label: string; align?: 'right' }>; rows: ReactNode[][]; empty: string }) {
  if (!rows.length) return <p className="rounded-xl bg-zinc-50 px-3 py-4 text-center text-sm text-zinc-500">{empty}</p>
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
      <table className="w-full min-w-[480px] text-sm sm:min-w-0">
        <thead>
          <tr className="border-b border-zinc-100 text-left text-[11px] uppercase tracking-wide text-zinc-400">
            {head.map((cell) => <th key={cell.label} scope="col" className={cn('px-2 py-2 font-bold first:pl-0 last:pr-0', cell.align === 'right' && 'text-right')}>{cell.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-b border-zinc-50 last:border-0">
              {row.map((cell, cellIndex) => <td key={cellIndex} className={cn('px-2 py-2 tabular-nums first:pl-0 last:pr-0', head[cellIndex]?.align === 'right' && 'text-right', cellIndex === 0 && 'font-semibold text-zinc-800')}>{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function LoadState({ error, loading }: { error?: Error; loading: boolean }) {
  if (error) return <p role="alert" className="rounded-2xl bg-red-50 p-4 text-sm text-red-700">{error.message}</p>
  if (loading) return <p className="flex items-center gap-2 p-6 text-sm text-zinc-500"><Loader2 className="size-4 animate-spin" aria-hidden="true" />Liczę dane…</p>
  return null
}

export function Bar({ value, max, className }: { value: number; max: number; className?: string }) {
  const width = max > 0 ? Math.max(2, Math.min(100, (value / max) * 100)) : 0
  return <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100" aria-hidden="true"><div className={cn('h-full rounded-full bg-primary', className)} style={{ width: `${width}%` }} /></div>
}

export const inputClass = 'h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20'
export const labelClass = 'flex min-w-0 flex-col gap-1 text-xs font-semibold text-zinc-600'
export const primaryButton = 'inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50'
export const ghostButton = 'inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-bold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50'
