'use client'

import { formatOrderNumber } from '@/lib/order-number'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Banknote, Bike, Check, ChevronDown, Clock, CreditCard, ExternalLink, PackageCheck, Radio, Star, X, XCircle, type LucideIcon } from 'lucide-react'
import { mutate } from 'swr'
import { RESTAURANT } from '@/lib/restaurant'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { trackingStepIndex, trackingSteps } from '@/lib/customer-tracking-steps'
import { CUSTOMER_ORDERS_KEY, customerPaymentLabel, formatScheduledFor, isActiveOrder, isTrackableOrder, trackingEndsAt, useCustomerOrders, type CustomerOrder } from '@/lib/use-customer-orders'
import { CHAT_UNREAD_CUSTOMER_KEY } from '@/lib/order-chat'
import { OrderChatButton, useChatUnread } from '@/components/chat/order-chat'
import { OrderProblemCare } from '@/components/complaints/order-problem-care'
import { ReportProblemButton } from '@/components/complaints/report-problem'
import { EarnedOrderCoupons } from '@/components/earned-order-coupons'
import { isComplaintActive } from '@/lib/order-complaints'
import { cardClass } from './club-member-sections'
import { formatPrice, orderIcon } from './club-order-history'

type TrackStep = { label: string; hint: string; icon: LucideIcon; time: string }

function stepsFor(order: CustomerOrder, current: number): TrackStep[] {
  const at = (value: string | null | undefined, index: number) => (value ? formatTime(value) : index === current ? 'Teraz' : '–')
  const times = order.type === 'Dostawa'
    ? [formatTime(order.created_at), current > 1 ? '✓' : at(null, 1), at(order.ready_at, 2), at(order.out_for_delivery_at, 3), at(order.handed_off_at, 4)]
    : [formatTime(order.created_at), current > 1 ? '✓' : at(null, 1), at(order.ready_at, 2), at(order.handed_off_at, 3)]
  return trackingSteps(order.type).map((step, index) => ({ ...step, time: times[index] }))
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' }).format(new Date(value))
}

export function ClubOrderTracking({ highlight }: { highlight?: string | null }) {
  const { data: orders = [], isLoading } = useCustomerOrders()
  const [now, setNow] = useState(() => Date.now())
  const tracked = orders.filter((order) => isTrackableOrder(order, now) || isComplaintActive(order.complaint, now))
  const nextClose = tracked.reduce<number | null>((soonest, order) => {
    const endsAt = trackingEndsAt(order)
    return endsAt !== null && (soonest === null || endsAt < soonest) ? endsAt : soonest
  }, null)

  // Re-render exactly when the next finished order should drop out of live tracking.
  useEffect(() => {
    if (nextClose === null) return
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, nextClose - Date.now()) + 500)
    return () => window.clearTimeout(timer)
  }, [nextClose])
  const sectionRef = useRef<HTMLElement>(null)
  const scrolledFor = useRef<string | null>(null)
  const hasTracked = tracked.length > 0

  // The section appears only after orders load, so the browser's own #sledzenie jump can miss it.
  useEffect(() => {
    if (!highlight || !hasTracked || scrolledFor.current === highlight) return
    scrolledFor.current = highlight
    sectionRef.current?.scrollIntoView({ block: 'start' })
  }, [highlight, hasTracked])

  if (isLoading && !orders.length) return highlight ? <TrackingCardSkeleton /> : null
  if (!hasTracked) return null

  return (
    <section ref={sectionRef} id="sledzenie" aria-labelledby="tracking-title" className="scroll-mt-[calc(6rem+env(safe-area-inset-top))] sm:scroll-mt-28">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h2 id="tracking-title" className="text-base font-black tracking-tight sm:text-lg">
          {tracked.length > 1 ? 'Twoje zamówienia na żywo' : 'Twoje zamówienie na żywo'}
        </h2>
        {tracked.some((order) => isActiveOrder(order)) && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-800">
            <Radio className="size-3" aria-hidden="true" />
            Na żywo
          </span>
        )}
      </div>
      <ul className="flex flex-col gap-3">
        {tracked.map((order) => (
          <li key={`${order.number}-${order.created_at}`}>
            {isComplaintActive(order.complaint, now) ? <TrackingComplaint order={order} /> : <MemberTrackingCard order={order} />}
          </li>
        ))}
      </ul>
    </section>
  )
}

