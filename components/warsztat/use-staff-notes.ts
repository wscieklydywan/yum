'use client'

import useSWR from 'swr'
import { createClient } from '@/lib/supabase/client'
import { useBroadcastRefresh } from '@/lib/use-broadcast-refresh'

export type StaffNote = { order_id: string; note: string; updated_at: string }
type StaffNotes = Record<string, StaffNote>

export const STAFF_NOTES_KEY = 'workshop:staff-notes'
const KEYS = [STAFF_NOTES_KEY] as const
// Notes are written while the order is on the board, so a week covers every active and scheduled order.
const WINDOW_MS = 7 * 24 * 60 * 60 * 1000

async function fetchStaffNotes(): Promise<StaffNotes> {
  const since = new Date(Date.now() - WINDOW_MS).toISOString()
  const { data, error } = await createClient().from('order_staff_notes').select('order_id, note, updated_at').gte('updated_at', since)
  if (error) throw error
  return Object.fromEntries((data ?? []).map((row) => [row.order_id, row as StaffNote]))
}

/** Internal staff notes keyed by order id. Loaded once and refreshed by the `workshop:staff-notes` signal. */
export function useStaffNotes() {
  useBroadcastRefresh(STAFF_NOTES_KEY, KEYS)
  return useSWR(STAFF_NOTES_KEY, fetchStaffNotes, { revalidateOnFocus: false, revalidateIfStale: false, keepPreviousData: true })
}

export async function saveStaffNote(orderId: string, note: string) {
  const response = await fetch(`/api/workshop/orders/${orderId}/staff-note`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ note }),
  })
  const body = (await response.json().catch(() => null)) as { note?: StaffNote | null; error?: string } | null
  if (!response.ok) throw new Error(body?.error ?? 'Nie udało się zapisać notatki.')
  return body?.note ?? null
}
