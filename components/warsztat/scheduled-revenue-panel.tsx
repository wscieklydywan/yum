'use client'

import useSWR from 'swr'
import { CalendarClock, PackageCheck, ShoppingBag } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ScheduledRevenueSummary } from '@/lib/day-report-types'

export const SCHEDULED_REVENUE_KEY = '/api/workshop/reports?summary=scheduled'

const money = (value: number) => value.toLocaleString('pl-PL', { style: 'currency', currency: 'PLN' })

const scheduledDayHeading = (day: string, tomorrowKey: string) => {
  const date = new Date(`${day}T12:00:00Z`)
  const short = date.toLocaleDateString('pl-PL', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Europe/Warsaw',
  })
  return day === tomorrowKey ? `Jutro · ${short}` : short
}

const fetcher = async (url: string): Promise<ScheduledRevenueSummary | null> => {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
  if (!response.ok) return null
  const data = (await response.json().catch(() => null)) as { scheduled?: ScheduledRevenueSummary | null } | null
  return data?.scheduled ?? null
}

/** Loads future unpaid orders and unlinked catering reservations once on mount (no polling, no focus refetch). */
export function useScheduledRevenue(enabled = true) {
  return useSWR(enabled ? SCHEDULED_REVENUE_KEY : null, fetcher, {
    refreshInterval: 0,
    revalidateOnFocus: false,
    revalidateIfStale: false,
    dedupingInterval: 60_000,
  })
}

export function ScheduledRevenuePanel({
  scheduled,
  compact = false,
}: {
  scheduled: ScheduledRevenueSummary
  compact?: boolean
}) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {!compact && (
        <section
          aria-label="Zaplanowane obroty"
          className="relative overflow-hidden rounded-3xl border border-dashed border-[#cfc6bc] bg-[#f4f1ec] p-5 text-[#201d1a] sm:p-7"
        >
          <div className="flex flex-wrap items-center gap-2 text-[12px] font-semibold text-[#5b534c]">
            <CalendarClock className="size-4 text-sky-700" aria-hidden="true" />
            <span>Zaplanowane (nierozliczone)</span>
            <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold uppercase text-sky-800">
              {scheduled.byDay.length} {scheduled.byDay.length === 1 ? 'dzień' : 'dni'}
            </span>
          </div>
          <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.14em] text-[#756e67]">
            Łącznie do realizacji
          </p>
          <p className="mt-1 text-[34px] font-extrabold leading-none tracking-tight tabular-nums sm:text-[44px]">
            {money(scheduled.total)}
          </p>
          <p className="mt-2 text-[12px] text-[#756e67]">
            {scheduled.totalCount} poz. · wpadnie do obrotu w dniu rozliczenia (nie miesza się z bieżącymi dniami)
          </p>
        </section>
      )}

      <div className={cn('grid gap-3', compact ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2')}>
        {scheduled.byDay.map((bucket) => (
          <section
            key={bucket.day}
            className="flex min-w-0 flex-col rounded-2xl border border-[#e5ded6] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
          >
            <div className="flex items-baseline justify-between gap-2 border-b border-[#f1ece6] pb-2.5">
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold capitalize text-[#201d1a]">
                  {scheduledDayHeading(bucket.day, scheduled.tomorrowKey)}
                </h3>
                <p className="mt-0.5 text-[11px] text-[#8b827a]">
                  {[
                    bucket.ordersCount > 0 ? `${bucket.ordersCount} zam.` : null,
                    bucket.cateringCount > 0 ? `${bucket.cateringCount} kat.` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <p className="shrink-0 text-base font-black tabular-nums text-sky-800">
                {money(bucket.total)}
              </p>
            </div>
            <ul className="mt-1.5 divide-y divide-[#f5f1ec] text-xs">
              {bucket.items.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2.5 py-2">
                  <span className="flex min-w-0 items-center gap-2 text-[#3a3431]">
                    {item.kind === 'catering' ? (
                      <PackageCheck className="size-3.5 shrink-0 text-violet-600" aria-hidden="true" />
                    ) : (
                      <ShoppingBag className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                    )}
                    <span className="min-w-0 truncate">
                      {item.time && (
                        <span className="mr-1.5 font-mono text-[11px] text-[#8b827a]">{item.time}</span>
                      )}
                      {item.label}
                    </span>
                  </span>
                  <span className="shrink-0 font-bold tabular-nums text-[#201d1a]">
                    {money(item.amount)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
