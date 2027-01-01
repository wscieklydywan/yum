'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import useSWR from 'swr'
import { Bike, ChevronRight, Undo2 } from 'lucide-react'
import { formatPrice } from '@/lib/menu'
import { cn } from '@/lib/utils'
import { isDeliveryFailed, isInDelivery, orderDisplayId, type KitchenOrder } from './order-data'
import { useNow } from './use-now'

type Props = {
  orders: KitchenOrder[]
  selectedId?: string | null
  onSelect: (order: KitchenOrder) => void
}

const fetchDrivers = async (url: string) => {
  const response = await fetch(url)
  if (!response.ok) throw new Error('drivers')
  return (await response.json()) as { drivers: Record<string, string> }
}

const noDrivers: Record<string, string> = {}

const requestedDriverIds = new Set<string>()

/**
 * Driver names are effectively static: load them once per session, no polling or focus refetch.
 * Only refetch when an order shows a driver id we have never resolved (a new driver), once per id.
 */
export function useDriverNames(driverIds: string[]) {
const { data, mutate } = useSWR(driverIds.length > 0 ? '/api/workshop/drivers' : null, fetchDrivers, {
revalidateOnFocus: false,
revalidateOnReconnect: false,
revalidateIfStale: false,
dedupingInterval: Number.POSITIVE_INFINITY,
})
const drivers = data?.drivers ?? noDrivers
const unknownId = data ? driverIds.find((id) => !drivers[id] && !requestedDriverIds.has(id)) : undefined
useEffect(() => {
if (!unknownId) return
requestedDriverIds.add(unknownId)
void mutate()
}, [unknownId, mutate])
return drivers
}

const time = (iso?: string) => iso ? new Date(iso).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }) : '—'

const RETURN_WINDOW_MS = 10 * 60_000
const RETURNING_KEY = 'yummy-returning-drivers'
type Outcome = 'delivered' | 'failed' | 'returned'
type ReturningDriver = { driverId: string; orderId: string; outcome: Outcome; since: number }
const outcomeLabels: Record<Outcome, string> = { delivered: 'dostarczył', failed: 'nie odebrano', returned: 'zawrócił z' }

function readReturning(): ReturningDriver[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(RETURNING_KEY) ?? '[]') as ReturningDriver[]
    return Array.isArray(parsed) ? parsed.filter((entry) => Date.now() - entry.since < RETURN_WINDOW_MS) : []
  } catch {
    return []
  }
}

/**
 * Drivers who just finished a drop (delivered, no pickup, turned back) are shown as "wraca" for 10 minutes,
 * or until they take another order. Tracked on this device from route changes, so it survives a reload.
 */
function useReturningDrivers(orders: KitchenOrder[]) {
  const now = useNow()
  const [entries, setEntries] = useState<ReturningDriver[]>([])
  const previousRef = useRef<Map<string, KitchenOrder> | null>(null)

  useEffect(() => {
    const onRoute = new Map(orders.filter(isInDelivery).map((order) => [order.databaseId ?? order.id, order]))
    const previous = previousRef.current
    previousRef.current = onRoute
    const busy = new Set([...onRoute.values()].flatMap((order) => order.driverId ? [order.driverId] : []))
    const finished: ReturningDriver[] = []
    if (previous) {
      for (const [key, order] of previous) {
        if (onRoute.has(key) || !order.driverId) continue
        const current = orders.find((item) => (item.databaseId ?? item.id) === key)
        finished.push({ driverId: order.driverId, orderId: order.id, outcome: !current ? 'delivered' : isDeliveryFailed(current) ? 'failed' : 'returned', since: Date.now() })
      }
    }
    const next = [...readReturning().filter((entry) => !busy.has(entry.driverId) && !finished.some((item) => item.driverId === entry.driverId)), ...finished.filter((entry) => !busy.has(entry.driverId))]
    try { localStorage.setItem(RETURNING_KEY, JSON.stringify(next)) } catch { /* storage unavailable */ }
    setEntries(next)
  }, [orders])

  return entries.filter((entry) => (now ?? entry.since) - entry.since < RETURN_WINDOW_MS)
}

