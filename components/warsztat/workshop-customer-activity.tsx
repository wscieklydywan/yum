'use client'

import { formatOrderNumber } from '@/lib/order-number'
import { useState } from 'react'
import useSWR from 'swr'
import { ChevronLeft, ChevronRight, Gift, History, LoaderCircle, Receipt } from 'lucide-react'
import { POINT_KIND_LABELS, type PointTransaction } from '@/lib/loyalty'
import { statusLabels, type OrderStatus } from './order-data'

type ActivityTransaction = PointTransaction & { staff: string | null }
type ActivityOrder = { id: string; number: number; status: OrderStatus; type: string; source: string | null; total: number; summary: string; created_at: string }
type ActivityReward = { id: string; reward: string; cost: number; status: string; created_at: string }
type TabId = 'points' | 'orders' | 'rewards'
type ActivityPage<T> = { items: T[]; hasMore: boolean; page: number; tab?: TabId }

const PAGE_SIZE = 6

const tabs: { id: TabId; label: string; icon: typeof History }[] = [
  { id: 'points', label: 'Punkty', icon: History },
  { id: 'orders', label: 'Zamówienia', icon: Receipt },
  { id: 'rewards', label: 'Nagrody', icon: Gift },
]

const sourceLabels: Record<string, string> = { glovo: 'Glovo', pyszne: 'Pyszne.pl', yummy: 'WWW', app: 'Aplikacja (PWA)', kiosk: 'Kiosk', own: 'Na miejscu / telefon' }
const money = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' })

function formatDate(value: string) {
  return new Date(value).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })
}

async function fetchActivity<T>(url: string, tab: TabId): Promise<ActivityPage<T>> {
  const response = await fetch(url)
  const result = await response.json()
  if (!response.ok) throw new Error(result.error ?? 'Nie udało się pobrać historii konta.')
  return { ...result, tab }
}

function Empty({ children }: { children: string }) {
  return <p className="rounded-xl border border-dashed border-zinc-200 px-3 py-6 text-center text-xs text-zinc-500">{children}</p>
}

