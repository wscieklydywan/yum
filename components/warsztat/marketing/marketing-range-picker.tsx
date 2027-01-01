'use client'

import { useState } from 'react'
import { ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  daysBetween, isFullMonth, matchPreset, MAX_RANGE_DAYS, monthEnd, monthLabel, monthStart, presetRange,
  shiftMonth, warsawToday, type DateRange, type RangePresetId,
} from '@/lib/marketing-range'

const QUICK_PRESETS: Array<{ id: RangePresetId; label: string }> = [
  { id: 'last7', label: '7 dni' },
  { id: 'last30', label: '30 dni' },
  { id: 'month', label: 'Ten mies.' },
  { id: 'year', label: 'Rok' },
]

type Props = { value: DateRange; onChange: (range: DateRange) => void }

export function MarketingRangePicker({ value, onChange }: Props) {
  const today = warsawToday()
  const active = matchPreset(value, today)
  const [custom, setCustom] = useState(active === null)
  const [draft, setDraft] = useState(value)

  const monthAnchor = monthStart(value.from)
  const nextMonth = shiftMonth(monthAnchor, 1)
  const canGoNext = nextMonth <= today
  const stepMonth = (delta: number) => {
    const start = isFullMonth(value) || value.from === monthAnchor ? shiftMonth(monthAnchor, delta) : monthAnchor
    onChange({ from: start, to: monthEnd(start) })
    setCustom(false)
  }

  const draftDays = draft.from && draft.to ? daysBetween(draft.from, draft.to) : 0
  const draftError = !draft.from || !draft.to ? 'Wybierz obie daty' : draft.from > draft.to ? 'Data „od” jest po dacie „do”' : draftDays > MAX_RANGE_DAYS ? `Maksymalnie ${MAX_RANGE_DAYS} dni` : null
  const applyDraft = () => { if (!draftError) onChange(draft) }

  return (
    <div className="flex flex-col gap-2.5 rounded-2xl border border-zinc-200 bg-white p-2.5 sm:p-3">
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => stepMonth(-1)} aria-label="Poprzedni miesiąc"
          className="grid size-9 shrink-0 place-items-center rounded-xl bg-zinc-100 text-zinc-700 hover:bg-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <ChevronLeft className="size-4" aria-hidden="true" />
        </button>
        <p className="min-w-0 flex-1 truncate text-center text-sm font-extrabold capitalize text-zinc-900" aria-live="polite">
          {isFullMonth(value) ? monthLabel(value.from) : <span className="normal-case">{formatSpan(value)}</span>}
        </p>
        <button type="button" onClick={() => stepMonth(1)} disabled={!canGoNext} aria-label="Następny miesiąc"
          className="grid size-9 shrink-0 place-items-center rounded-xl bg-zinc-100 text-zinc-700 hover:bg-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40">
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]" role="group" aria-label="Szybki wybór okresu">
        {QUICK_PRESETS.map((preset) => (
          <button key={preset.id} type="button" aria-pressed={active === preset.id && !custom}
            onClick={() => { setCustom(false); onChange(presetRange(preset.id, today)) }}
            className={cn('shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              active === preset.id && !custom ? 'bg-primary text-primary-foreground' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200')}>
            {preset.label}
          </button>
        ))}
        <button type="button" aria-pressed={custom} aria-expanded={custom}
          onClick={() => { setDraft(value); setCustom((c) => !c) }}
          className={cn('flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
            custom ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200')}>
          <SlidersHorizontal className="size-3.5" aria-hidden="true" /> Własny
        </button>
      </div>

      {custom && (
        <form className="flex flex-wrap items-end gap-2 border-t border-zinc-100 pt-2.5" onSubmit={(e) => { e.preventDefault(); applyDraft() }}>
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-[11px] font-bold text-zinc-600">
            Od
            <input type="date" value={draft.from} max={today} onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))}
              className="h-9 min-w-0 rounded-xl border border-zinc-200 px-2 text-sm font-semibold text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" />
          </label>
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-[11px] font-bold text-zinc-600">
            Do
            <input type="date" value={draft.to} min={draft.from || undefined} onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
              className="h-9 min-w-0 rounded-xl border border-zinc-200 px-2 text-sm font-semibold text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" />
          </label>
          <button type="submit" disabled={Boolean(draftError)}
            className="h-9 shrink-0 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40">
            Pokaż
          </button>
          <p className={cn('w-full text-[11px]', draftError ? 'text-amber-700' : 'text-zinc-500')}>
            {draftError ?? `${draftDays} ${draftDays === 1 ? 'dzień' : 'dni'}`}
          </p>
        </form>
      )}
    </div>
  )
}

function formatSpan({ from, to }: DateRange) {
  const f = (date: string, year: boolean) => new Date(`${date}T12:00:00Z`).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' })
  if (from === to) return f(from, true)
  return `${f(from, from.slice(0, 4) !== to.slice(0, 4))} – ${f(to, true)}`
}
