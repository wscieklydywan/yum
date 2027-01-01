'use client'

import useSWR from 'swr'
import { packages as defaultPackages, type CateringPackage } from './catering'

const CATERING_PACKAGES_KEY = '/api/catering/packages'

const fetchPackages = async (url: string): Promise<CateringPackage[]> => {
  const res = await fetch(url)
  if (!res.ok) throw new Error('Nie udało się wczytać zestawów.')
  const data = (await res.json()) as { packages?: CateringPackage[] }
  return Array.isArray(data.packages) && data.packages.length > 0 ? data.packages : defaultPackages
}

export function useCateringPackages(initial?: CateringPackage[]) {
  const { data } = useSWR<CateringPackage[]>(CATERING_PACKAGES_KEY, fetchPackages, {
    fallbackData: initial && initial.length > 0 ? initial : defaultPackages,
    revalidateOnFocus: false,
    revalidateIfStale: false,
  })
  return data ?? defaultPackages
}
