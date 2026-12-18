'use client'

import { CheckCircle2, AlertTriangle, X } from 'lucide-react'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { formatMoney, paymentLabels } from '@/lib/fiscal-receipt'
import { displayCustomerName, hasPendingReceipt, hasRefundableItems, isOrderPaid, type KitchenOrder } from '@/components/warsztat/order-data'
import { splitLabel } from '@/lib/payment-split'
import { DoorPaymentFields, expectedDoorMethod, useDoorPayment } from './door-payment-picker'

type Props = { order: KitchenOrder | null; onClose: () => void; onConfirm: (value: string) => void }

/** Every delivery ends here: the driver confirms how the customer actually paid, which may differ from what the bar billed. */
export function DriverDeliveredDialog({ order, onClose, onConfirm }: Props) {
  return (
    <Sheet open={!!order} onOpenChange={(open) => { if (!open) onClose() }}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="mx-auto flex max-h-[92dvh] w-full max-w-md flex-col gap-0 overflow-hidden rounded-t-[22px] border-t border-zinc-200/80 bg-white p-0 shadow-2xl sm:bottom-6 sm:rounded-[22px] sm:border"
      >
        <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-zinc-200 sm:hidden" />
        {order && <DeliveredForm key={order.databaseId ?? order.id} order={order} onClose={onClose} onConfirm={onConfirm} />}
      </SheetContent>
    </Sheet>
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

  return (
    <>
      <div className="flex flex-col gap-4 overflow-y-auto overscroll-contain pb-4">
        <SheetHeader className="px-5 pb-1 pt-4 text-left">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 shrink-0">
              {hasReceipt
                ? <CheckCircle2 className="size-5 text-emerald-600" aria-hidden="true" />
                : <AlertTriangle className="size-5 text-amber-500" aria-hidden="true" />}
            </span>
            <div className="min-w-0 flex-1">
              <SheetTitle className="text-[17px] font-semibold tracking-tight text-zinc-900">
                {hasReceipt ? `Wydajesz ${order.id}` : 'Brak paragonu'}
              </SheetTitle>
              <SheetDescription className="mt-1 text-[13px] leading-relaxed text-zinc-500">
                {hasReceipt
                  ? <>Paragon wydrukowany{expected ? <> na: <span className="font-medium text-zinc-800">{expected}</span></> : ''}. Potwierdź, jak klient faktycznie zapłacił.</>
                  : <>Bar nie wydrukował paragonu dla {order.id}{expected ? ` (rozliczone jako: ${expected})` : ''}. Czy na pewno chcesz wydać zamówienie?</>}
              </SheetDescription>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Zamknij"
              className="-mr-1.5 -mt-0.5 grid size-8 shrink-0 place-items-center rounded-full text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </SheetHeader>

        <div className="mx-5 flex items-baseline justify-between gap-3 rounded-2xl bg-zinc-50 px-4 py-3.5">
          <span className="min-w-0 break-words text-[13px] font-medium text-zinc-600">{displayCustomerName(order.customer)}</span>
          <span className="shrink-0 text-2xl font-semibold tracking-tight tabular-nums text-zinc-900">{formatMoney(payment.total)} zł</span>
        </div>

        <div className="px-5">
          <DoorPaymentFields payment={payment} />
        </div>

        {differs && (
          <p role="status" className="mx-5 rounded-xl bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
            Inna forma niż na barze ({expected} → {payment.summary}). Zapiszemy to, co wybierzesz, a bar zobaczy różnicę w raporcie.
          </p>
        )}
      </div>

      <SheetFooter className="flex-row gap-2 border-t border-zinc-100 bg-white px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-12 items-center justify-center rounded-xl border border-zinc-200 bg-white px-5 text-sm font-medium text-zinc-800 transition hover:bg-zinc-50 active:scale-[0.98]"
        >
          Wróć
        </button>
        <button
          type="button"
          disabled={!payment.value}
          onClick={() => payment.value && onConfirm(payment.value)}
          className="inline-flex h-12 flex-1 items-center justify-center rounded-xl bg-emerald-600 px-4 text-[15px] font-medium text-white transition hover:bg-emerald-700 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40"
        >
          {payment.value ? (hasReceipt ? 'Dostarczone' : 'Tak, wydaj') : 'Wybierz płatność'}
        </button>
      </SheetFooter>
    </>
  )
}
