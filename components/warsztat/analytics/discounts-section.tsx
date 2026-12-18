'use client'

import { ChevronDown } from 'lucide-react'
import { DISCOUNT_KIND_LABEL, ratio, type AnalyticsReport, type FullPeriodReport } from '@/lib/analytics'
import { Bar, Section, formatCount, formatMoney, formatPercent } from './analytics-parts'
import { PeriodBody, SectionPeriodPicker, SectionTotal, useSectionPeriod, type BaseRange } from './section-period'

type DiscountRow = AnalyticsReport['discountKinds'][number]
type Group = { kind: string; label: string; uses: number; amount: number; rows: DiscountRow[] }

const starsOf = (label: string) => Number(label.match(/(\d+)\s*Stars/i)?.[1] ?? 0)

/** One row per kind of discount (promocje, kody, Stars…); the names are folded inside. */
export function DiscountsSection({ kinds: base, range }: { kinds: DiscountRow[]; range: BaseRange }) {
  const period = useSectionPeriod<FullPeriodReport>(range, true)
  const kinds = (period.own ? period.data?.discountKinds : base) ?? []
  const total = kinds.reduce((sum, d) => sum + d.amount, 0)
  const groups = Object.values(
    kinds.reduce<Record<string, Group>>((acc, d) => {
      const g = (acc[d.kind] ??= { kind: d.kind, label: DISCOUNT_KIND_LABEL[d.kind] ?? d.kind, uses: 0, amount: 0, rows: [] })
      g.uses += d.uses
      g.amount += d.amount
      g.rows.push(d)
      return acc
    }, {}),
  ).sort((a, b) => b.amount - a.amount)
  const max = Math.max(...groups.map((g) => g.amount), 0)

  return (
    <Section title="Na co poszły rabaty" description="Ile oddałeś przez każdy rodzaj rabatu, od wszystkich klientów razem. Pasek porównuje rodzaj z największym. Dotknij wiersza, żeby zobaczyć konkretne promocje i kody."
      aside={!period.loading && !period.error ? <SectionTotal label="Rabaty razem" value={formatMoney(total)} /> : null}>
      <div className="flex flex-col gap-3">
      <SectionPeriodPicker period={period} label="Okres rabatów" />
      <PeriodBody period={period}>
      {groups.length === 0 ? <p className="text-sm text-zinc-500">{period.customError ?? 'Nie było rabatów.'}</p> : (
        <ul className="flex flex-col divide-y divide-zinc-100">
          {groups.map((g) => (
            <li key={g.kind} className="py-2.5 first:pt-0 last:pb-0">
              <details className="group">
                <summary className="flex cursor-pointer list-none flex-col gap-1.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden">
                  <span className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="flex min-w-0 items-center gap-1 font-bold text-zinc-900">
                      <ChevronDown className="size-4 shrink-0 text-zinc-400 transition-transform group-open:rotate-180" aria-hidden="true" />
                      <span className="truncate">{g.label}</span>
                    </span>
                    <span className="shrink-0 tabular-nums">
                      <span className="font-bold text-zinc-900">{formatMoney(g.amount)}</span>
                      <span className="ml-1.5 text-xs text-zinc-500">{formatPercent(ratio(g.amount * 100, total))}</span>
                    </span>
                  </span>
                  <Bar value={g.amount} max={max} className="bg-zinc-700" />
                  <span className="text-xs text-zinc-500">{summaryLine(g)}</span>
                </summary>
                <GroupDetails group={g} />
              </details>
            </li>
          ))}
        </ul>
      )}
      </PeriodBody>
      </div>
    </Section>
  )
}

function summaryLine(g: Group) {
  if (g.kind === 'points') {
    const stars = g.rows.reduce((sum, r) => sum + starsOf(r.label) * r.uses, 0)
    return `${formatCount(g.uses)} płatności punktami${stars ? ` · razem ${formatCount(stars)} Stars` : ''}`
  }
  if (g.kind === 'unknown') return `${formatCount(g.uses)} starszych zamówień bez opisu rabatu`
  return `${formatCount(g.uses)} razy · ${formatCount(g.rows.length)} ${g.rows.length === 1 ? 'pozycja' : 'pozycji'}`
}

function GroupDetails({ group }: { group: Group }) {
  if (group.kind === 'unknown') {
    return <p className="mt-2 rounded-lg bg-zinc-50 p-2.5 text-xs leading-relaxed text-zinc-600">Te zamówienia zapisano, zanim program zaczął zapamiętywać, za co był rabat. Znamy tylko kwotę.</p>
  }
  if (group.kind === 'points') {
    const sizes = [...group.rows].sort((a, b) => starsOf(b.label) - starsOf(a.label))
    const biggest = sizes[0]
    return (
      <p className="mt-2 rounded-lg bg-zinc-50 p-2.5 text-xs leading-relaxed text-zinc-600">
        {`Klubowicze płacili zebranymi Stars. Średnio ${formatMoney(group.amount / Math.max(1, group.uses))} za płatność`}
        {biggest && starsOf(biggest.label) > 0 ? `, największa: ${biggest.label} (${formatMoney(biggest.amount / Math.max(1, biggest.uses))}).` : '.'}
      </p>
    )
  }
  return (
    <ul className="mt-2 flex flex-col gap-1 rounded-lg bg-zinc-50 p-2.5 text-xs">
      {[...group.rows].sort((a, b) => b.amount - a.amount).map((r) => (
        <li key={r.label} className="flex items-baseline justify-between gap-2">
          <span className="min-w-0 truncate text-zinc-700">{r.label}</span>
          <span className="shrink-0 tabular-nums text-zinc-500">{`${formatCount(r.uses)}× · `}<span className="font-semibold text-zinc-900">{formatMoney(r.amount)}</span></span>
        </li>
      ))}
    </ul>
  )
}
