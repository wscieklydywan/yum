'use client'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { formatMoney } from '@/lib/fiscal-receipt'
import { DoorPaymentFields, useDoorPayment } from '@/components/kierowca/door-payment-picker'
import { isOrderPaid, isPaidOnline, type KitchenOrder } from './order-data'

type Props = { order: KitchenOrder | null; open: boolean; onClose: () => void; onConfirm: (order: KitchenOrder, payment: string | null) => void }

/** Bar closes a delivery for the driver (phone died, app offline) and records how the customer paid. */
export function WorkshopEmergencyCloseDialog({ order, open, onClose, onConfirm }: Props) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose() }}>
      <DialogContent className="workshop-dashboard flex max-h-[92dvh] max-w-md flex-col gap-4 overflow-y-auto">
        {order && <EmergencyForm key={order.databaseId ?? order.id} order={order} onClose={onClose} onConfirm={onConfirm} />}
      </DialogContent>
    </Dialog>
  )
}

function EmergencyForm({ order, onClose, onConfirm }: { order: KitchenOrder; onClose: () => void; onConfirm: Props['onConfirm'] }) {
  const payment = useDoorPayment(order)
  const online = isPaidOnline(order)
  return <>
    <DialogHeader>
      <DialogTitle>Wydać awaryjnie {order.id}?</DialogTitle>
      <DialogDescription>Użyj, gdy kierowca nie może sam potwierdzić dostawy (np. padł mu telefon). Zamówienie zostanie oznaczone jako wydane.</DialogDescription>
    </DialogHeader>
    <div className="flex items-baseline justify-between gap-3 rounded-xl bg-muted/60 px-4 py-3">
      <span className="min-w-0 truncate text-sm font-semibold">{order.customer}</span>
      <span className="shrink-0 text-2xl font-black tabular-nums">{formatMoney(payment.total)} zł</span>
    </div>
    {!online && <>
      {!isOrderPaid(order) && <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">Brak paragonu – zaznacz, jak klient zapłacił kierowcy, żeby raport kasowy się zgadzał.</p>}
      <DoorPaymentFields payment={payment} />
    </>}
    <DialogFooter className="gap-2 sm:gap-2">
      <Button variant="outline" onClick={onClose}>Wróć</Button>
      <Button className="bg-emerald-600 font-bold text-white hover:bg-emerald-700" disabled={!online && !payment.value} onClick={() => onConfirm(order, online ? null : payment.value)}>Wydaj</Button>
    </DialogFooter>
  </>
}
