'use client'

import { memo } from 'react'
import { Banknote, Bike, Check, ChevronDown, CreditCard, Hourglass, MapPin, MessageSquare, Phone, Undo2, UserX } from 'lucide-react'
import { formatPrice } from '@/lib/menu'
import { formatPhone, phoneHref } from '@/lib/phone'
import { OrderChatButton, useChatUnread } from '@/components/chat/order-chat'
import { isBillingOnly, isOrderPaid, isPaidOnline, type KitchenOrder } from '@/components/warsztat/order-data'
import { CustomerKindBadge } from '@/components/warsztat/customer-kind-badge'

type Props = {
  order: KitchenOrder
  variant: 'mine' | 'waiting' | 'other' | 'cooking' | 'failed'
  /** Who is carrying the order – shown on other drivers' routes. */
  driverName?: string
  busy?: boolean
  onStart?: () => void
  onDelivered?: () => void
  onReturn?: () => void
  onNoPickup?: () => void
}

const time = (iso?: string) => iso ? new Date(iso).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }) : null

type Payment = { collect: boolean; title: string; detail: string }

/** The driver always sees the order total – a printed receipt means the bar billed it, not that the customer paid. */
function paymentInfo(order: KitchenOrder): Payment {
  const method = order.receiptPaymentMethod ?? order.paymentMethod ?? order.preferredPayment
  if (isPaidOnline(order)) return { collect: false, title: 'Opłacone online', detail: 'Nic nie pobierasz' }
  if (method === 'transfer') return { collect: false, title: 'Opłacone przelewem / BLIK', detail: 'Nic nie pobierasz' }
  const how = method === 'card' ? 'kartą (terminal)' : 'gotówką'
  return { collect: true, title: `Pobierz ${how}`, detail: isOrderPaid(order) ? 'Paragon wydrukowany na barze' : 'Paragon jeszcze niewydrukowany' }
}

function DriverChat({ orderId }: { orderId: string }) {
  const { byOrder } = useChatUnread({ staff: true })
  const unread = byOrder.get(orderId)?.unread ?? 0
  return <OrderChatButton orderId={orderId} unread={unread} label={unread ? 'Wiadomość od klienta' : 'Napisz do klienta'} className="w-full" />
}

function OrderContents({ order }: { order: KitchenOrder }) {
  const items = order.items.filter((item) => !item.cancelled && !isBillingOnly(item))
  if (!items.length) return null
  const count = items.reduce((sum, item) => sum + item.quantity, 0)
  return (
    <details className="group rounded-lg bg-[#f6f3ef] text-[13px]">
      <summary className="flex h-8 cursor-pointer list-none items-center gap-1.5 px-2.5 text-xs font-semibold text-[#5f5852] [&::-webkit-details-marker]:hidden">
        Zawartość · {count} {count === 1 ? 'pozycja' : count < 5 ? 'pozycje' : 'pozycji'}
        <ChevronDown className="ml-auto size-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <ul className="flex flex-col gap-1 px-2.5 pb-2">
        {items.map((item, index) => (
          <li key={item.id ?? `${item.name}-${index}`} className="flex gap-2 leading-snug">
            <span className="w-6 shrink-0 tabular-nums text-[#857c74]">{item.quantity}×</span>
            <span className="min-w-0 flex-1">
              <span className="font-medium">{item.name}</span>
              {item.options && <span className="block text-[11px] text-[#857c74]">{item.options}</span>}
            </span>
          </li>
        ))}
      </ul>
    </details>
  )
}