function MemberTrackingCard({ order }: { order: CustomerOrder }) {
  const { byOrder } = useChatUnread({ asCustomer: true })
  const chat = byOrder.get(order.id)
  const refresh = () => {
    void mutate(CUSTOMER_ORDERS_KEY)
    void mutate(CHAT_UNREAD_CUSTOMER_KEY)
  }
  return <TrackingCard order={order} chat={chat ? { unread: chat.unread, hasMessages: Boolean(chat.hasMessages) } : null} asCustomer onChanged={refresh} />
}

export function TrackingCardSkeleton() {
  return (
    <div aria-hidden="true" className={cn('flex flex-col gap-3 p-4', cardClass)}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 rounded-full" />
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-20" />
          </div>
        </div>
        <Skeleton className="h-4 w-16" />
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-6 w-28 rounded-full" />
        <Skeleton className="h-6 w-24 rounded-full" />
      </div>
      <div className="grid grid-cols-5 gap-2 py-2">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="flex flex-col items-center gap-1.5">
            <Skeleton className="size-8 rounded-full sm:size-10" />
            <Skeleton className="h-2.5 w-10" />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-11 w-full rounded-xl" />
        <Skeleton className="h-10 w-full rounded-xl" />
      </div>
    </div>
  )
}

const OK_ORDERS_KEY = 'yummy_tracking_ok_orders'
const OK_ORDERS_EVENT = 'yummy:tracking-ok-changed'

