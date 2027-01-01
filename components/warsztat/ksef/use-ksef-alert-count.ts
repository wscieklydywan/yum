'use client'

import useSWR from 'swr'

export const KSEF_ALERTS_KEY = '/api/workshop/ksef/invoices?summary=alerts'
export const KSEF_READY_KEY = '/api/workshop/ksef/settings'

const alertsFetcher = async (url: string) => {
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok) return null
  return (await response.json()) as { ready?: boolean; alertCount?: number }
}

const settingsReadyFetcher = async (url: string) => {
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok) return false
  const data = (await response.json().catch(() => null)) as {
    settings?: { hasToken?: boolean; sellerNip?: string; sellerName?: string; sellerAddressLine1?: string } | null
  } | null
  const s = data?.settings
  return Boolean(s?.hasToken && s?.sellerNip && s?.sellerName && s?.sellerAddressLine1)
}

/** Counts KSeF invoices that need attention (rejected or stuck in `sent` over 15 min) once on load, without polling. */
export function useKsefAlertCount(enabled: boolean): number {
  const { data } = useSWR(enabled ? KSEF_ALERTS_KEY : null, alertsFetcher, {
    refreshInterval: 0,
    revalidateOnFocus: false,
    revalidateIfStale: false,
    dedupingInterval: 60_000,
  })
  return typeof data?.alertCount === 'number' ? data.alertCount : 0
}

/** Cached check whether KSeF has seller details + token configured (shared across dialogs, zero repeat fetches). */
export function useKsefCanSend(enabled: boolean): boolean | null {
  const { data, isLoading } = useSWR(enabled ? KSEF_READY_KEY : null, settingsReadyFetcher, {
    refreshInterval: 0,
    revalidateOnFocus: false,
    revalidateIfStale: false,
    dedupingInterval: 5 * 60_000,
  })
  if (!enabled) return null
  if (isLoading && data === undefined) return null
  return Boolean(data)
}
