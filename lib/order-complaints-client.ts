'use client'

import { guestTokenFor } from '@/lib/order-chat'

/** Guest browsers prove ownership of an order with the signed token saved at checkout. */
export function orderAuthHeaders(orderId: string): Record<string, string> {
  const token = guestTokenFor(orderId)
  return token ? { 'x-order-token': token } : {}
}

export const complaintKey = (orderId: string) => `/api/complaints/${orderId}`

export async function readError(response: Response | null, fallback = 'Brak połączenia. Spróbuj ponownie.') {
  const data = (await response?.json().catch(() => null)) as { error?: string } | null
  return data?.error ?? fallback
}
