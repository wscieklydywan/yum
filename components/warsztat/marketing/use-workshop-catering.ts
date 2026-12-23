'use client'

import useSWR from 'swr'
import { useBroadcastRefresh } from '@/lib/use-broadcast-refresh'
import { jsonFetcher } from '@/lib/analytics'
import type { CateringPackage, CateringReservationRow } from '@/lib/catering'
import type { VatLetter } from '@/lib/vat'

export const WORKSHOP_CATERING_KEY = '/api/workshop/catering'
export const WORKSHOP_CATERING_PACKAGES_KEY = '/api/workshop/catering/packages'
const CATERING_TOPIC = 'workshop:catering'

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

export function useWorkshopCatering(enabled = true) {
  useBroadcastRefresh(CATERING_TOPIC, [WORKSHOP_CATERING_KEY], enabled)
  const res = useSWR<WorkshopCateringData>(enabled ? WORKSHOP_CATERING_KEY : null, jsonFetcher, {
    revalidateOnFocus: false,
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
