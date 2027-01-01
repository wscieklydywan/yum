'use client'

import useSWR from 'swr'
import type { Category, MenuCategory, Product } from './menu'
import type { VatLetter } from './vat'
import { useMenuRealtime } from './use-menu-realtime'

async function fetchMenu(url: string): Promise<Product[]> {
  const response = await fetch(url, { credentials: 'same-origin' })
  if (!response.ok) throw new Error('Nie udało się pobrać menu')
  return response.json()
}

async function fetchCategories(url: string): Promise<MenuCategory[]> {
  const response = await fetch(url, { credentials: 'same-origin' })
  if (!response.ok) throw new Error('Nie udało się pobrać kategorii menu')
  return response.json()
}

export function useMenuCategories({ realtime = false, fallbackData }: { realtime?: boolean; fallbackData?: MenuCategory[] } = {}) {
  useMenuRealtime(realtime)
  // With server data the first paint already has the real labels, so there is no extra request on mount.
  const { data, error, isLoading } = useSWR<MenuCategory[]>('/api/menu/categories', fetchCategories, {
    fallbackData,
    revalidateOnMount: fallbackData ? false : undefined,
    revalidateOnFocus: !fallbackData,
  })
  return { categories: data ?? [], error, isLoading: isLoading && data === undefined }
}

export type StaffProduct = Product & { disabled?: boolean; vat?: VatLetter | null }

export function useMenu({
  includeUnavailable = false,
  realtime = false,
  fallbackData,
}: { includeUnavailable?: boolean; realtime?: boolean; fallbackData?: StaffProduct[] } = {}) {
  useMenuRealtime(realtime)
  const key = includeUnavailable ? '/api/menu/catalog?include=unavailable' : '/api/menu/catalog'
  // Server data paints the real menu instantly; SWR still refreshes it in the background (opening hours can change).
  const { data, error, isLoading, mutate } = useSWR<StaffProduct[]>(key, fetchMenu, {
    fallbackData,
    revalidateOnFocus: true,
  })
  return { products: data ?? [], error, isLoading: isLoading && data === undefined, refresh: mutate }
}