export const DriverOrderCard = memo(function DriverOrderCard({ order, variant, driverName, busy, onStart, onDelivered, onReturn, onNoPickup }: Props) {
  const muted = variant === 'other' || variant === 'cooking' || variant === 'failed'
  const payment = paymentInfo(order)
  const method = order.receiptPaymentMethod ?? order.paymentMethod ?? order.preferredPayment
  const fullAddress = [order.address, order.postcode].filter(Boolean).join(', ')
  const mapsUrl = fullAddress ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}` : null
  const phone = order.phone?.replace(/\s/g, '')
  const subtitle = variant === 'mine' ? `W trasie od ${time(order.outForDeliveryAt)}`
    : variant === 'other' ? `${driverName ? `Wiezie ${driverName}` : 'W trasie'} · od ${time(order.outForDeliveryAt)}`
    : variant === 'waiting' ? `Gotowe od ${time(order.readyAt) ?? '—'}`
    : variant === 'failed' ? `Zgłoszono brak odbioru ${time(order.deliveryFailedAt) ?? ''}`
    : order.eta?.startsWith('Na ') ? `Na kuchni · ${order.eta.toLowerCase()}` : 'Na kuchni'

  return (
    <article className={`flex flex-col gap-2.5 rounded-xl border bg-white p-3 shadow-sm ${variant === 'mine' ? 'border-sky-300 ring-2 ring-sky-100' : variant === 'failed' ? 'border-dashed border-amber-300 bg-[#f3efea]' : 'border-[#e5ded6]'}`}>
      <div className={`flex items-start justify-between gap-3 ${muted ? 'opacity-80' : ''}`}>
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-[15px] font-black leading-tight">
            {order.id}
            <span className="min-w-0 truncate font-semibold text-[#706961]">{order.customer}</span>
            <CustomerKindBadge order={order} />
          </p>
          <p className={`text-xs font-medium ${variant === 'other' && driverName ? 'text-sky-800' : 'text-[#706961]'}`}>
            {variant === 'other' && <Bike className="mr-1 inline size-3.5 align-[-2px]" aria-hidden="true" />}
            {subtitle}
            {order.distanceKm ? ` · ${order.distanceKm.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} km` : ''}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
          <span className="text-base font-black tabular-nums leading-none">{formatPrice(order.total ?? 0)}</span>
          <span className={`text-[11px] font-bold ${payment.collect ? 'text-amber-800' : 'text-emerald-700'}`}>{payment.collect ? 'do pobrania' : 'opłacone'}</span>
        </div>
      </div>

      {variant === 'failed' && (
        <p className="flex items-center gap-2 rounded-lg bg-amber-50 p-2 text-xs font-semibold text-amber-900">
          <Hourglass className="size-4 shrink-0" aria-hidden="true" /> Czeka na decyzję baru: wyślą ponownie albo anulują.
        </p>
      )}

      {variant === 'other' && fullAddress && (
        <p className="flex items-start gap-1.5 text-xs text-[#5f5852]"><MapPin className="mt-px size-3.5 shrink-0 text-[#857c74]" aria-hidden="true" />{fullAddress}</p>
      )}

      {!muted && (
        <div className="flex flex-col gap-1.5 text-[13px]">
          <div className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 ${payment.collect ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-800'}`}>
            {payment.collect ? (method === 'card' ? <CreditCard className="size-4 shrink-0" aria-hidden="true" /> : <Banknote className="size-4 shrink-0" aria-hidden="true" />) : <Check className="size-4 shrink-0" aria-hidden="true" />}
            <div className="min-w-0 flex-1">
              <p className="font-bold leading-tight">{payment.title}{payment.collect ? `: ${formatPrice(order.total ?? 0)}` : ''}</p>
              <p className="text-[11px] opacity-80">{payment.detail}</p>
            </div>
          </div>
          {fullAddress && mapsUrl && (
            <a href={mapsUrl} target="_blank" rel="noreferrer" className="flex items-start gap-2 font-semibold underline-offset-2 hover:underline">
              <MapPin className="mt-0.5 size-3.5 shrink-0 text-[#706961]" aria-hidden="true" />{fullAddress}
            </a>
          )}
          {phone && (
            <a href={phoneHref(phone)} className="flex items-center gap-2 font-semibold tabular-nums tracking-wide underline-offset-2 hover:underline">
              <Phone className="size-3.5 shrink-0 text-[#706961]" aria-hidden="true" />{formatPhone(phone)}
            </a>
          )}
          {order.note && <p className="flex items-start gap-2 rounded-lg bg-[#f6f3ef] p-2 text-[#211e1b]"><MessageSquare className="mt-0.5 size-3.5 shrink-0 text-[#706961]" aria-hidden="true" />{order.note}</p>}
          {order.deliveryNote && variant === 'waiting' && <p className="rounded-lg bg-amber-50 p-2 text-xs font-semibold text-amber-800">Wróciło z trasy: {order.deliveryNote}</p>}
        </div>
      )}

      <OrderContents order={order} />

      {variant === 'waiting' && (
        <button type="button" onClick={onStart} disabled={busy} className="flex h-10 items-center justify-center gap-2 rounded-lg bg-[#211e1b] text-sm font-bold text-white transition-opacity disabled:opacity-50">
          <Bike className="size-4" aria-hidden="true" /> Jadę
        </button>
      )}

      {variant === 'mine' && (
        <div className="flex flex-col gap-2">
          {(order.source ?? 'yummy') === 'yummy' && order.databaseId && <DriverChat orderId={order.databaseId} />}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={onDelivered} disabled={busy} className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 text-sm font-bold text-white transition-opacity disabled:opacity-50">
              <Check className="size-4 shrink-0" aria-hidden="true" /> Dostarczone
            </button>
            <button type="button" onClick={onNoPickup} disabled={busy} className="flex h-10 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-400 bg-amber-50 text-sm font-semibold text-amber-900 transition-opacity disabled:opacity-50">
              <UserX className="size-4 shrink-0" aria-hidden="true" /> Nie odebrał
            </button>
          </div>
          <button type="button" onClick={onReturn} disabled={busy} className="flex h-8 items-center justify-center gap-2 rounded-lg text-xs font-semibold text-[#706961] hover:bg-[#f6f3ef] disabled:opacity-50">
            <Undo2 className="size-3.5" aria-hidden="true" /> Wracam z tym z innego powodu
          </button>
        </div>
      )}
    </article>
  )
})
