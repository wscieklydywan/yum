'use client'

import useSWR from 'swr'
import { FIXED_COSTS_KEY, jsonFetcher, type FixedCost } from '@/lib/analytics'

export function useFixedCosts() {
  return useSWR<{ costs: FixedCost[] }>(FIXED_COSTS_KEY, jsonFetcher, { revalidateOnFocus: false, dedupingInterval: 60_000 })
}