export function CustomerActivity({ customerId, points, clean = false }: { customerId: string; points: number; clean?: boolean }) {
  const [tab, setTab] = useState<TabId>('points')
  const [page, setPage] = useState(1)

  const url = `/api/workshop/customers?activity=${customerId}&tab=${tab}&page=${page}&limit=${PAGE_SIZE}`
  // Only the points tab depends on the live balance, so adjusting points never refetches orders or rewards.
  const cacheVersion = tab === 'points' ? points : 0
  const { data, error, isLoading } = useSWR(
    [url, tab, cacheVersion],
    ([requestUrl, requestTab]) => fetchActivity<ActivityTransaction | ActivityOrder | ActivityReward>(requestUrl, requestTab as TabId),
    {
      keepPreviousData: true,
      revalidateOnFocus: false,
      revalidateIfStale: false,
      dedupingInterval: 30_000,
    },
  )

  // Never render rows belonging to a previous tab while the new tab is still loading.
  const activeData = data && data.tab === tab ? data : null
  const items = activeData?.items ?? []
  const hasMore = Boolean(activeData?.hasMore)
  const showPagination = page > 1 || hasMore

  return (
    <section
      aria-label="Ostatnia aktywność konta"
      className={clean ? 'flex flex-col' : 'mt-4 rounded-xl border border-[#eee8e1] bg-white p-3'}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className={clean ? 'text-xs font-bold uppercase tracking-wider text-zinc-400' : 'text-[13px] font-bold'}>
          {clean ? 'Historia konta' : 'Ostatnie ruchy konta'}
        </h3>
        {isLoading && <LoaderCircle className="size-4 animate-spin text-zinc-400" aria-label="Ładowanie" />}
      </div>

      <div className={clean ? 'mt-3 grid grid-cols-3 gap-1 rounded-xl bg-zinc-100 p-1' : 'mt-3 grid grid-cols-3 gap-1 rounded-xl bg-[#f5f2ee] p-1'} role="tablist" aria-label="Rodzaj historii">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => {
              if (id === tab) return
              setTab(id)
              setPage(1)
            }}
            className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${tab === id ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-500 hover:text-zinc-900'}`}
          >
            <Icon className="size-3.5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      <div className="mt-3 min-h-[296px]" role="tabpanel">
        {error ? (
          <p className="rounded-xl bg-red-50 px-3 py-3 text-xs text-red-700">{error.message}</p>
        ) : !activeData ? (
          <div className="flex flex-col gap-2">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="h-12 animate-pulse rounded-xl bg-zinc-100" />
            ))}
          </div>
        ) : tab === 'points' ? (
          items.length === 0 ? <Empty>Brak ruchów punktowych.</Empty> : (
            <ul className="flex flex-col divide-y divide-zinc-100">
              {(items as ActivityTransaction[]).map((row) => {
                const amount = Number(row.amount ?? 0)
                return (
                <li key={row.id} className="flex items-center gap-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-semibold text-zinc-900">{row.note || POINT_KIND_LABELS[row.kind] || row.kind}</span>
                    <span className="block truncate text-[11px] text-zinc-500">
                      {POINT_KIND_LABELS[row.kind] ?? row.kind} · {formatDate(row.created_at)}{row.staff ? ` · ${row.staff}` : ''}
                    </span>
                  </span>
                  <span className={`shrink-0 text-[12.5px] font-bold tabular-nums ${amount > 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                    {amount > 0 ? '+' : '-'}{Math.abs(amount).toLocaleString('pl-PL')} pkt
                  </span>
                </li>
                )
              })}
            </ul>
          )
        ) : tab === 'orders' ? (
          items.length === 0 ? <Empty>Brak zamówień przypisanych do konta.</Empty> : (
            <ul className="flex flex-col divide-y divide-zinc-100">
              {(items as ActivityOrder[]).map((order) => (
                <li key={order.id} className="py-2.5">
                  <div className="flex items-center gap-3">
                    <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-zinc-900">
                      {formatOrderNumber(order.number)} · {order.type}{order.source && sourceLabels[order.source] ? ` · ${sourceLabels[order.source]}` : ''}
                    </span>
                    <span className="shrink-0 text-[12.5px] font-bold tabular-nums text-zinc-900">{money.format(Number(order.total ?? 0))}</span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-zinc-500">{formatDate(order.created_at)} · {statusLabels[order.status] ?? order.status}</p>
                  {order.summary && <p className="mt-0.5 line-clamp-2 text-[11.5px] text-zinc-600">{order.summary}</p>}
                </li>
              ))}
            </ul>
          )
        ) : items.length === 0 ? <Empty>Klient nie odebrał jeszcze nagród.</Empty> : (
          <ul className="flex flex-col divide-y divide-zinc-100">
            {(items as ActivityReward[]).map((reward) => (
              <li key={reward.id} className="flex items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-semibold text-zinc-900">{reward.reward}</span>
                  <span className="block truncate text-[11px] text-zinc-500">{formatDate(reward.created_at)} · {reward.status}</span>
                </span>
                <span className="shrink-0 text-[12.5px] font-bold tabular-nums text-red-600">-{Number(reward.cost ?? 0).toLocaleString('pl-PL')} pkt</span>
              </li>
            ))}
          </ul>
        )}

        {showPagination && (
          <div className="mt-3 flex items-center justify-between gap-2 border-t border-zinc-100 pt-3">
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1 || isLoading}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-40"
            >
              <ChevronLeft className="size-3.5" aria-hidden="true" />
              Nowsze
            </button>
            <span className="text-xs font-medium tabular-nums text-zinc-500">Strona {page}</span>
            <button
              type="button"
              onClick={() => setPage((current) => current + 1)}
              disabled={!hasMore || isLoading}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-40"
            >
              Starsze
              <ChevronRight className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
