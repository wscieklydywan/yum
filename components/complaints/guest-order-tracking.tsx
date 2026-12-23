'use client'

import { useEffect, useMemo, useState } from 'react'
import useSWR from 'swr'
import { useBroadcastRefresh } from '@/lib/use-broadcast-refresh'
import { Radio } from 'lucide-react'
import { OrderProblemCare } from '@/components/complaints/order-problem-care'
import { PinnedOrderBar, TrackingCard, useDeliveredAcknowledged, useTrackingCardHidden } from '@/components/club/club-order-tracking'
import { OrderChatDeepLink, useMessageChime } from '@/components/chat/order-chat'
import type { TrackingStatus } from '@/lib/customer-tracking-steps'
import { canReportProblem, isComplaintActive, type CustomerComplaint } from '@/lib/order-complaints'
import type { EarnedOrderCoupon } from '@/lib/promotions'
import { GUEST_ORDERS_STORAGE, readGuestOrders, writeGuestOrders, type StoredGuestOrder } from '@/lib/order-chat'
import { isTrackableOrder, type CustomerOrder } from '@/lib/use-customer-orders'

type GuestOrder = {
  id: string
  number: number | string
  status: TrackingStatus
  type: string
  total: number
  note: string | null
  preferred_payment: 'cash' | 'card' | null
  scheduled_for: string | null
  created_at: string
  ready_at: string | null
  handed_off_at: string | null
  out_for_delivery_at: string | null
  cancelled_at: string | null
  cancel_reason: string | null
  cancelled_by: 'staff' | 'customer' | null
  items: CustomerOrder['items']
  complaint: CustomerComplaint | null
  chat: { unread: number; hasMessages?: boolean } | null
  earned_coupons?: EarnedOrderCoupon[]
}

const STORED_FOR_MS = 14 * 24 * 60 * 60 * 1000
const ACTIVE: TrackingStatus[] = ['new', 'preparing', 'ready']
const CANCELLED_VISIBLE_MS = 2 * 60 * 60 * 1000

const fetchGuestOrders = async ([url, tokens]: [string, string]): Promise<GuestOrder[]> => {
  const response = await fetch(url, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tokens: tokens.split(',') }) })
  if (!response.ok) throw new Error(String(response.status))
  return ((await response.json()) as { orders?: GuestOrder[] }).orders ?? []
}

