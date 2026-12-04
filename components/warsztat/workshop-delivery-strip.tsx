'use client'

import { useEffect } from 'react'
import useSWR from 'swr'
import { Bike, ChevronRight } from 'lucide-react'
import { formatPrice } from '@/lib/menu'
import { cn } from '@/lib/utils'
import type { KitchenOrder } from './order-data'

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

/** Orders the driver has taken. Tap one to open its details – decisions (wydaj awaryjnie, cofnij, anuluj) live there. */
export function WorkshopDeliveryStrip({ orders, selectedId, onSelect }: Props) {
  const driverNames = useDriverNames(orders.flatMap((order) => order.driverId ? [order.driverId] : []))
  if (orders.length === 0) return null
  return (
    <section aria-labelledby="delivery-strip" className="mb-3 flex min-w-0 items-center gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-2 py-1.5 sm:mb-4">
      <h2 id="delivery-strip" className="flex shrink-0 items-center gap-1.5 pl-1 text-[11px] font-bold uppercase tracking-wide text-sky-800">
        <Bike className="size-3.5" aria-hidden="true" /><span className="hidden sm:inline">W trasie</span>
        <span className="grid min-w-5 place-items-center rounded-full bg-sky-600 px-1.5 text-[10px] font-bold leading-5 text-white">{orders.length}</span>
      </h2>
      <ul className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto">
        {orders.map((order) => {
          const selected = selectedId === order.id
          const driver = order.driverId ? driverNames[order.driverId] : undefined
          return (
            <li key={order.databaseId ?? order.id} className="shrink-0">
              <button type="button" onClick={() => onSelect(order)} aria-current={selected ? 'true' : undefined}
                aria-label={`${order.id}, ${driver ? `wiezie ${driver}, ` : ''}w trasie od ${time(order.outForDeliveryAt)}. Pokaż szczegóły`}
                className={cn('flex items-center gap-1.5 rounded-lg border bg-white py-1 pl-2.5 pr-1.5 text-left transition-colors hover:border-sky-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500', selected ? 'border-sky-500 ring-1 ring-sky-500' : 'border-sky-200')}>
                <span className="min-w-0">
                  <span className="block text-[12px] font-bold leading-tight">{order.id} <span className="font-medium text-[#706961]">· {formatPrice(order.total ?? 0)}</span></span>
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
      </ul>
    </section>
  )
}
