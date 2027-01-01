'use client'

import { useEffect } from 'react'
import useSWR, { mutate as globalMutate, useSWRConfig } from 'swr'
import { createClient } from '@/lib/supabase/client'
import { releaseIdleSocket } from '@/lib/realtime-mode'
import { CHAT_UNREAD_CUSTOMER_KEY, CHAT_UNREAD_KEY } from '@/lib/order-chat'
import { isComplaintActive, type CustomerComplaint } from '@/lib/order-complaints'
import type { EarnedOrderCoupon } from '@/lib/promotions'

export type CustomerOrderStatus = 'new' | 'preparing' | 'ready' | 'handed_off' | 'cancelled'

export type CustomerOrder = {
  id: string
  number: number | string
  status: CustomerOrderStatus
  type: string
  items: { name: string; quantity: number; unitPrice: number | null; options?: string; set?: string; setTitle?: string; label?: string }[]
  subtotal: number
  discount: number
  delivery_fee: number
  total: number
  club_savings: number
  loyalty_points: number | null
  payment_method: string | null
  preferred_payment: 'cash' | 'card' | null
  note: string | null
  scheduled_for: string | null
  created_at: string
  ready_at?: string | null
  handed_off_at?: string | null
  out_for_delivery_at?: string | null
  paid_at?: string | null
  cancel_reason?: string | null
  cancelled_by?: 'staff' | 'customer' | null
  complaint?: CustomerComplaint | null
  earned_coupons?: EarnedOrderCoupon[]
}

export const CUSTOMER_ORDERS_KEY = '/api/yummy-club/orders'

import { customerPaymentLabel } from '@/lib/order-payment-label'
export { customerPaymentLabel }

/** "14:30" today, "jutro 14:30" or "26.10 14:30" otherwise – always in Warsaw time. */
export function formatScheduledFor(value: string, now = new Date()) {
  const zone = { timeZone: 'Europe/Warsaw' } as const
  const day = (date: Date) => date.toLocaleDateString('pl-PL', zone)
  const date = new Date(value)
  const time = date.toLocaleTimeString('pl-PL', { ...zone, hour: '2-digit', minute: '2-digit' })
  if (day(date) === day(now)) return `dziś ${time}`
  if (day(date) === day(new Date(now.getTime() + 86_400_000))) return `jutro ${time}`
  return `${date.toLocaleDateString('pl-PL', { ...zone, day: '2-digit', month: '2-digit' })} ${time}`
}

const ACTIVE_STATUSES: CustomerOrderStatus[] = ['new', 'preparing', 'ready']
const FINISHED_VISIBLE_MS = 3 * 60 * 60 * 1000
const HANDED_OFF_SIGNAL_MS = 10 * 60 * 1000
let subscribers = 0
let teardown: (() => void) | null = null
let refreshTimer: number | undefined

function revalidateChatUnread() {
  void globalMutate(CHAT_UNREAD_KEY)
  void globalMutate(CHAT_UNREAD_CUSTOMER_KEY)
}

function revalidateOrders() {
  window.clearTimeout(refreshTimer)
  refreshTimer = window.setTimeout(() => void globalMutate(CUSTOMER_ORDERS_KEY), 300)
}

/**
 * Listens on the customer's private Broadcast topic. The DB trigger sends one message only when
 * staff change an order's status, so the orders API is hit exactly once per real change.
 */
function startStatusSignal() {
  const supabase = createClient()
  let channel: ReturnType<typeof supabase.channel> | null = null
  let retryTimer: number | undefined
  let stopped = false
  let everSubscribed = false

  const connect = async () => {
    if (stopped) return
    const { data: { session } } = await supabase.auth.getSession()
    const userId = session?.user.id
    if (!userId || stopped) return
    await supabase.realtime.setAuth(session.access_token)
    channel = supabase
      .channel(`customer-orders:${userId}`, { config: { private: true } })
      .on('broadcast', { event: 'status' }, revalidateOrders)
      .on('broadcast', { event: 'chat' }, revalidateChatUnread)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          // After a reconnect we may have missed a signal, so catch up once.
          if (everSubscribed) {
            revalidateOrders()
            revalidateChatUnread()
          }
          everSubscribed = true
        }
        if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && !stopped) {
          const failed = channel
          channel = null
          if (failed) void supabase.removeChannel(failed)
          window.clearTimeout(retryTimer)
          retryTimer = window.setTimeout(() => void connect(), 5000)
        }
      })
  }

  const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'TOKEN_REFRESHED' && session?.access_token) void supabase.realtime.setAuth(session.access_token)
  })

  void connect()
  return () => {
    stopped = true
    window.clearTimeout(retryTimer)
    subscription.unsubscribe()
    if (channel) void supabase.removeChannel(channel).then(() => releaseIdleSocket(supabase))
  }
}

