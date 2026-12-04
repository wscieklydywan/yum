'use client'

import { memo } from 'react'
import { Banknote, Bike, Check, CreditCard, Hourglass, MapPin, MessageSquare, Phone, Undo2, UserX } from 'lucide-react'
import { formatPrice } from '@/lib/menu'
import { isOrderPaid, isPaidOnline, type KitchenOrder } from '@/components/warsztat/order-data'

type Props = {
  order: KitchenOrder
  variant: 'mine' | 'waiting' | 'other' | 'cooking' | 'failed'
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

export const DriverOrderCard = memo(function DriverOrderCard({ order, variant, busy, onStart, onDelivered, onReturn, onNoPickup }: Props) {
  const muted = variant === 'other' || variant === 'cooking' || variant === 'failed'
  const payment = paymentInfo(order)
  const method = order.receiptPaymentMethod ?? order.paymentMethod ?? order.preferredPayment
  const fullAddress = [order.address, order.postcode].filter(Boolean).join(', ')
  const mapsUrl = fullAddress ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}` : null
  const phone = order.phone?.replace(/\s/g, '')
  const subtitle = variant === 'mine' || variant === 'other' ? `W trasie od ${time(order.outForDeliveryAt)}`
    : variant === 'waiting' ? `Gotowe od ${time(order.readyAt) ?? '—'}`
    : variant === 'failed' ? `Zgłoszono brak odbioru ${time(order.deliveryFailedAt) ?? ''}`
    : order.eta?.startsWith('Na ') ? `Na kuchni · ${order.eta.toLowerCase()}` : 'Na kuchni'

  return (
    <article className={`flex flex-col gap-3 rounded-2xl border bg-white p-4 shadow-sm ${variant === 'mine' ? 'border-sky-300 ring-2 ring-sky-100' : variant === 'failed' ? 'border-dashed border-amber-300 bg-[#f3efea]' : 'border-[#e5ded6]'} ${muted ? 'opacity-75' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-lg font-black leading-tight">{order.id} <span className="font-semibold text-[#706961]">· {order.customer}</span></p>
          <p className="mt-0.5 text-xs font-medium text-[#706961]">
            {subtitle}
            {order.distanceKm ? ` · ${order.distanceKm.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} km` : ''}
          </p>
          {!muted && <p className={`mt-1.5 inline-flex rounded-md px-1.5 py-0.5 text-[11px] font-bold ${order.clubCustomer ? 'bg-sky-50 text-sky-700' : 'bg-[#f0ebe5] text-[#8a8279]'}`}>
            {order.clubCustomer ? 'Yummy Club · klient widzi status' : 'Bez Yummy Club · klient nie widzi statusu'}
          </p>}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
          <span className="text-xl font-black tabular-nums leading-none">{formatPrice(order.total ?? 0)}</span>
          <span className={`text-[11px] font-bold ${payment.collect ? 'text-amber-800' : 'text-emerald-700'}`}>{payment.collect ? 'do pobrania' : 'opłacone'}</span>
        </div>
      </div>

      {variant === 'failed' && (
        <p className="flex items-center gap-2 rounded-lg bg-amber-50 p-2 text-xs font-semibold text-amber-900">
          <Hourglass className="size-4 shrink-0" aria-hidden="true" /> Czeka na decyzję baru: wyślą ponownie albo anulują.
        </p>
      )}

      {!muted && (
        <div className="flex flex-col gap-2 text-sm">
          <div className={`flex items-center gap-3 rounded-xl p-3 ${payment.collect ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-800'}`}>
            {payment.collect ? (method === 'card' ? <CreditCard className="size-5 shrink-0" aria-hidden="true" /> : <Banknote className="size-5 shrink-0" aria-hidden="true" />) : <Check className="size-5 shrink-0" aria-hidden="true" />}
            <div className="min-w-0 flex-1">
              <p className="font-bold leading-tight">{payment.title}{payment.collect ? `: ${formatPrice(order.total ?? 0)}` : ''}</p>
              <p className="text-xs opacity-80">{payment.detail}</p>
            </div>
          </div>
          {fullAddress && mapsUrl && (
            <a href={mapsUrl} target="_blank" rel="noreferrer" className="flex items-start gap-2 font-semibold underline-offset-2 hover:underline">
              <MapPin className="mt-0.5 size-4 shrink-0 text-[#706961]" aria-hidden="true" />{fullAddress}
            </a>
          )}
          {phone && (
            <a href={`tel:${phone}`} className="flex items-center gap-2 font-semibold underline-offset-2 hover:underline">
              <Phone className="size-4 shrink-0 text-[#706961]" aria-hidden="true" />{order.phone}
            </a>
          )}
          {order.note && <p className="flex items-start gap-2 rounded-lg bg-[#f6f3ef] p-2 text-[#211e1b]"><MessageSquare className="mt-0.5 size-4 shrink-0 text-[#706961]" aria-hidden="true" />{order.note}</p>}
          {order.deliveryNote && variant === 'waiting' && <p className="rounded-lg bg-amber-50 p-2 text-xs font-semibold text-amber-800">Wróciło z trasy: {order.deliveryNote}</p>}
        </div>
      )}

      {variant === 'waiting' && (
        <button type="button" onClick={onStart} disabled={busy} className="flex h-14 items-center justify-center gap-2 rounded-xl bg-[#211e1b] text-base font-black text-white transition-opacity disabled:opacity-50">
          <Bike className="size-5" aria-hidden="true" /> Jadę
        </button>
      )}

      {variant === 'mine' && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={onDelivered} disabled={busy} className="flex h-14 items-center justify-center gap-2 rounded-xl bg-emerald-600 text-base font-black text-white transition-opacity disabled:opacity-50">
              <Check className="size-5" aria-hidden="true" /> Dostarczone
            </button>
            <button type="button" onClick={onNoPickup} disabled={busy} className="flex h-14 items-center justify-center gap-2 rounded-xl border-2 border-amber-400 bg-amber-50 text-sm font-black text-amber-900 transition-opacity disabled:opacity-50">
              <UserX className="size-5" aria-hidden="true" /> Klient nie odebrał
            </button>
          </div>
          <button type="button" onClick={onReturn} disabled={busy} className="flex h-10 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-[#706961] hover:bg-[#f6f3ef] disabled:opacity-50">
            <Undo2 className="size-4" aria-hidden="true" /> Wracam z tym z innego powodu
          </button>
        </div>
      )}
    </article>
  )
})
