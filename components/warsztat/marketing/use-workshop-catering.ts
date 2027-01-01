'use client'

import useSWR from 'swr'
import { useBroadcastRefresh } from '@/lib/use-broadcast-refresh'
import { jsonFetcher } from '@/lib/analytics'
import type { CateringPackage, CateringReservationRow } from '@/lib/catering'
import type { VatLetter } from '@/lib/vat'

export const WORKSHOP_CATERING_KEY = '/api/workshop/catering'
export const WORKSHOP_CATERING_SUMMARY_KEY = '/api/workshop/catering?summary=bar'
export const WORKSHOP_CATERING_PACKAGES_KEY = '/api/workshop/catering/packages'
const CATERING_TOPIC = 'workshop:catering'

export type WorkshopCateringSummaryRow = Pick<
  CateringReservationRow,
  'id' | 'reference' | 'package_name' | 'quantity' | 'event_date' | 'time_slot' | 'fulfillment' | 'address' | 'customer_name' | 'status' | 'order_id'
>

export type WorkshopCateringSummary = {
  newCount: number
  todayPending: WorkshopCateringSummaryRow[]
}

export type WorkshopCateringMenuProduct = {
  id: string
  categoryId: string
  name: string
  price: number
  image: string
  vat: VatLetter
  station: 'kitchen' | 'cashier'
}

export type WorkshopCateringData = {
  reservations: CateringReservationRow[]
  packages: CateringPackage[]
  menuProducts?: WorkshopCateringMenuProduct[]
  canEditPackages: boolean
}

export function useWorkshopCateringSummary(enabled = true) {
  useBroadcastRefresh(CATERING_TOPIC, [WORKSHOP_CATERING_SUMMARY_KEY], enabled)
  const res = useSWR<WorkshopCateringSummary>(enabled ? WORKSHOP_CATERING_SUMMARY_KEY : null, jsonFetcher, {
    revalidateOnFocus: false,
    revalidateIfStale: false,
    shouldRetryOnError: false,
  })
  return {
    ...res,
    newCount: res.data?.newCount ?? 0,
    todayPending: res.data?.todayPending ?? [],
  }
}

export function useWorkshopCatering(enabled = true) {
  useBroadcastRefresh(CATERING_TOPIC, [WORKSHOP_CATERING_KEY, WORKSHOP_CATERING_SUMMARY_KEY], enabled)
  const res = useSWR<WorkshopCateringData>(enabled ? WORKSHOP_CATERING_KEY : null, jsonFetcher, {
    revalidateOnFocus: false,
    revalidateIfStale: false,
    shouldRetryOnError: false,
  })
  const rows = res.data?.reservations ?? []
  const newCount = rows.filter((r) => r.status === 'new').length
  return {
    ...res,
    rows,
    packages: res.data?.packages ?? [],
    menuProducts: res.data?.menuProducts ?? [],
    canEditPackages: Boolean(res.data?.canEditPackages),
    newCount,
  }
}
