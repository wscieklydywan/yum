'use client'

import { useMemo, useState } from 'react'
import useSWR from 'swr'
import { toast } from 'sonner'
import { ChevronDown, Eye, EyeOff } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  COSTS_KEY, LOW_MARGIN_PERCENT, MARGINS_KEY, isMenuPosition, jsonFetcher, marginPercent, rankingKey, sendJson,
  type CostsData, type PeriodReport,
} from '@/lib/analytics'
import { Section, formatCount, formatMoney, formatPercent } from './analytics-parts'
import { PeriodBody, SectionPeriodPicker, useSectionPeriod, type BaseRange } from './section-period'

type Product = PeriodReport['products'][number]
type Tab = 'profit' | 'popular' | 'slow'
type Row = { key: string; name: string; qty: number; revenue: number; cogs: number; hasRecipe: boolean; unsold: boolean }

const TABS: Array<{ id: Tab; label: string; description: string }> = [
  { id: 'profit', label: 'Najwięcej zarabiasz', description: 'Ile zostaje po surowcach, od największej kwoty. Sprzedaż już po rabatach.' },
  { id: 'popular', label: 'Najpopularniejsze', description: 'Najwięcej sprzedanych sztuk w wybranym okresie.' },
  { id: 'slow', label: 'Słabo schodzą', description: 'Najmniej sprzedanych sztuk. Na górze pozycje z menu, które nie sprzedały się ani razu.' },
]
const PAGE = 10

