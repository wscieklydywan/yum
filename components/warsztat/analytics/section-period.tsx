'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { rangeDays, type AnalyticsReport, type PeriodReport } from '@/lib/analytics'
import { formatCount, inputClass } from './analytics-parts'
import { lastDays, periodKey, usePeriodReport } from './profit-snapshot'

export type BaseRange = AnalyticsReport['range']
type Choice = 'same' | '7' | '30' | '90' | 'custom'
type Range = { from: string; to: string }

const CHOICES: Array<{ id: Choice; label: string }> = [
  { id: 'same', label: 'Jak w kaflu' },
  { id: '7', label: '7 dni' },
  { id: '30', label: '30 dni' },
  { id: '90', label: '90 dni' },
  { id: 'custom', label: 'Własny' },
]
const MAX_DAYS = 365

const dayLabel = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', timeZone: 'UTC' })

/**
 * Lets one section look at a different period than the tile on top.
 * "Jak w kaflu" reuses the already loaded report, so nothing extra is fetched until another period is picked;
 * sections asking for the same non-full range share one cached request.
 */
export function useSectionPeriod<T = PeriodReport>(base: BaseRange, full = false) {
  const [choice, setChoice] = useState<Choice>('same')
  const [custom, setCustom] = useState<Range>(() => lastDays(30))
  const own = choice !== 'same'

  const customError = choice === 'custom'
    ? custom.from > custom.to ? 'Początek musi być przed końcem.' : rangeDays(custom.from, custom.to) > MAX_DAYS ? 'Maksymalnie 365 dni.' : null
    : null
  const range = !own ? null : choice === 'custom' ? (customError ? null : custom) : lastDays(Number(choice))
  const report = usePeriodReport<T>(range ? periodKey(range, full) : null)

  const shown = range ?? (own ? custom : { from: base.fromDay, to: base.toDay })
  const loading = own && !!range && !report.data && !report.error

  return {
    choice, setChoice, custom, setCustom, customError, own,
    data: own ? report.data : undefined,
    error: own ? report.error : undefined,
    loading,
    busy: loading || (own && report.isValidating),
    range: { ...shown, days: own ? rangeDays(shown.from, shown.to) : base.days },
    /** Changes whenever the shown period changes, so lists can reset their own state. */
    key: own ? `${shown.from}|${shown.to}` : 'same',
  }
}

export type SectionPeriod = ReturnType<typeof useSectionPeriod>

export function SectionPeriodPicker({ period, label }: { period: Pick<SectionPeriod, 'choice' | 'setChoice' | 'custom' | 'setCustom' | 'customError' | 'busy' | 'range' | 'own'>; label: string }) {
  const { choice, setChoice, custom, setCustom, customError, busy, range, own } = period
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1.5 overflow-x-auto" role="group" aria-label={label}>
        {CHOICES.map((c) => (
          <button key={c.id} type="button" aria-pressed={choice === c.id} onClick={() => setChoice(c.id)}
            className={cn('h-7 shrink-0 rounded-full border px-2.5 text-xs font-semibold transition-colors',
              choice === c.id ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50')}>
            {c.label}
          </button>
        ))}
        {busy && <Loader2 className="size-4 shrink-0 animate-spin text-zinc-400" aria-label="Wczytywanie" />}
      </div>
      {choice === 'custom' && (
        <div className="flex flex-col gap-1">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-xs font-semibold text-zinc-600">
              Od
              <input type="date" className={inputClass} value={custom.from} max={custom.to} onChange={(e) => e.target.value && setCustom((c) => ({ ...c, from: e.target.value }))} />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-zinc-600">
              Do
              <input type="date" className={inputClass} value={custom.to} min={custom.from} onChange={(e) => e.target.value && setCustom((c) => ({ ...c, to: e.target.value }))} />
            </label>
          </div>
          {customError && <p className="text-xs font-semibold text-red-600">{customError}</p>}
        </div>
      )}
      <p className="text-[11px] text-zinc-500">
        <span className="font-semibold text-zinc-700">{`${dayLabel(range.from)} – ${dayLabel(range.to)}`}</span>
        {` · ${formatCount(range.days)} dni${own ? '' : ' (jak w kaflu na górze)'}`}
      </p>
    </div>
  )
}

/** Body states shared by the sections: error, skeleton, or the content. */
export function PeriodBody({ period, rows = 4, children }: { period: Pick<SectionPeriod, 'error' | 'loading'>; rows?: number; children: React.ReactNode }) {
  if (period.error) return <p className="text-sm text-red-600">{period.error.message}</p>
  if (period.loading) {
    return (
      <ul className="flex flex-col gap-2" aria-hidden="true">
        {Array.from({ length: rows }, (_, i) => <li key={i} className="h-11 animate-pulse rounded-lg bg-zinc-100" />)}
      </ul>
    )
  }
  return <>{children}</>
}

/** Small total shown in a section's top-right corner. */
export function SectionTotal({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex shrink-0 flex-col items-end text-right">
      <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">{label}</span>
      <span className="text-sm font-extrabold tabular-nums text-zinc-900 sm:text-base">{value}</span>
    </div>
  )
}
