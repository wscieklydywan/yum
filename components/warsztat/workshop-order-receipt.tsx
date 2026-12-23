import { Check, Hourglass, TriangleAlert } from 'lucide-react'
import { formatMoney, paymentLabels, type PaymentMethod } from '@/lib/fiscal-receipt'
import { isOrderPaid, isPaidOnline, receiptedQuantity, splitOrderNote, type KitchenOrder } from './order-data'
import { cn } from '@/lib/utils'

const formatTime = (value?: string) => value ? new Date(value).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' }) : ''
const methodLabel = (value?: string) => value && value in paymentLabels ? paymentLabels[value as PaymentMethod] : null
const zl = (grosze: number) => `${formatMoney(grosze)} zł`

function Line({ label, value, className }: { label: string; value: string; className?: string }) {
  return <div className={cn('flex items-baseline justify-between gap-3 text-[13px] text-[#716962]', className)}>
    <dt className="min-w-0 truncate">{label}</dt>
    <dd className="shrink-0 tabular-nums">{value}</dd>
  </div>
}

/** Items, totals and payment of one order, laid out like a plain receipt. */
export function WorkshopOrderReceipt({ order, onEdit }: { order: KitchenOrder; onEdit?: () => void }) {
  const total = Math.round((order.total ?? 0) * 100)
  const paid = isOrderPaid(order)
  const method = methodLabel(order.paymentMethod) ?? (isPaidOnline(order) ? paymentLabels.transfer : paid ? null : methodLabel(order.preferredPayment))
  const receiptMethod = methodLabel(order.receiptPaymentMethod)
  const cash = paid && order.paymentMethod === 'cash' && typeof order.cashReceived === 'number' ? order.cashReceived : null

  const { perks } = splitOrderNote(order.note)
  const live = order.items.filter((item) => !item.cancelled)
  const inKitchen = order.status === 'new' || order.status === 'preparing'
  const discount = Math.round((order.discount ?? 0) * 100)
  const subtotal = Math.round(live.reduce((sum, item) => sum + (item.unitPrice ?? 0) * item.quantity, 0) * 100)
  const deliveryFee = Math.round((order.deliveryFee ?? 0) * 100)
  const breakdown = (order.discountBreakdown ?? []).map((entry) => ({ ...entry, grosze: Math.round(entry.amount * 100) })).filter((entry) => entry.grosze > 0)
  const listed = breakdown.reduce((sum, entry) => sum + entry.grosze, 0)
  // Older orders only carry a total discount and text perks – show the rest as one line.
  const unlisted = Math.max(0, discount - listed)
  const unlistedLabel = !breakdown.length && perks.length ? perks.join(', ').replace(/Rabat statusowy/gi, 'Rabat klubowy') : 'Rabat'
  const showSubtotal = discount > 0 || deliveryFee > 0

  const paymentDetails = [
    method ?? (paid ? 'forma nieznana' : 'brak deklaracji'),
    paid && order.paidAt && formatTime(order.paidAt),
  ].filter(Boolean).join(' · ')
  const receiptMismatch = paid && receiptMethod && method && receiptMethod !== method

  return (
    <section aria-labelledby="order-receipt-title" className="mt-4 flex flex-col pb-6 text-[#25211f]">
      <div className="flex items-center justify-between gap-2 pb-1">
        <h3 id="order-receipt-title" className="text-[13px] font-bold">Zamówienie</h3>
        {onEdit && <button type="button" onClick={onEdit} className="h-8 rounded-md px-2 text-[13px] font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">Edytuj</button>}
      </div>

      <ul className="flex flex-col">
        {order.items.map((item, index) => {
          const receipted = receiptedQuantity(item)
          const gift = !item.cancelled && item.unitPrice === 0 && !item.packaging
          const notes = [
            item.added && 'dodane później',
            (item.refunded ?? 0) > 0 && `zwrot ${item.refunded}`,
            item.cancelled && 'anulowana',
          ].filter(Boolean).join(' · ')
          return (
            <li key={item.id ?? `${item.name}-${index}`} className={cn('flex flex-col gap-0.5 py-1.5', item.cancelled && 'opacity-50')}>
              <div className="flex items-baseline gap-2 text-[14px]">
                <span className="w-6 shrink-0 tabular-nums text-[#857c74]">{item.quantity}×</span>
                <span className={cn('min-w-0 flex-1 font-medium leading-snug', item.cancelled && 'line-through')}>{item.name}</span>
                {!item.cancelled && (item.done || item.packaging
                  ? <Check className="size-3.5 shrink-0 self-center text-emerald-600" aria-label="gotowe" />
                  : inKitchen && <Hourglass className="size-3.5 shrink-0 self-center text-amber-600" aria-label="w przygotowaniu" />)}
                <span className={cn('shrink-0 tabular-nums', item.cancelled && 'line-through', gift && 'text-emerald-700')}>
                  {gift ? 'gratis' : item.unitPrice !== undefined ? formatMoney(Math.round(item.unitPrice * item.quantity * 100)) : ''}
                </span>
              </div>
              {(item.options || notes) && <p className="pl-8 text-[12px] leading-snug text-[#857c74]">{[item.options, notes].filter(Boolean).join(' · ')}</p>}
              {item.problem && <p className="flex items-center gap-1 pl-8 text-[12px] font-semibold text-destructive"><TriangleAlert className="size-3" aria-hidden="true" />{item.problem}</p>}
            </li>
          )
        })}
      </ul>

      <dl className="mt-2 flex flex-col gap-1 border-t border-dashed border-[#dcd4cb] pt-3">
        {showSubtotal && <Line label="Suma pozycji" value={zl(subtotal)} />}
        {breakdown.map((entry, index) => <Line key={`${entry.kind}-${index}`} label={entry.label} value={`−${zl(entry.grosze)}`} className="text-emerald-700" />)}
        {unlisted > 0 && <Line label={unlistedLabel} value={`−${zl(unlisted)}`} className="text-emerald-700" />}
        {deliveryFee > 0 && <Line label="Dostawa" value={zl(deliveryFee)} />}
        <div className="flex items-baseline justify-between gap-3 pt-1">
          <dt className="text-[15px] font-bold">Razem</dt>
          <dd className="text-xl font-bold tabular-nums">{zl(total)}</dd>
        </div>

        <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-dashed border-[#dcd4cb] pt-3 text-[13px]">
          <dt className="text-[#716962]">Płatność</dt>
          <dd className="flex min-w-0 items-baseline gap-2 text-right">
            <span className="truncate text-[#3a3431]">{paymentDetails}</span>
            <span className={cn('shrink-0 font-semibold', paid ? 'text-emerald-700' : 'text-amber-700')}>{paid ? 'Opłacone' : 'Nieopłacone'}</span>
          </dd>
        </div>
        {cash !== null && <Line label="Od klienta · reszta" value={`${zl(cash)} · ${zl(Math.max(0, cash - total))}`} />}
        {receiptMethod && receiptMethod !== method && <Line label="Paragon jako" value={receiptMethod} className={receiptMismatch ? 'text-amber-700' : undefined} />}
      </dl>
    </section>
  )
}
