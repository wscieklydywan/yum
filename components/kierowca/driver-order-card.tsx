'use client'

import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Banknote, Bike, CalendarClock, Check, ChefHat, ChevronDown, CreditCard, Hourglass, MapPin, Navigation, Phone, RotateCcw, StickyNote, Undo2, UserX, X } from 'lucide-react'
import { formatPrice } from '@/lib/menu'
import { formatPhone, phoneHref } from '@/lib/phone'
import { cn } from '@/lib/utils'
import { OrderChatButton, useChatUnread } from '@/components/chat/order-chat'
import {
  displayCustomerName,
  isBillingOnly,
  isOrderPaid,
  isPaidOnline,
  splitOrderNote,
  type KitchenOrder,
} from '@/components/warsztat/order-data'
import { CustomerKindBadge } from '@/components/warsztat/customer-kind-badge'
import { formatCountdown, scheduledLabel } from '@/components/warsztat/scheduled-countdown'
import { useNow } from '@/components/warsztat/use-now'

const SOON_SECONDS = 15 * 60

const btn = {
  base: 'inline-flex items-center justify-center gap-2 rounded-xl text-sm font-medium transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/20',
  primary: 'bg-zinc-900 text-white hover:bg-zinc-800',
  success: 'bg-emerald-600 text-white hover:bg-emerald-700',
  secondary: 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200/80',
  outline: 'border border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-50',
  ghost: 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800',
}

const clock = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' }) : null)

function minutesSince(iso: string | undefined, now: number | null) {
  if (!iso || now === null) return 0
  const parsed = Date.parse(iso)
  return Number.isFinite(parsed) ? Math.max(0, Math.floor((now - parsed) / 60000)) : 0
}

const sourceBadgeLabel = (source?: KitchenOrder['source']) =>
  source === 'glovo' ? 'Glovo' : source === 'pyszne' ? 'Pyszne.pl' : null

function plural(n: number, one: string, few: string, many: string) {
  return n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many
}

type Payment = { collect: boolean; title: string; detail: string; method?: string }

/** The driver always sees the order total - a printed receipt means the bar billed it, not that the customer paid. */
function paymentInfo(order: KitchenOrder): Payment {
  const method = order.receiptPaymentMethod ?? order.paymentMethod ?? order.preferredPayment
  if (isPaidOnline(order)) return { collect: false, title: 'Opłacone online', detail: 'Nic nie pobierasz', method }
  if (method === 'transfer') return { collect: false, title: 'Opłacone przelewem / BLIK', detail: 'Nic nie pobierasz', method }
  const how = method === 'card' ? 'kartą (terminal)' : 'gotówką'
  return {
    collect: true,
    title: `Pobierz ${how}`,
    detail: isOrderPaid(order) ? 'Paragon wydrukowany na barze' : 'Paragon jeszcze niewydrukowany',
    method,
  }
}

function PaymentLine({ order }: { order: KitchenOrder }) {
  const payment = paymentInfo(order)
  const Icon = !payment.collect ? Check : payment.method === 'card' ? CreditCard : Banknote
  return (
    <div className={cn('flex items-center gap-3 rounded-xl px-3 py-2.5', payment.collect ? 'bg-amber-50/70' : 'bg-zinc-50')}>
      <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', payment.collect ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100/70 text-emerald-700')}>
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 leading-tight">
        <p className={cn('text-[13px] font-medium', payment.collect ? 'text-amber-900' : 'text-zinc-700')}>{payment.title}</p>
        <p className={cn('mt-0.5 text-[11.5px]', payment.collect && !isOrderPaid(order) ? 'text-amber-700' : 'text-zinc-500')}>{payment.detail}</p>
      </div>
      <span className={cn('shrink-0 text-[15px] font-semibold tabular-nums', payment.collect ? 'text-zinc-900' : 'text-zinc-400')}>
        {formatPrice(order.total ?? 0)}
      </span>
    </div>
  )
}