const HIDDEN_DISCONNECT_MS = 30_000

/**
 * Keeps the socket only while the tab is visible, so phones with the page left in the background
 * don't hold one of the project's limited Realtime connections. On return, SWR refetches once.
 */
function startVisibleStatusSignal() {
  let stopSignal: (() => void) | null = document.visibilityState === 'visible' ? startStatusSignal() : null
  let hideTimer: number | undefined

  const onVisibilityChange = () => {
    window.clearTimeout(hideTimer)
    if (document.visibilityState === 'hidden') {
      hideTimer = window.setTimeout(() => {
        stopSignal?.()
        stopSignal = null
      }, HIDDEN_DISCONNECT_MS)
    } else if (!stopSignal) {
      stopSignal = startStatusSignal()
      revalidateOrders()
      revalidateChatUnread()
    }
  }

  document.addEventListener('visibilitychange', onVisibilityChange)
  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange)
    window.clearTimeout(hideTimer)
    stopSignal?.()
  }
}

/** Active orders stay visible until handed off or cancelled (timer starts only after hand-off/delivery). */
export function isActiveOrder(order: CustomerOrder) {
  return ACTIVE_STATUSES.includes(order.status)
}

/** „Wydane” means the customer already has the food (delivery included), so tracking closes 5 min later. */
export function trackingEndsAt(order: CustomerOrder) {
  if (order.status !== 'handed_off') return null
  const handedOff = new Date(order.handed_off_at ?? order.created_at).getTime()
  return handedOff + FINISHED_VISIBLE_MS
}

/** Active orders plus recently finished ones, so the customer still sees the final step. */
export function isTrackableOrder(order: CustomerOrder, now = Date.now()) {
  if (isActiveOrder(order)) return true
  const endsAt = trackingEndsAt(order)
  return endsAt !== null && now < endsAt
}

async function fetchCustomerOrders(url: string): Promise<CustomerOrder[]> {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
  if (!response.ok) throw new Error('Nie udało się pobrać zamówień.')
  const result = await response.json() as { orders?: CustomerOrder[] }
  return result.orders ?? []
}

/**
 * One shared SWR cache for history and live tracking. No polling: while an order is in progress the
 * client waits for a push signal from the DB and refetches only then. Idle accounts open no socket.
 */
export function useCustomerOrders() {
  const { fallback } = useSWRConfig()
  const hasFallback = Boolean(fallback && Object.prototype.hasOwnProperty.call(fallback, CUSTOMER_ORDERS_KEY))
  const swr = useSWR(CUSTOMER_ORDERS_KEY, fetchCustomerOrders, {
    revalidateOnMount: hasFallback ? false : undefined,
    revalidateOnFocus: true,
    focusThrottleInterval: 10_000,
    dedupingInterval: 5_000,
    errorRetryCount: 3,
  })

  const hasLiveSignal = (swr.data ?? []).some((order) => {
    if (isActiveOrder(order) || isComplaintActive(order.complaint)) return true
    if (order.status !== 'handed_off') return false
    const handedOff = new Date(order.handed_off_at ?? order.created_at).getTime()
    return Date.now() - handedOff < HANDED_OFF_SIGNAL_MS
  })

  useEffect(() => {
    if (!hasLiveSignal) return
    subscribers += 1
    if (subscribers === 1) teardown = startVisibleStatusSignal()
    return () => {
      subscribers -= 1
      if (subscribers === 0) {
        teardown?.()
        teardown = null
      }
    }
  }, [hasLiveSignal])

  return swr
}