/** Orders the driver has taken. Tap one to open its details – decisions (wydaj awaryjnie, cofnij, anuluj) live there. */
export function WorkshopDeliveryStrip({ orders: allOrders, selectedId, onSelect }: Props) {
  const orders = useMemo(() => allOrders.filter(isInDelivery), [allOrders])
  const returning = useReturningDrivers(allOrders)
  const now = useNow()
  const driverNames = useDriverNames([...orders.flatMap((order) => order.driverId ? [order.driverId] : []), ...returning.map((entry) => entry.driverId)])
  if (orders.length === 0 && returning.length === 0) return null
  return (
    <section aria-labelledby="delivery-strip" className="mb-3 flex min-w-0 items-center gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-2 py-1.5 sm:mb-4">
      <h2 id="delivery-strip" className="flex shrink-0 items-center gap-1.5 pl-1 text-[11px] font-bold uppercase tracking-wide text-sky-800">
        <Bike className="size-3.5" aria-hidden="true" /><span className="hidden sm:inline">W trasie</span>
        {orders.length > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-sky-600 px-1.5 text-[10px] font-bold leading-5 text-white">{orders.length}</span>}
      </h2>
      <ul className="-my-0.5 flex min-w-0 flex-1 gap-1.5 overflow-x-auto p-1">
        {orders.map((order) => {
          const selected = selectedId === order.id
          const driver = order.driverId ? driverNames[order.driverId] : undefined
          const displayId = orderDisplayId(order)
          return (
            <li key={order.databaseId ?? order.id} className="shrink-0">
              <button type="button" onClick={() => onSelect(order)} aria-current={selected ? 'true' : undefined}
                aria-label={`${displayId}, ${driver ? `wiezie ${driver}, ` : ''}w trasie od ${time(order.outForDeliveryAt)}. Pokaż szczegóły`}
                className={cn('flex items-center gap-1.5 rounded-lg border bg-white py-1 pl-2.5 pr-1.5 text-left transition-colors hover:border-sky-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500', selected ? 'border-sky-500 ring-1 ring-sky-500' : 'border-sky-200')}>
                <span className="min-w-0">
                  <span className="block text-[12px] font-bold leading-tight">{displayId} <span className="font-medium text-[#706961]">· {formatPrice(order.total ?? 0)}</span></span>
                  <span className="flex max-w-36 items-center gap-1 text-[10px] leading-tight text-[#706961]">
                    {driver && <span className="truncate font-semibold text-sky-800">{driver}</span>}
                    {driver && <span aria-hidden="true">·</span>}
                    <span className="shrink-0">od {time(order.outForDeliveryAt)}</span>
                  </span>
                </span>
                <ChevronRight className="size-3.5 text-sky-700" aria-hidden="true" />
              </button>
            </li>
          )
        })}
        {returning.map((entry) => {
          const name = driverNames[entry.driverId] ?? 'Kierowca'
          const minutes = Math.max(0, Math.floor(((now ?? entry.since) - entry.since) / 60_000))
          return (
            <li key={`back-${entry.driverId}`} className="shrink-0">
              <p aria-label={`${name} wraca na bar, ${outcomeLabels[entry.outcome]} ${entry.orderId}, ${minutes} min temu`} className="flex items-center gap-1.5 rounded-lg border border-dashed border-sky-300 bg-sky-50 py-1 pl-2 pr-2.5">
                <Undo2 className="size-3.5 shrink-0 text-sky-700" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block max-w-32 truncate text-[12px] font-bold leading-tight text-sky-900">{name} wraca</span>
                  <span className="block text-[10px] leading-tight text-[#706961]">{outcomeLabels[entry.outcome]} {entry.orderId} · {minutes ? `${minutes} min temu` : 'przed chwilą'}</span>
                </span>
              </p>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