/** Product ranking with three views, its own period and a list of positions hidden from it (packaging, sauces…). */
export function ProductRanking({ products, range }: { products: Product[]; range: BaseRange }) {
  const [tab, setTab] = useState<Tab>('profit')
  const [showHidden, setShowHidden] = useState(false)
  const period = useSectionPeriod(range)
  const source = period.own ? period.data?.products : products

  const costs = useSWR<CostsData>(COSTS_KEY, jsonFetcher, { revalidateOnFocus: false })
  const hidden = useMemo(() => new Set(costs.data?.hiddenProducts ?? []), [costs.data?.hiddenProducts])

  const rows = useMemo<Row[]>(() => {
    const sold = (source ?? []).filter((p) => p.qty > 0 && isMenuPosition(p)).map((p): Row => ({
      key: rankingKey(p), name: p.name, qty: p.qty, revenue: p.revenue, cogs: p.cogs, hasRecipe: p.has_recipe, unsold: false,
    }))
    if (tab === 'profit') return sold.sort((a, b) => b.revenue - b.cogs - (a.revenue - a.cogs))
    if (tab === 'popular') return sold.sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
    const soldKeys = new Set(sold.map((r) => r.key))
    const unsold = (costs.data?.products ?? [])
      .filter((p) => p.active && !soldKeys.has(p.id))
      .map((p): Row => ({ key: p.id, name: p.name, qty: 0, revenue: 0, cogs: 0, hasRecipe: true, unsold: true }))
    return [...unsold, ...sold.sort((a, b) => a.qty - b.qty || a.revenue - b.revenue)]
  }, [source, tab, costs.data?.products])

  // The whole list is already in memory, so "show more" only reveals rows; it resets when the tab or period changes.
  const listKey = `${tab}|${period.key}`
  const [page, setPage] = useState({ key: listKey, limit: PAGE })
  const limit = page.key === listKey ? page.limit : PAGE
  const ranked = rows.filter((r) => !hidden.has(r.key))
  const visible = ranked.slice(0, limit)
  const remaining = ranked.length - visible.length

  const hiddenRows = useMemo(() => {
    const names = new Map<string, string>()
    for (const p of costs.data?.products ?? []) names.set(p.id, p.name)
    for (const p of source ?? []) names.set(rankingKey(p), p.name)
    return [...hidden].map((key) => ({ key, name: names.get(key) ?? key.replace(/^name:/, '') })).sort((a, b) => a.name.localeCompare(b.name, 'pl'))
  }, [hidden, costs.data?.products, source])

  const saveHidden = async (next: string[]) => {
    if (!costs.data) return
    const previous = costs.data
    await costs.mutate({ ...previous, hiddenProducts: next }, { revalidate: false })
    try {
      await sendJson(MARGINS_KEY, 'PUT', { hiddenProducts: next })
    } catch (error) {
      await costs.mutate(previous, { revalidate: false })
      toast.error(error instanceof Error ? error.message : 'Nie udało się zapisać.')
    }
  }
  const hide = (row: { key: string; name: string }) => {
    saveHidden([...hidden, row.key])
    toast.success(`Ukryto „${row.name}”`, { action: { label: 'Cofnij', onClick: () => saveHidden([...hidden].filter((k) => k !== row.key)) } })
  }
  const unhide = (key: string) => saveHidden([...hidden].filter((k) => k !== key))

  const active = TABS.find((t) => t.id === tab)!

  return (
    <Section title="Pozycje z menu" description={active.description}>
      <div className="flex flex-col gap-3">
        <div role="tablist" aria-label="Ranking" className="flex gap-1 overflow-x-auto rounded-xl bg-zinc-100 p-1">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
              className={cn('h-8 shrink-0 flex-1 rounded-lg px-2.5 text-xs font-bold whitespace-nowrap transition-colors',
                tab === t.id ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-800')}>
              {t.label}
            </button>
          ))}
        </div>

        <SectionPeriodPicker period={period} label="Okres rankingu" />
        <p className="-mt-1 text-[11px] text-zinc-500">Dotknij oka, żeby ukryć pozycję z rankingu (np. opakowania, sosy).</p>

        <PeriodBody period={period} rows={5}>
          {visible.length === 0 ? (
            <p className="text-sm text-zinc-500">{period.customError ?? 'Brak pozycji do pokazania.'}</p>
          ) : (
            <div className="flex flex-col gap-2">
              <ol className="flex flex-col divide-y divide-zinc-100">
                {visible.map((r, i) => <RankRow key={r.key} row={r} rank={i + 1} tab={tab} days={period.range.days} onHide={() => hide(r)} />)}
              </ol>
              {(remaining > 0 || limit > PAGE) && (
                <div className="flex items-center justify-between gap-2 border-t border-zinc-100 pt-2">
                  <span className="text-[11px] text-zinc-500">{`${formatCount(visible.length)} z ${formatCount(ranked.length)}`}</span>
                  <div className="flex gap-1.5">
                    {limit > PAGE && (
                      <button type="button" onClick={() => setPage({ key: listKey, limit: PAGE })}
                        className="h-8 rounded-lg px-2.5 text-xs font-semibold text-zinc-500 hover:bg-zinc-100">
                        Zwiń
                      </button>
                    )}
                    {remaining > 0 && (
                      <button type="button" onClick={() => setPage({ key: listKey, limit: limit + PAGE })}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-50">
                        {`Pokaż kolejne ${formatCount(Math.min(PAGE, remaining))}`}
                        <ChevronDown className="size-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </PeriodBody>

        {hiddenRows.length > 0 && (
          <div className="rounded-xl bg-zinc-50 p-2.5">
            <button type="button" onClick={() => setShowHidden((v) => !v)} aria-expanded={showHidden}
              className="flex w-full items-center justify-between gap-2 text-xs font-bold text-zinc-600">
              <span>{`Ukryte w rankingu: ${formatCount(hiddenRows.length)}`}</span>
              <span className="text-zinc-400">{showHidden ? 'Zwiń' : 'Pokaż'}</span>
            </button>
            {showHidden && (
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {hiddenRows.map((h) => (
                  <li key={h.key}>
                    <button type="button" onClick={() => unhide(h.key)} aria-label={`Pokaż ponownie: ${h.name}`}
                      className="inline-flex h-7 items-center gap-1 rounded-full border border-zinc-200 bg-white px-2.5 text-xs text-zinc-700 hover:bg-zinc-100">
                      <Eye className="size-3.5 text-zinc-400" aria-hidden="true" />
                      {h.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Section>
  )
}

function RankRow({ row, rank, tab, days, onHide }: { row: Row; rank: number; tab: Tab; days: number; onHide: () => void }) {
  const profit = row.revenue - row.cogs
  const margin = row.revenue > 0 ? marginPercent(row.revenue, row.cogs) : null
  const low = margin !== null && margin < LOW_MARGIN_PERCENT

  const main = tab === 'profit' ? formatMoney(profit) : `${formatCount(row.qty)} szt.`
  const detail = row.unsold
    ? `Ani jednej sztuki w ${formatCount(days)} dni`
    : tab === 'profit'
      ? `${formatCount(row.qty)} szt. · sprzedaż ${formatMoney(row.revenue)}`
      : `sprzedaż ${formatMoney(row.revenue)} · zostaje ${formatMoney(profit)}`

  return (
    <li className="flex items-center gap-2.5 py-2">
      <span className="w-5 shrink-0 text-right text-xs font-bold tabular-nums text-zinc-400">{rank}</span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-zinc-900">
          <span className="truncate">{row.name}</span>
          {!row.hasRecipe && <span className="shrink-0 rounded bg-zinc-100 px-1 py-0.5 text-[10px] font-bold text-zinc-500">szac.</span>}
        </p>
        <p className={cn('truncate text-[11px]', row.unsold ? 'font-semibold text-red-600' : 'text-zinc-500')}>{detail}</p>
      </div>
      <div className="flex shrink-0 flex-col items-end">
        <span className={cn('text-sm font-bold tabular-nums', row.unsold ? 'text-red-600' : 'text-zinc-900')}>{main}</span>
        {!row.unsold && <span className={cn('text-[11px] tabular-nums', low ? 'font-bold text-amber-600' : 'text-emerald-700')}>{`marża ${formatPercent(margin)}`}</span>}
      </div>
      <button type="button" onClick={onHide} aria-label={`Ukryj „${row.name}” w rankingu`} title="Ukryj w rankingu"
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700">
        <EyeOff className="size-4" aria-hidden="true" />
      </button>
    </li>
  )
}