function DriverChat({ orderId }: { orderId: string }) {
  const { byOrder } = useChatUnread({ staff: true })
  const unread = byOrder.get(orderId)?.unread ?? 0
  return (
    <OrderChatButton
      orderId={orderId}
      unread={unread}
      label="Czat"
      theme="driver"
      className="h-10 min-h-0 w-full rounded-xl border-0 bg-zinc-100 px-3 text-[13px] font-medium text-zinc-800 hover:bg-zinc-200/80"
    />
  )
}

function OrderContents({ order }: { order: KitchenOrder }) {
  const [open, setOpen] = useState(false)
  const items = order.items.filter((item) => !item.cancelled && !isBillingOnly(item))
  if (!items.length) return null
  const count = items.reduce((sum, item) => sum + item.quantity, 0)
  return (
    <div className="rounded-xl border border-zinc-100">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex h-9 w-full items-center gap-1.5 px-3 text-xs text-zinc-500 hover:text-zinc-800"
      >
        Zawartość · {count} {plural(count, 'pozycja', 'pozycje', 'pozycji')}
        <ChevronDown className={cn('ml-auto size-3.5 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && (
        <ul className="flex flex-col gap-1.5 px-3 pb-3 text-[13px]">
          {items.map((item, index) => (
            <li key={item.id ?? `${item.name}-${index}`} className="flex gap-2 leading-snug">
              <span className="w-6 shrink-0 tabular-nums text-zinc-400">{item.quantity}×</span>
              <span className="min-w-0 flex-1 text-zinc-800">
                {item.name}
                {item.options && <span className="block text-[11.5px] text-zinc-400">{item.options}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function scheduledState(scheduledFor: string | undefined, now: number | null) {
  if (!scheduledFor) return null
  const target = Date.parse(scheduledFor)
  if (!Number.isFinite(target)) return null
  const label = scheduledLabel(scheduledFor, now)
  const seconds = now !== null ? Math.round((target - now) / 1000) : null
  const state = seconds === null ? 'upcoming' : seconds < 0 ? 'late' : seconds <= SOON_SECONDS ? 'soon' : 'upcoming'
  const countdown = seconds === null ? null : seconds < 0 ? `po czasie ${formatCountdown(-seconds)}` : `za ${formatCountdown(seconds)}`
  const tone = {
    upcoming: 'bg-emerald-600 text-white',
    soon: 'bg-amber-500 text-white',
    late: 'bg-red-600 text-white',
  }[state]
  return { state, label, countdown, tone }
}

function ScheduledPill({ scheduledFor }: { scheduledFor: string }) {
  const now = useNow()
  const scheduled = scheduledState(scheduledFor, now)
  if (!scheduled) return null
  return (
    <span
      role="timer"
      aria-label={`Zamówienie na godzinę ${scheduled.label}${scheduled.countdown ? `, ${scheduled.countdown}` : ''}`}
      className={cn('inline-flex h-6 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-bold tabular-nums', scheduled.tone)}
    >
      <CalendarClock className="size-3.5 shrink-0" aria-hidden="true" />
      <span>Na {scheduled.label}</span>
      {scheduled.countdown && (
        <span className={cn('font-mono text-[11px] opacity-90', scheduled.state === 'late' && 'animate-pulse')}>
          · {scheduled.countdown}
        </span>
      )}
    </span>
  )
}

function NoteBox({ note }: { note: string }) {
  return (
    <p className="flex items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50/60 px-3 py-2 text-[13px] leading-snug text-amber-950">
      <StickyNote className="mt-0.5 size-3.5 shrink-0 text-amber-700/80" aria-hidden="true" />
      <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
        <span className="font-semibold">Uwagi: </span>
        {note}
      </span>
    </p>
  )
}

function CustomerName({ name }: { name: string }) {
  const [expanded, setExpanded] = useState(false)
  const [clipped, setClipped] = useState(false)
  const textRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const el = textRef.current
    if (!el) return
    const check = () => {
      if (!expanded) setClipped(el.scrollHeight > el.clientHeight + 1)
    }
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [name, expanded])

  return (
    <button
      type="button"
      onClick={() => setExpanded((value) => !value)}
      aria-expanded={clipped || expanded ? expanded : undefined}
      title={name}
      className="mt-2 flex w-full items-baseline gap-2 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/20"
    >
      <span
        ref={textRef}
        className={cn(
          'min-w-0 flex-1 break-words text-[15px] font-semibold leading-snug text-zinc-900',
          !expanded && 'line-clamp-2',
        )}
      >
        {name}
      </span>
      {(clipped || expanded) && (
        <span className="shrink-0 text-[11px] font-medium text-zinc-500">
          {expanded ? 'Zwiń' : 'Pokaż całe'}
        </span>
      )}
    </button>
  )
}

type Props = {
  order: KitchenOrder
  variant: 'mine' | 'waiting'
  busy?: boolean
  onStart?: () => void
  onDelivered?: () => void
  onNoPickup?: () => void
  onAbandon?: () => void
  onReturn?: () => void
}

export const DriverOrderCard = memo(function DriverOrderCard({
  order,
  variant,
  busy,
  onStart,
  onDelivered,
  onNoPickup,
  onAbandon,
  onReturn,
}: Props) {
  const now = useNow()
  const mine = variant === 'mine'
  const elapsed = minutesSince(mine ? order.outForDeliveryAt : order.readyAt, now)
  const longWait = !mine && elapsed >= 10
  const src = sourceBadgeLabel(order.source)
  const canChat = ((order.source ?? 'yummy') === 'yummy' || order.source === 'app') && Boolean(order.databaseId)

  const fullAddress = [order.address, order.postcode].filter(Boolean).join(', ')
  const mapsUrl = fullAddress ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}` : null
  const phone = order.phone?.replace(/\s/g, '')

  const { remarks, external } = useMemo(() => splitOrderNote(order.note), [order.note])
  const remarkText = [external, remarks].filter(Boolean).join(' · ')

  return (
    <article
      className={cn(
        'rounded-[20px] border bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]',
        mine ? 'border-sky-200/80 ring-1 ring-sky-200/60' : 'border-zinc-200/75',
      )}
    >
      {/* meta */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span
          className={cn(
            'inline-flex h-6 shrink-0 items-center rounded-lg px-2 text-[14px] font-bold tracking-tight tabular-nums',
            mine ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-950 ring-1 ring-zinc-200/80',
          )}
        >
          {order.id}
        </span>
        <CustomerKindBadge order={order} className="h-[18px] text-[10.5px] font-medium" />
        {src && (
          <span className="shrink-0 rounded-md border border-zinc-200 px-1.5 text-[10.5px] leading-[16px] text-zinc-500">
            {src}
          </span>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {order.scheduledFor ? (
            <ScheduledPill scheduledFor={order.scheduledFor} />
          ) : (
            <span
              className={cn('tabular-nums', longWait ? 'font-medium text-amber-600' : 'text-zinc-500')}
              title={mine ? `W trasie od ${clock(order.outForDeliveryAt) ?? '-'}` : `Gotowe od ${clock(order.readyAt) ?? '-'}`}
            >
              {mine ? `w trasie ${elapsed} min` : elapsed === 0 ? 'gotowe teraz' : `czeka ${elapsed} min`}
            </span>
          )}
        </div>
      </div>

      {/* customer name - wraps cleanly on full width, tap to expand if very long */}
      <CustomerName name={displayCustomerName(order.customer)} />

      {/* address */}
      {fullAddress && mapsUrl && (
        <a href={mapsUrl} target="_blank" rel="noreferrer" className="group mt-1.5 block">
          <p className="text-[17px] font-semibold leading-snug tracking-tight text-zinc-900 group-hover:underline group-hover:decoration-zinc-300 group-hover:underline-offset-4">
            {order.address || fullAddress}
          </p>
          {(order.postcode || order.distanceKm) && (
            <p className="mt-0.5 text-[13px] text-zinc-500">
              {order.postcode}
              {order.postcode && order.distanceKm ? <span className="text-zinc-300"> · </span> : null}
              {order.distanceKm ? `${order.distanceKm.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} km` : null}
            </p>
          )}
        </a>
      )}

      <div className="mt-3 flex flex-col gap-2">
        <PaymentLine order={order} />

        {order.deliveryNote && !mine && (
          <p className="flex items-start gap-2 rounded-xl bg-amber-50/70 px-3 py-2 text-[12.5px] text-amber-900">
            <RotateCcw className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>Wróciło z trasy: {order.deliveryNote}</span>
          </p>
        )}

        {remarkText && <NoteBox note={remarkText} />}

        {mine && (mapsUrl || phone || canChat) && (
          <div className={cn('grid gap-2', canChat ? 'grid-cols-3' : phone && mapsUrl ? 'grid-cols-2' : 'grid-cols-1')}>
            {mapsUrl && (
              <a href={mapsUrl} target="_blank" rel="noreferrer" className={cn(btn.base, btn.secondary, 'h-10 text-[13px]')}>
                <Navigation className="size-4" aria-hidden="true" /> Nawiguj
              </a>
            )}
            {phone && (
              <a href={phoneHref(phone)} className={cn(btn.base, btn.secondary, 'h-10 text-[13px] tabular-nums')} title={formatPhone(phone)}>
                <Phone className="size-4" aria-hidden="true" /> Zadzwoń
              </a>
            )}
            {canChat && order.databaseId && <DriverChat orderId={order.databaseId} />}
          </div>
        )}

        <OrderContents order={order} />
      </div>

      {variant === 'waiting' && (
        <button type="button" onClick={onStart} disabled={busy} className={cn(btn.base, btn.primary, 'mt-3 h-11 w-full')}>
          <Bike className="size-4" aria-hidden="true" /> Jadę
        </button>
      )}

      {mine && (
        <div className="mt-3 flex flex-col gap-1.5">
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <button type="button" onClick={onDelivered} disabled={busy} className={cn(btn.base, btn.success, 'h-11')}>
              <Check className="size-4" aria-hidden="true" /> Dostarczone
            </button>
            <button type="button" onClick={onNoPickup} disabled={busy} className={cn(btn.base, btn.outline, 'h-11 px-4')}>
              <UserX className="size-4 text-zinc-500" aria-hidden="true" /> Nie odebrał
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={onAbandon} disabled={busy} className={cn(btn.base, btn.ghost, 'h-9 text-xs font-medium text-zinc-600')}>
              <X className="size-3.5" aria-hidden="true" /> Anuluj wyjazd
            </button>
            <button type="button" onClick={onReturn} disabled={busy} className={cn(btn.base, btn.ghost, 'h-9 text-xs font-normal')}>
              <Undo2 className="size-3.5" aria-hidden="true" /> Powód powrotu
            </button>
          </div>
        </div>
      )}
    </article>
  )
})

/* ---------- Compact rows for informational groups ---------- */

type RowProps = {
  order: KitchenOrder
  kind: 'other' | 'cooking' | 'failed'
  driverName?: string
}

export function DriverCompactRow({ order, kind, driverName }: RowProps) {
  const [open, setOpen] = useState(false)
  const now = useNow()
  const scheduled = scheduledState(order.scheduledFor, now)
  const payment = paymentInfo(order)
  const src = sourceBadgeLabel(order.source)

  const fullAddress = [order.address, order.postcode].filter(Boolean).join(', ')
  const mapsUrl = fullAddress ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}` : null
  const phone = order.phone?.replace(/\s/g, '')

  const { remarks, external } = useMemo(() => splitOrderNote(order.note), [order.note])
  const remarkText = [external, remarks].filter(Boolean).join(' · ')

  const right =
    kind === 'other'
      ? `${driverName ? `Wiezie ${driverName}` : 'W trasie'} · ${minutesSince(order.outForDeliveryAt, now)} min`
      : kind === 'failed'
        ? `zgłoszono ${clock(order.deliveryFailedAt) ?? '-'}`
        : scheduled
          ? `Na ${scheduled.label}`
          : order.eta?.startsWith('Na ')
            ? order.eta
            : order.status === 'new'
              ? 'przyjęte'
              : 'w przygotowaniu'

  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-zinc-50/80"
      >
        <span className={cn('grid size-8 shrink-0 place-items-center rounded-full', kind === 'failed' ? 'bg-amber-50 text-amber-600' : 'bg-zinc-100 text-zinc-500')}>
          {kind === 'failed'
            ? <Hourglass className="size-4" aria-hidden="true" />
            : kind === 'other'
              ? <Bike className="size-4" aria-hidden="true" />
              : <ChefHat className="size-4" aria-hidden="true" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] text-zinc-800">{order.address || displayCustomerName(order.customer)}</span>
          <span className="block truncate text-xs text-zinc-400">
            <span className="font-semibold text-zinc-600">{order.id}</span> · {formatPrice(order.total ?? 0)} {payment.collect ? 'do pobrania' : 'opłacone'}
          </span>
        </span>
        {scheduled && kind === 'cooking' ? (
          <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold tabular-nums', scheduled.tone)}>
            <CalendarClock className="size-3" aria-hidden="true" />
            {right}
          </span>
        ) : (
          <span className={cn('shrink-0 text-xs tabular-nums', kind === 'failed' ? 'text-amber-600' : 'text-zinc-500')}>{right}</span>
        )}
        <ChevronDown className={cn('size-3.5 shrink-0 text-zinc-300 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>

      {open && (
        <div className="flex flex-col gap-2.5 px-4 pb-4 pl-[60px] text-[13px] text-zinc-600">
          {kind === 'failed' && (
            <p className="text-amber-800">
              Czeka na decyzję baru: wyślą ponownie albo anulują.
              {order.deliveryNote ? ` (${order.deliveryNote.replace('Klient nie odebrał: ', '')})` : ''}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="break-words font-semibold text-zinc-900">{displayCustomerName(order.customer)}</span>
            <CustomerKindBadge order={order} className="h-[18px] text-[10.5px] font-medium" />
            {src && (
              <span className="rounded-md border border-zinc-200 px-1.5 text-[10.5px] leading-[16px] text-zinc-500">
                {src}
              </span>
            )}
            {order.scheduledFor && <ScheduledPill scheduledFor={order.scheduledFor} />}
          </div>
          {remarkText && <NoteBox note={remarkText} />}
          <div className="flex flex-col gap-1.5">
            {fullAddress && mapsUrl && (
              <a href={mapsUrl} target="_blank" rel="noreferrer" className="inline-flex items-start gap-2 font-medium text-zinc-800 underline decoration-zinc-300 underline-offset-4 hover:text-zinc-950">
                <MapPin className="mt-0.5 size-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                <span>
                  {fullAddress}
                  {order.distanceKm ? ` · ${order.distanceKm.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} km` : ''}
                </span>
              </a>
            )}
            {phone && (
              <a href={phoneHref(phone)} className="inline-flex w-fit items-center gap-2 font-medium tabular-nums text-zinc-700 hover:text-zinc-950 hover:underline hover:underline-offset-4">
                <Phone className="size-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                <span>{formatPhone(phone)}</span>
              </a>
            )}
          </div>
          <OrderContents order={order} />
        </div>
      )}
    </li>
  )
}
