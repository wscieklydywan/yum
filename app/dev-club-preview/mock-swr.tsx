'use client'

import type { ReactNode } from 'react'
import { SWRConfig } from 'swr'
import { ACTIVE_COUPONS_KEY } from '@/lib/coupons'

const soon = new Date(Date.now() + 20 * 3600 * 1000).toISOString()

export function MockSwr({ children }: { children: ReactNode }) {
  return (
    <SWRConfig
      value={{
        revalidateIfStale: false,
        revalidateOnFocus: false,
        fallback: {
          [ACTIVE_COUPONS_KEY]: [
            { id: 1, code: 'A3F9C1', reward: 'Frytki cienkie gratis', cost: 80, items: [], expires_at: soon, created_at: soon },
            { id: 2, code: 'B71E04', reward: 'Burger Classic za Stars', cost: 250, items: [], expires_at: soon, created_at: soon },
          ],
        },
      }}
    >
      {children}
    </SWRConfig>
  )
}