function readOkOrderIds(): string[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(OK_ORDERS_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

/** Persists customer confirmation that a delivered order is all good (keeps card minimized & hides pinned bar). */
export function useDeliveredAcknowledged(orderId?: string) {
  const [ok, setOkState] = useState(false)

  useEffect(() => {
    if (!orderId) {
      setOkState(false)
      return
    }
    const sync = () => setOkState(readOkOrderIds().includes(orderId))
    sync()
    window.addEventListener(OK_ORDERS_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(OK_ORDERS_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [orderId])

  const setOk = (next: boolean) => {
    if (!orderId || typeof window === 'undefined') return
    const current = readOkOrderIds().filter((id) => id !== orderId)
    const updated = next ? [...current.slice(-19), orderId] : current
    try {
      window.localStorage.setItem(OK_ORDERS_KEY, JSON.stringify(updated))
      window.dispatchEvent(new Event(OK_ORDERS_EVENT))
    } catch {}
    setOkState(next)
  }

  return { ok, setOk }
}

function PinnedOrderBarContent({
  order,
  unread = 0,
  asCustomer = false,
  onOpenOrder,
  onConfirmOk,
  onChatClosed,
}: {
  order: Pick<CustomerOrder, 'id' | 'number' | 'status' | 'type' | 'out_for_delivery_at'>
  unread?: number
  hasMessages?: boolean
  asCustomer?: boolean
  onOpenOrder: () => void
  onConfirmOk?: () => void
  onChatClosed?: () => void
}) {
  const current = trackingStepIndex(order)
  if (current < 0) return null
  const steps = trackingSteps(order.type)
  const step = steps[current]
  const finished = order.status === 'handed_off'

  return (
    <div className="pointer-events-auto flex w-full items-center gap-1.5 rounded-full border border-border/80 bg-card/95 p-1.5 pl-3 shadow-[0_10px_28px_-10px_rgba(38,24,12,0.28)] backdrop-blur-md">
      <button
        type="button"
        onClick={onOpenOrder}
        className={cn(
          'flex items-center gap-2 rounded-full text-left transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
          finished && unread === 0 ? 'shrink-0' : 'min-w-0 flex-1',
        )}
      >
        <span className="relative flex size-2.5 shrink-0" aria-hidden="true">
          {!finished && <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />}
          <span className="relative inline-flex size-2.5 rounded-full bg-emerald-500" />
        </span>
        <span className="flex min-w-0 items-baseline gap-1.5 text-xs font-extrabold text-foreground sm:text-sm">
          <span className="shrink-0 tabular-nums">{formatOrderNumber(order.number)}</span>
          {(!finished || unread > 0) && (
            <>
              <span className="shrink-0 text-muted-foreground">·</span>
              <span className="truncate text-emerald-700">{step?.label ?? 'Aktywne'}</span>
            </>
          )}
        </span>
      </button>

      {finished && unread === 0 ? (
        <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
          <ReportProblemButton
            orderId={order.id}
            number={order.number}
            guest={!asCustomer}
            asCustomer={asCustomer}
            label={
              <>
                Zgłoś problem
                <span className="hidden min-[360px]:inline"> z zamówieniem</span>
              </>
            }
            iconClassName="size-3.5 shrink-0 text-primary"
            onReported={onChatClosed}
            onChatClosed={onChatClosed}
            className="h-8 min-h-0 min-w-0 rounded-full border-border bg-muted/40 px-2.5 text-xs font-bold"
          />
          {onConfirmOk && (
            <button
              type="button"
              onClick={onConfirmOk}
              aria-label="Zamknij pasek zamówienia"
              title="Ukryj pasek"
              className="grid size-8 shrink-0 place-items-center rounded-full border border-border bg-muted/60 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      ) : (
        <div className="flex shrink-0 items-center gap-1.5">
          <OrderChatButton
            orderId={order.id}
            unread={unread}
            label="Czat"
            asCustomer={asCustomer}
            onClosed={onChatClosed}
            className="h-8 min-h-0 shrink-0 rounded-full border-0 bg-ink px-3 text-xs font-bold text-ink-foreground hover:bg-ink/90 focus-visible:ring-ink"
          />
          {finished && onConfirmOk && (
            <button
              type="button"
              onClick={onConfirmOk}
              aria-label="Zamknij pasek zamówienia"
              title="Ukryj pasek"
              className="grid size-8 shrink-0 place-items-center rounded-full border border-border bg-muted/60 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** Shared live status pill pinned near the top when the full card is scrolled out of view. */
export function PinnedOrderBar({
  order,
  unread = 0,
  hasMessages = false,
  asCustomer = false,
  topOffsetClass = 'top-[max(0.75rem,env(safe-area-inset-top))]',
  defaultTopPx = 64,
  obstacleSelector = '[data-menu-category-bar], [data-club-saldo-bar]',
  onOpenOrder,
  onConfirmOk,
  onChatClosed,
}: {
  order: Pick<CustomerOrder, 'id' | 'number' | 'status' | 'type' | 'out_for_delivery_at'>
  unread?: number
  hasMessages?: boolean
  asCustomer?: boolean
  topOffsetClass?: string
  defaultTopPx?: number
  obstacleSelector?: string
  onOpenOrder: () => void
  onConfirmOk?: () => void
  onChatClosed?: () => void
}) {
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null)
  const clearanceTop = useStickyBarTop(obstacleSelector, Boolean(portalTarget), defaultTopPx)
  useEffect(() => setPortalTarget(document.body), [])
  if (!portalTarget) return null
  if (trackingStepIndex(order) < 0) return null

  return createPortal(
    <div
      style={clearanceTop !== null ? { top: `${clearanceTop}px` } : undefined}
      className={cn(
        'pointer-events-none fixed inset-x-3 z-[25] mx-auto flex max-w-xl justify-center transition-[top] duration-200 ease-out animate-in fade-in slide-in-from-top-2 motion-reduce:animate-none motion-reduce:transition-none',
        topOffsetClass,
      )}
    >
      <PinnedOrderBarContent
        order={order}
        unread={unread}
        hasMessages={hasMessages}
        asCustomer={asCustomer}
        onOpenOrder={onOpenOrder}
        onConfirmOk={onConfirmOk}
        onChatClosed={onChatClosed}
      />
    </div>,
    portalTarget,
  )
}

/** Shifts the pinned order bar cleanly below any sticky header bar (Menu categories or Club Stars balance). */
function useStickyBarTop(selector: string, enabled: boolean, defaultTopPx: number) {
  const [topPx, setTopPx] = useState<number | null>(null)
  useEffect(() => {
    if (!enabled) {
      setTopPx(null)
      return
    }
    const update = () => {
      const elements = document.querySelectorAll<HTMLElement>(selector)
      let next: number | null = null
      for (const el of elements) {
        const rect = el.getBoundingClientRect()
        if (rect.height <= 0) continue
        const stickyTop = Number.parseFloat(getComputedStyle(el).top) || 0
        if (rect.top <= Math.max(defaultTopPx, stickyTop) + 52 && rect.bottom > stickyTop) {
          const under = Math.round(stickyTop + rect.height + 8)
          if (next === null || under > next) next = under
        }
      }
      setTopPx(next)
    }
    update()
    const scroller = document.getElementById('club-scroll')
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update, { passive: true })
    scroller?.addEventListener('scroll', update, { passive: true })
    let raf = 0
    const scheduleUpdate = () => {
      if (raf) return
      raf = window.requestAnimationFrame(() => {
        raf = 0
        update()
      })
    }
    const observer = new MutationObserver(scheduleUpdate)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      scroller?.removeEventListener('scroll', update)
      observer.disconnect()
      if (raf) window.cancelAnimationFrame(raf)
    }
  }, [selector, enabled, defaultTopPx])
  return topPx
}

/** Observes whether the inline tracking card scrolled above the viewport. */
export function useTrackingCardHidden(targetId: string, active: boolean) {
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    if (!active) {
      setHidden(false)
      return
    }

    let observed: HTMLElement | null = null
    let observer: IntersectionObserver | null = null

    const check = () => {
      if (!observed) {
        setHidden(false)
        return
      }
      const rect = observed.getBoundingClientRect()
      setHidden(rect.height > 0 && rect.bottom < 104)
    }

    const syncTarget = () => {
      const next = document.getElementById(targetId)
      if (next === observed) return
      observer?.disconnect()
      observer = null
      observed = next
      if (!observed) {
        setHidden(false)
        return
      }
      observer = new IntersectionObserver(
        ([entry]) => setHidden(!entry.isIntersecting && entry.boundingClientRect.top < 104),
        { rootMargin: '-104px 0px 0px 0px' },
      )
      observer.observe(observed)
      check()
    }

    syncTarget()
    // Tab transitions render a skeleton briefly before #sledzenie mounts, so watch for its arrival.
    const mutationObserver = new MutationObserver(syncTarget)
    mutationObserver.observe(document.body, { childList: true, subtree: true })

    const scroller = document.getElementById('club-scroll')
    window.addEventListener('scroll', check, { passive: true })
    scroller?.addEventListener('scroll', check, { passive: true })
    return () => {
      mutationObserver.disconnect()
      observer?.disconnect()
      window.removeEventListener('scroll', check)
      scroller?.removeEventListener('scroll', check)
    }
  }, [targetId, active])
  return hidden
}

export function ClubPinnedOrderBar({ activeTab, onShowHome }: { activeTab: string; onShowHome: () => void }) {
  const { data: orders = [] } = useCustomerOrders()
  const { byOrder } = useChatUnread({ asCustomer: true })
  const [now, setNow] = useState(() => Date.now())
  const tracked = orders.filter((order) => isTrackableOrder(order, now) || isComplaintActive(order.complaint, now))
  const primary = tracked[0]
  const chatSummary = primary ? byOrder.get(primary.id) : undefined
  const unread = chatSummary?.unread ?? 0
  const hasMessages = Boolean(chatSummary?.hasMessages)
  const { ok: deliveredOk, setOk: setDeliveredOk } = useDeliveredAcknowledged(primary?.id)
  const suppressedByOk = Boolean(primary && primary.status === 'handed_off' && deliveredOk && unread === 0)
  const active = Boolean(primary && !isComplaintActive(primary.complaint, now) && !suppressedByOk)
  const scrolledPast = useTrackingCardHidden('sledzenie', active && activeTab === 'home')
  const visible = Boolean(active && (activeTab !== 'home' || scrolledPast))
  const obstacleTop = useStickyBarTop('[data-menu-category-bar], [data-club-saldo-bar]', visible && activeTab !== 'home', 104)

  const nextClose = tracked.reduce<number | null>((soonest, order) => {
    const endsAt = trackingEndsAt(order)
    return endsAt !== null && (soonest === null || endsAt < soonest) ? endsAt : soonest
  }, null)

  useEffect(() => {
    if (nextClose === null) return
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, nextClose - Date.now()) + 500)
    return () => window.clearTimeout(timer)
  }, [nextClose])

  if (!visible || !primary) return null

  const floatingHome = activeTab === 'home'

  // Sticky inside #club-tab-content: on other tabs it sits cleanly below ClubPageHeader (never over Cart),
  // and slides right beneath MenuCategoryBar / Twoja karta Stars when they pin at the top.
  return (
    <div
      style={obstacleTop !== null ? { top: `${obstacleTop}px` } : undefined}
      className={cn(
        'sticky top-[calc(6rem+env(safe-area-inset-top))] z-[25] mx-auto w-full max-w-xl transition-[top] duration-200 ease-out motion-reduce:transition-none sm:top-[calc(6.5rem+env(safe-area-inset-top))]',
        floatingHome ? 'pointer-events-none h-0 overflow-visible' : 'mb-4',
      )}
    >
      <div className="animate-in fade-in slide-in-from-top-2 duration-200 motion-reduce:animate-none">
        <PinnedOrderBarContent
          order={primary}
          unread={unread}
          hasMessages={hasMessages}
          asCustomer
          onOpenOrder={onShowHome}
          onConfirmOk={() => setDeliveredOk(true)}
          onChatClosed={() => {
            void mutate(CUSTOMER_ORDERS_KEY)
            void mutate(CHAT_UNREAD_CUSTOMER_KEY)
          }}
        />
      </div>
    </div>
  )
}

/** Live order card shared by Yummy Club members and guests; guests pass their chat state from the guest orders API. */
export function TrackingCard({ order, chat, guest = false, asCustomer = false, onChanged }: {
  order: CustomerOrder
  chat: { unread: number; hasMessages?: boolean } | null
  guest?: boolean
  asCustomer?: boolean
  onChanged: () => void
}) {
  const [detailsOpen, setDetailsOpen] = useState(false)
  const { ok: deliveredOk, setOk: setDeliveredOk } = useDeliveredAcknowledged(order.id)
  const Icon = orderIcon(order.type)
  const current = trackingStepIndex(order)
  const steps = stepsFor(order, current)
  const cancelled = order.status === 'cancelled'
  const finished = order.status === 'handed_off'
  const closesAt = trackingEndsAt(order)
  const paymentLabel = customerPaymentLabel(order)
  const hasCoupons = Boolean(order.earned_coupons?.length)
  const hasChatActivity = Boolean(chat && (chat.unread > 0 || chat.hasMessages))

  if (finished && deliveredOk) {
    return (
      <article className={cn('px-3.5 py-3 sm:px-4', cardClass)} aria-label={`Zamówienie ${formatOrderNumber(order.number)}`}>
        <div className="flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-700">
            <Check className="size-[18px]" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-extrabold">{formatOrderNumber(order.number)} · {order.type === 'Dostawa' ? 'Dostarczone' : 'Odebrane'}</p>
            <p className="truncate text-[11px] text-muted-foreground">Wszystko w porządku - smacznego!</p>
          </div>
          {hasChatActivity && chat ? (
            <OrderChatButton
              orderId={order.id}
              unread={chat.unread}
              label="Czat"
              className="h-9 min-h-0 shrink-0 rounded-full border-0 bg-ink px-3 text-xs font-bold text-ink-foreground hover:bg-ink/90 focus-visible:ring-ink"
              asCustomer={asCustomer}
              onClosed={onChanged}
            />
          ) : null}
          <button
            type="button"
            onClick={() => setDeliveredOk(false)}
            className="inline-flex h-9 shrink-0 items-center justify-center rounded-full border border-border bg-muted/50 px-3 text-xs font-bold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Rozwiń
          </button>
        </div>
      </article>
    )
  }

  const DeliveryHeroIcon = order.type === 'Dostawa' ? Bike : PackageCheck

  return (
    <article className={cn('overflow-hidden', cardClass)} aria-label={`Zamówienie ${formatOrderNumber(order.number)}`}>
      <header className="flex items-center gap-3 border-b border-border/60 px-3.5 py-3 sm:px-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
          <Icon className="size-[18px]" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-extrabold">{formatOrderNumber(order.number)} · {order.type}</p>
          <p className="truncate text-[11px] text-muted-foreground">Złożone {formatTime(order.created_at)}</p>
        </div>
        <p className={cn('shrink-0 text-sm font-extrabold tabular-nums', cancelled && 'text-muted-foreground line-through')}>{formatPrice(order.total)}</p>
        {finished && (
          <button
            type="button"
            onClick={() => setDeliveredOk(true)}
            aria-label="Zwiń kartę zamówienia"
            title="Wszystko w porządku - zwiń"
            className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </header>

      {!finished && (
        <dl className="flex flex-wrap gap-2 border-b border-border/60 px-3.5 py-2.5 sm:px-4">
          <div className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs', order.scheduled_for ? 'bg-[#fff1e3] text-[#9a4a06]' : 'bg-muted text-muted-foreground')}>
            <Clock className="size-3.5" aria-hidden="true" />
            <dt className="sr-only">Termin</dt>
            <dd className="font-bold">{order.scheduled_for ? `Na godzinę: ${formatScheduledFor(order.scheduled_for)}` : 'Jak najszybciej'}</dd>
          </div>
          {paymentLabel ? (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
              {order.preferred_payment === 'card' && !order.payment_method ? <CreditCard className="size-3.5" aria-hidden="true" /> : <Banknote className="size-3.5" aria-hidden="true" />}
              <dt className="sr-only">Płatność</dt>
              <dd className="font-bold text-foreground">{paymentLabel}</dd>
            </div>
          ) : null}
        </dl>
      )}

      <div className="px-3.5 py-4 sm:px-4">
        {cancelled ? (
          <CancelledNotice order={order} />
        ) : finished ? (
          <div className="flex flex-col items-center text-center">
            <div className="relative mb-3 grid size-16 place-items-center">
              <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/25 [animation-duration:2.6s] motion-reduce:hidden" aria-hidden="true" />
              <span className="relative grid size-16 place-items-center rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70">
                <DeliveryHeroIcon className="size-7" aria-hidden="true" />
              </span>
              <span className="absolute -bottom-0.5 -right-0.5 grid size-6 place-items-center rounded-full bg-emerald-500 text-white ring-2 ring-card" aria-hidden="true">
                <Check className="size-3.5" strokeWidth={3} />
              </span>
            </div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">
              {order.type === 'Dostawa' ? 'Dostarczone!' : 'Odebrane!'}
            </p>
            <h3 className="mt-0.5 text-lg font-black tracking-tight text-foreground sm:text-xl">
              Życzymy smacznego!
            </h3>
            <p className="mt-1 max-w-xs text-pretty text-xs leading-relaxed text-muted-foreground">
              Jeśli wszystko smakowało, zostaw nam krótką opinię w Google - bardzo nam to pomaga.
            </p>
            {closesAt ? (
              <p className="mt-1.5 text-[11px] text-muted-foreground/80">
                Okienko zamknie się automatycznie o {formatTime(new Date(closesAt).toISOString())}.
              </p>
            ) : null}
          </div>
        ) : (
          <>
            <ol className={cn('grid', steps.length === 5 ? 'grid-cols-5' : 'grid-cols-4')} aria-label="Etapy realizacji">
              {steps.map((step, index) => {
                const state = index < current ? 'done' : index === current ? 'active' : 'todo'
                const StepIcon = step.icon
                return (
                  <li key={step.label} aria-current={state === 'active' ? 'step' : undefined} className="relative flex min-w-0 flex-col items-center text-center">
                    {index > 0 && (
                      <span
                        aria-hidden="true"
                        className={cn('absolute right-1/2 top-4 z-0 h-0.5 w-full -translate-y-1/2 sm:top-5', state === 'todo' ? 'bg-border' : 'bg-emerald-500')}
                      />
                    )}
                    <span
                      className={cn(
                        'relative z-10 grid size-8 place-items-center rounded-full ring-4 ring-card transition-colors sm:size-10',
                        state === 'done' && 'bg-emerald-500 text-white',
                        state === 'active' && 'bg-[#f28a24] text-white',
                        state === 'todo' && 'bg-[#f1ece7] text-muted-foreground',
                      )}
                    >
                      <StepIcon className="size-4 sm:size-5" aria-hidden="true" />
                    </span>
                    <span className={cn('mt-2 text-[10px] font-semibold leading-tight sm:text-sm', state === 'active' && 'text-[#e87512]', state === 'todo' && 'text-muted-foreground')}>
                      {step.label}
                    </span>
                    <span className="mt-0.5 text-[10px] tabular-nums text-muted-foreground sm:text-xs">{step.time}</span>
                  </li>
                )
              })}
            </ol>
            <p role="status" aria-live="polite" className="mt-3.5 rounded-[1.25rem] bg-[#f8f4ef] px-3 py-2 text-xs font-semibold leading-relaxed ring-1 ring-[#eee4dc]">
              {steps[current].hint}
            </p>
          </>
        )}

        {hasCoupons && <EarnedOrderCoupons coupons={order.earned_coupons} orderStatus={order.status} guest={guest} className="mt-3.5" />}

        {finished ? (
          <div className="mt-4 flex flex-col gap-2">
            <a
              href={RESTAURANT.mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-ink px-4 text-sm font-extrabold text-ink-foreground shadow-sm transition-colors hover:bg-ink/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 active:scale-[0.99]"
            >
              <Star className="size-4 fill-[#f5b936] text-[#f5b936]" aria-hidden="true" />
              <span>Wystaw opinię w Google</span>
              <ExternalLink className="size-3.5 opacity-65" aria-hidden="true" />
            </a>
            {hasChatActivity && chat ? (
              <OrderChatButton
                orderId={order.id}
                unread={chat.unread}
                label="Czat z lokalem"
                className="w-full rounded-full border-border bg-card text-sm font-bold text-foreground hover:bg-muted"
                asCustomer={asCustomer}
                onClosed={onChanged}
              />
            ) : null}
            <OrderProblemCare
              order={order}
              guest={guest}
              asCustomer={asCustomer}
              unread={hasChatActivity ? 0 : (chat?.unread ?? 0)}
              onChanged={onChanged}
              className="w-full"
            />
            <button
              type="button"
              onClick={() => setDetailsOpen((open) => !open)}
              aria-expanded={detailsOpen}
              className="mt-0.5 inline-flex items-center justify-center gap-1 py-1 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>{detailsOpen ? 'Ukryj szczegóły zamówienia' : 'Zobacz szczegóły zamówienia'}</span>
              <ChevronDown className={cn('size-3.5 transition-transform', detailsOpen && 'rotate-180')} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="mt-3 flex flex-col gap-2">
            {chat ? (
              <OrderChatButton
                orderId={order.id}
                unread={chat.unread}
                label="Napisz do nas"
                className="w-full border-0 bg-ink text-ink-foreground shadow-sm hover:bg-ink/90 focus-visible:ring-ink"
                asCustomer={asCustomer}
                onClosed={onChanged}
              />
            ) : null}
            <button
              type="button"
              onClick={() => setDetailsOpen((open) => !open)}
              aria-expanded={detailsOpen}
              className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-muted/40 px-3.5 text-xs font-bold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>{detailsOpen ? 'Ukryj szczegóły' : 'Szczegóły zamówienia'}</span>
              <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', detailsOpen && 'rotate-180')} aria-hidden="true" />
            </button>
          </div>
        )}

        {detailsOpen && (
          <div className="mt-3 border-t border-border/60 pt-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Co zamówiono</h3>
            <ul className="mt-1.5 flex flex-col divide-y divide-border/60">
              {order.items.map((item, index) => {
                const setChild = Boolean(item.set && item.label && item.unitPrice === 0)
                const leadComponent = Boolean(item.setTitle && item.label && (item.unitPrice ?? 0) > 0)
                return (
                  <li key={`${item.name}-${index}`} className={cn('flex flex-col gap-1', setChild ? 'py-1.5 pl-4' : 'py-2')}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className={cn('leading-snug', setChild ? 'text-xs font-medium text-muted-foreground' : 'text-[13px] font-bold')}>
                          <span className={cn('tabular-nums', setChild ? 'text-muted-foreground' : 'text-primary')}>{item.quantity}×</span> {setChild ? item.label : item.name}
                        </p>
                        {item.options ? <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{item.options}</p> : null}
                      </div>
                      {setChild ? (
                        <p className="shrink-0 text-xs font-medium text-muted-foreground">-</p>
                      ) : item.unitPrice !== null ? (
                        <p className="shrink-0 text-[13px] font-semibold tabular-nums">{formatPrice(item.unitPrice * item.quantity)}</p>
                      ) : null}
                    </div>
                    {leadComponent && (
                      <div className="flex items-start justify-between gap-3 pl-4">
                        <p className="min-w-0 text-xs font-medium leading-snug text-muted-foreground">
                          <span className="tabular-nums">{item.quantity}×</span> {item.label}
                        </p>
                        <p className="shrink-0 text-xs font-medium text-muted-foreground">-</p>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
            <dl className="mt-2.5 flex flex-col gap-1 border-t border-dashed border-border/80 pt-2.5 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Wartość produktów</dt>
                <dd className="tabular-nums">
                  {formatPrice(order.subtotal > 0 ? order.subtotal : order.items.reduce((sum, item) => sum + (item.unitPrice ?? 0) * item.quantity, 0))}
                </dd>
              </div>
              {order.discount > 0 ? (
                <div className="flex justify-between gap-3 font-semibold text-emerald-700">
                  <dt>Rabat</dt>
                  <dd className="tabular-nums">-{formatPrice(order.discount)}</dd>
                </div>
              ) : null}
              {order.delivery_fee > 0 ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Dostawa</dt>
                  <dd className="tabular-nums">{formatPrice(order.delivery_fee)}</dd>
                </div>
              ) : null}
              <div className="mt-0.5 flex justify-between gap-3 text-sm font-extrabold text-foreground">
                <dt>Razem</dt>
                <dd className={cn('tabular-nums', cancelled && 'text-muted-foreground line-through')}>{formatPrice(order.total)}</dd>
              </div>
              {paymentLabel ? (
                <div className="flex justify-between gap-3 text-[11px] text-muted-foreground">
                  <dt>Płatność</dt>
                  <dd>{paymentLabel}</dd>
                </div>
              ) : null}
            </dl>
            {order.note ? <p className="mt-2 rounded-xl bg-muted/60 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground"><span className="font-bold text-foreground">Uwagi: </span>{order.note}</p> : null}
            {!guest && canCustomerCancel(order) ? <CustomerCancelButton order={order} /> : null}
          </div>
        )}
      </div>
    </article>
  )
}

/** Once a problem is reported the full tracker shrinks to the report status with its chat. */
function TrackingComplaint({ order }: { order: CustomerOrder }) {
  const { byOrder } = useChatUnread({ asCustomer: true })
  return <OrderProblemCare order={order} unread={byOrder.get(order.id)?.unread ?? 0} onChanged={() => void mutate(CUSTOMER_ORDERS_KEY)} />
}

const canCustomerCancel = (order: CustomerOrder) =>
  (order.status === 'new' || order.status === 'preparing') && !order.paid_at && !order.payment_method

function CancelledNotice({ order }: { order: CustomerOrder }) {
  const byCustomer = order.cancelled_by === 'customer'
  const reason = !byCustomer && order.cancel_reason ? order.cancel_reason : null
  return (
    <div role="status" className={cn('rounded-xl px-3 py-2.5 text-xs leading-relaxed', byCustomer ? 'bg-muted text-muted-foreground' : 'bg-red-50 text-red-900 ring-1 ring-inset ring-red-100')}>
      <p className="flex items-center gap-1.5 font-bold"><XCircle className="size-4 shrink-0" aria-hidden="true" />{byCustomer ? 'Anulowałeś to zamówienie' : 'Lokal odrzucił zamówienie'}</p>
      {reason ? <p className="mt-1"><span className="font-semibold">Powód:</span> {reason}</p> : null}
      <p className={cn('mt-1', !byCustomer && 'text-red-900/75')}>{byCustomer ? 'Nic nie zostało pobrane.' : 'Przepraszamy. W razie pytań zadzwoń do lokalu.'}</p>
    </div>
  )
}

function CustomerCancelButton({ order }: { order: CustomerOrder }) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const confirm = async () => {
    setPending(true)
    setError(null)
    const { error: rpcError } = await createClient().rpc('customer_cancel_order', { p_number: String(order.number) })
    setPending(false)
    if (rpcError) {
      setError(rpcError.message || 'Nie udało się anulować zamówienia.')
      return
    }
    setOpen(false)
    void mutate(CUSTOMER_ORDERS_KEY)
  }

  return (
    <>
      <Button type="button" variant="ghost" size="sm" className="mt-3 w-full text-muted-foreground hover:bg-red-50 hover:text-red-700" onClick={() => { setError(null); setOpen(true) }}>
        Anuluj zamówienie
      </Button>
      <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Czy na pewno chcesz anulować zamówienie?</DialogTitle>
            <DialogDescription>
              Zamówienie {formatOrderNumber(order.number)} zostanie anulowane, a lokal dostanie od razu informację. {order.status === 'preparing' ? 'Kuchnia mogła już zacząć przygotowanie.' : ''}
            </DialogDescription>
          </DialogHeader>
          {error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-800">{error}</p> : null}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>Nie, zostaw</Button>
            <Button type="button" variant="destructive" disabled={pending} onClick={() => void confirm()}>{pending ? 'Anulowanie…' : 'Tak, anuluj'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
