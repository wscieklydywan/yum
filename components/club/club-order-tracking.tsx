'use client'

import { useEffect, useRef, useState } from 'react'
import { Banknote, Clock, CreditCard, Radio, XCircle, type LucideIcon } from 'lucide-react'
import { mutate } from 'swr'
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { trackingStepIndex, trackingSteps } from '@/lib/customer-tracking-steps'
import { CUSTOMER_ORDERS_KEY, customerPaymentLabel, formatScheduledFor, isActiveOrder, isTrackableOrder, trackingEndsAt, useCustomerOrders, type CustomerOrder } from '@/lib/use-customer-orders'
import { OrderChatButton, useChatUnread } from '@/components/chat/order-chat'
import { OrderProblemCare } from '@/components/complaints/order-problem-care'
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
  const { data: orders = [] } = useCustomerOrders()
  const [now, setNow] = useState(() => Date.now())
  const tracked = orders.filter((order) => isTrackableOrder(order, now) || isComplaintActive(order.complaint, now) || (highlight && String(order.number) === highlight && order.status === 'cancelled'))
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

  if (!hasTracked) return null

  return (
    <section ref={sectionRef} id="sledzenie" aria-labelledby="tracking-title" className="scroll-mt-20">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h2 id="tracking-title" className="text-base font-black tracking-tight sm:text-lg">
          {tracked.length > 1 ? 'Twoje zamówienia na żywo' : 'Twoje zamówienie na żywo'}
        </h2>
        {tracked.some((order) => isActiveOrder(order, now)) && (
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
  const { byOrder } = useChatUnread()
  const chat = byOrder.get(order.id)
  return <TrackingCard order={order} chat={chat ? { unread: chat.unread } : null} onChanged={() => void mutate(CUSTOMER_ORDERS_KEY)} />
}

/** Live order card shared by Yummy Club members and guests; guests pass their chat state from the guest orders API. */
export function TrackingCard({ order, chat, guest = false, onChanged }: {
  order: CustomerOrder
  chat: { unread: number } | null
  guest?: boolean
  onChanged: () => void
}) {
  const Icon = orderIcon(order.type)
  const current = trackingStepIndex(order)
  const steps = stepsFor(order, current)
  const cancelled = order.status === 'cancelled'
  const finished = order.status === 'handed_off'
  const closesAt = trackingEndsAt(order)
  const paymentLabel = customerPaymentLabel(order)

  return (
    <article className={cn('overflow-hidden', cardClass)} aria-label={`Zamówienie #${order.number}`}>
      <header className="flex items-center gap-3 border-b border-border/60 px-3.5 py-3 sm:px-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
          <Icon className="size-[18px]" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-extrabold">#{order.number} · {order.type}</p>
          <p className="truncate text-[11px] text-muted-foreground">Złożone {formatTime(order.created_at)}</p>
        </div>
        <p className={cn('shrink-0 text-sm font-extrabold tabular-nums', cancelled && 'text-muted-foreground line-through')}>{formatPrice(order.total)}</p>
      </header>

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

      <div className="px-3.5 py-3.5 sm:px-4">
        {cancelled ? (
          <CancelledNotice order={order} />
        ) : (
          <>
            <ol className={cn('grid', steps.length === 5 ? 'grid-cols-5' : 'grid-cols-4')} aria-label="Etapy realizacji">
              {steps.map((step, index) => {
                const state = index < current || (finished && index === current) ? 'done' : index === current ? 'active' : 'todo'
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
            <p role="status" aria-live="polite" className="mt-4 rounded-[1.25rem] bg-[#f8f4ef] px-3 py-2.5 text-xs font-semibold leading-relaxed ring-1 ring-[#eee4dc]">
              {steps[current].hint}
              {finished && closesAt ? <span className="mt-0.5 block font-normal text-muted-foreground">Śledzenie zamknie się automatycznie o {formatTime(new Date(closesAt).toISOString())}.</span> : null}
            </p>
          </>
        )}

        <h3 className="mt-4 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Co zamówiono</h3>
        <ul className="mt-1.5 flex flex-col divide-y divide-border/60">
          {order.items.map((item, index) => (
            <li key={`${item.name}-${index}`} className="flex items-start justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="text-[13px] font-bold leading-snug"><span className="tabular-nums text-primary">{item.quantity}×</span> {item.name}</p>
                {item.options ? <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{item.options}</p> : null}
              </div>
              {item.unitPrice !== null ? <p className="shrink-0 text-[13px] font-semibold tabular-nums">{formatPrice(item.unitPrice * item.quantity)}</p> : null}
            </li>
          ))}
        </ul>
        {order.note ? <p className="mt-2 rounded-xl bg-muted/60 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground"><span className="font-bold text-foreground">Uwagi: </span>{order.note}</p> : null}
        <EarnedOrderCoupons coupons={order.earned_coupons} orderStatus={order.status} guest={guest} className="mt-3" />
        {!guest && canCustomerCancel(order) ? <CustomerCancelButton order={order} /> : null}
        {finished ? <OrderProblemCare order={order} guest={guest} onChanged={onChanged} className="mt-3 w-full" /> : null}
        {chat ? <OrderChatButton orderId={order.id} unread={chat.unread} label="Napisz do nas" className="mt-3 w-full" onClosed={onChanged} /> : null}
      </div>
    </article>
  )
}

/** Once a problem is reported the full tracker shrinks to the report status with its chat. */
function TrackingComplaint({ order }: { order: CustomerOrder }) {
  const { byOrder } = useChatUnread()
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
              Zamówienie #{order.number} zostanie anulowane, a lokal dostanie od razu informację. {order.status === 'preparing' ? 'Kuchnia mogła już zacząć przygotowanie.' : ''}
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