function useStoredGuestOrders() {
  const [stored, setStored] = useState<StoredGuestOrder[]>([])
  useEffect(() => {
    const fresh = readGuestOrders().filter((entry) => Date.now() - new Date(entry.createdAt).getTime() < STORED_FOR_MS)
    if (fresh.length !== readGuestOrders().length) writeGuestOrders(fresh)
    setStored(fresh)
    const sync = () => setStored(readGuestOrders())
    window.addEventListener(GUEST_ORDERS_STORAGE, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(GUEST_ORDERS_STORAGE, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  return stored
}

const hasActiveCoupon = (order: GuestOrder, now: number) =>
  Boolean(
    order.earned_coupons?.some(
      (coupon) =>
        coupon.status === 'pending'
        || (coupon.status === 'issued' && Boolean(coupon.code) && (!coupon.expiresAt || new Date(coupon.expiresAt).getTime() > now)),
    ),
  )

const isVisible = (order: GuestOrder, now: number) => {
  if (ACTIVE.includes(order.status)) return true
  if (isComplaintActive(order.complaint, now)) return true
  if (order.status === 'cancelled') return now - new Date(order.cancelled_at ?? order.created_at).getTime() < CANCELLED_VISIBLE_MS
  // A conversation that is still going (each message extends it by 3 h) or an active earned coupon keeps the card on screen.
  return canReportProblem(order, now) || (order.status === 'handed_off' && Boolean(order.chat)) || hasActiveCoupon(order, now)
}

/** Guest data in the shape of a Yummy Club order, so both see the very same tracking card. */
const asCustomerOrder = (order: GuestOrder): CustomerOrder => ({
  ...order,
  status: order.status as CustomerOrder['status'],
  subtotal: order.total,
  discount: 0,
  delivery_fee: 0,
  club_savings: 0,
  loyalty_points: null,
  payment_method: null,
  paid_at: null,
  earned_coupons: order.earned_coupons ?? [],
})

/** Listens for the DB's empty ping on this order's topic and refetches only then. */
function GuestOrderSignal({ orderId, swrKey }: { orderId: string; swrKey: [string, string] }) {
  const keys = useMemo(() => [swrKey], [swrKey])
  useBroadcastRefresh(`guest-order:${orderId}`, keys, true, true)
  return null
}

/**
 * Orders placed without an account, remembered by this browser only. No polling: one request on load/focus,
 * then a refetch only when the DB pushes a signal (status change, new message, read, chat closed).
 */
export function GuestOrderTracking() {
  const stored = useStoredGuestOrders()
  const tokens = stored.map((entry) => entry.token).join(',')
  const swrKey = useMemo(() => (tokens ? ['/api/orders/guest', tokens] as [string, string] : null), [tokens])
  const { data, mutate } = useSWR(swrKey, fetchGuestOrders, {
    revalidateOnFocus: true,
    focusThrottleInterval: 15_000,
  })
  useEffect(() => {
    if (!swrKey || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'chat-push') void mutate()
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [mutate, swrKey])
  const orders = data ?? []
  useMessageChime(data ? orders.reduce((sum, order) => sum + (order.chat?.unread ?? 0), 0) : null)
  // Forget orders the server no longer returns or that have nothing left to show, so the browser keeps no history.
  useEffect(() => {
    if (!data) return
    const at = Date.now()
    const keep = new Set(data.filter((order) => isVisible(order, at)).map((order) => order.id))
    const current = readGuestOrders()
    const next = current.filter((entry) => keep.has(entry.id))
    if (next.length !== current.length) writeGuestOrders(next)
  }, [data])
  const now = Date.now()
  const visible = orders.filter((order) => isVisible(order, now)).sort((a, b) => b.created_at.localeCompare(a.created_at))
  const primary = visible[0]
  const unread = primary?.chat?.unread ?? 0
  const hasMessages = Boolean(primary?.chat?.hasMessages)
  const { ok: deliveredOk, setOk: setDeliveredOk } = useDeliveredAcknowledged(primary?.id)
  const suppressedByOk = Boolean(primary && primary.status === 'handed_off' && deliveredOk && unread === 0)
  const showPinned = Boolean(primary && isTrackableOrder(asCustomerOrder(primary), now) && !isComplaintActive(primary.complaint, now) && !suppressedByOk)
  const scrolledPast = useTrackingCardHidden('sledzenie-zamowien', showPinned)
  if (!visible.length) return null
  const refresh = () => void mutate()

  return (
    <section id="sledzenie-zamowien" aria-labelledby="guest-orders-title" className="mx-auto w-full max-w-3xl scroll-mt-24 px-4 pt-4">
      <OrderChatDeepLink />
      {showPinned && scrolledPast && primary && (
        <PinnedOrderBar
          order={asCustomerOrder(primary)}
          unread={unread}
          hasMessages={hasMessages}
          topOffsetClass="top-[4rem] sm:top-[4.5rem]"
          onOpenOrder={() => {
            document.getElementById('sledzenie-zamowien')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }}
          onConfirmOk={() => setDeliveredOk(true)}
          onChatClosed={refresh}
        />
      )}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h2 id="guest-orders-title" className="text-base font-black tracking-tight sm:text-lg">
          {visible.length > 1 ? 'Twoje zamówienia na żywo' : 'Twoje zamówienie na żywo'}
        </h2>
        {visible.some((order) => ACTIVE.includes(order.status)) && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-800">
            <Radio className="size-3" aria-hidden="true" />
            Na żywo
          </span>
        )}
      </div>
      <ul className="flex flex-col gap-3">
        {visible.map((order) => (
          <li key={order.id}>
            {swrKey && (ACTIVE.includes(order.status) || order.chat || isComplaintActive(order.complaint, now)) && (
              <GuestOrderSignal orderId={order.id} swrKey={swrKey} />
            )}
            {isComplaintActive(order.complaint, now)
              ? <OrderProblemCare order={order} guest unread={order.chat?.unread ?? 0} onChanged={refresh} />
              : <TrackingCard order={asCustomerOrder(order)} chat={order.chat} guest onChanged={refresh} />}
          </li>
        ))}
      </ul>
    </section>
  )
}
