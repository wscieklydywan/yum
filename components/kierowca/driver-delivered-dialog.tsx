'use client'

import { CircleCheck, TriangleAlert } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { formatMoney, paymentLabels } from '@/lib/fiscal-receipt'
import { hasPendingReceipt, hasRefundableItems, isOrderPaid, type KitchenOrder } from '@/components/warsztat/order-data'
import { splitLabel } from '@/lib/payment-split'
import { DoorPaymentFields, expectedDoorMethod, useDoorPayment } from './door-payment-picker'

type Props = { order: KitchenOrder | null; onClose: () => void; onConfirm: (value: string) => void }

/** Every delivery ends here: the driver confirms how the customer actually paid, which may differ from what the bar billed. */
export function DriverDeliveredDialog({ order, onClose, onConfirm }: Props) {
  return (
    <Dialog open={!!order} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="flex max-h-[92dvh] max-w-md flex-col gap-0 overflow-hidden p-0">
        {order && <DeliveredForm key={order.databaseId ?? order.id} order={order} onClose={onClose} onConfirm={onConfirm} />}
      </DialogContent>
    </Dialog>
  )
}

function billedLabel(order: KitchenOrder) {
  if (order.paymentSplit) return splitLabel(order.paymentSplit)
  const method = expectedDoorMethod(order)
  return method ? paymentLabels[method] : null
}

function DeliveredForm({ order, onClose, onConfirm }: { order: KitchenOrder; onClose: () => void; onConfirm: (value: string) => void }) {
  const payment = useDoorPayment(order)
  const hasReceipt = hasRefundableItems(order) && !hasPendingReceipt(order)
  const billed = isOrderPaid(order)
  const expected = billed || hasReceipt ? billedLabel(order) : null
  const differs = Boolean(expected && payment.summary && expected !== payment.summary)

  return <>
    <div className="flex flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-4 pt-5 sm:px-6">
      <DialogHeader className="text-left">
        {hasReceipt ? <>
          <DialogTitle className="flex items-center gap-2"><CircleCheck className="size-5 text-emerald-600" aria-hidden="true" />Wydajesz {order.id}</DialogTitle>
          <DialogDescription>Paragon wydrukowany{expected ? <> na: <span className="font-bold text-foreground">{expected}</span></> : ''}. Potwierdź, jak klient faktycznie zapłacił.</DialogDescription>
        </> : <>
          <DialogTitle className="flex items-center gap-2"><TriangleAlert className="size-5 text-amber-600" aria-hidden="true" />Brak paragonu</DialogTitle>
          <DialogDescription>
            Bar nie wydrukował paragonu dla {order.id}{expected ? ` (rozliczone jako: ${expected})` : ''}. Czy na pewno chcesz wydać zamówienie?
          </DialogDescription>
        </>}
      </DialogHeader>

      <div className="flex items-baseline justify-between gap-3 rounded-xl bg-muted/60 px-4 py-3">
        <span className="min-w-0 truncate text-sm font-semibold">{order.customer}</span>
        <span className="shrink-0 text-3xl font-black tabular-nums">{formatMoney(payment.total)} zł</span>
      </div>

      <DoorPaymentFields payment={payment} />

      {differs && (
        <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
          Inna forma niż na barze ({expected} → {payment.summary}). Zapiszemy to, co wybierzesz, a bar zobaczy różnicę w raporcie.
        </p>
      )}
    </div>

    <div className="grid shrink-0 grid-cols-[auto_1fr] gap-2 border-t border-border bg-background px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
      <button type="button" onClick={onClose} className="h-14 rounded-xl border border-border px-5 text-sm font-bold">Wróć</button>
      <button type="button" disabled={!payment.value} onClick={() => payment.value && onConfirm(payment.value)} className="h-14 rounded-xl bg-emerald-600 text-base font-black text-white transition-opacity disabled:opacity-40">
        {payment.value ? (hasReceipt ? 'Dostarczone' : 'Tak, wydaj') : 'Wybierz płatność'}
      </button>
    </div>
  </>
}
