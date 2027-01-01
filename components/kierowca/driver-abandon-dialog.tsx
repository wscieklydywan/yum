'use client'

import { Undo2 } from 'lucide-react'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import type { KitchenOrder } from '@/components/warsztat/order-data'

type Props = {
  order: KitchenOrder | null
  onClose: () => void
  onConfirm: () => void
}

export function DriverAbandonDialog({ order, onClose, onConfirm }: Props) {
  const location = [order?.address, order?.postcode].filter(Boolean).join(', ')
  return (
    <Sheet open={!!order} onOpenChange={(open) => { if (!open) onClose() }}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="mx-auto flex max-h-[92dvh] w-full max-w-md flex-col gap-0 overflow-hidden rounded-t-[22px] border-t border-zinc-200/80 bg-white p-0 shadow-2xl sm:bottom-6 sm:rounded-[22px] sm:border"
      >
        <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-zinc-200 sm:hidden" />
        <SheetHeader className="px-5 pb-3 pt-4 text-left">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-red-50 text-red-600">
              <Undo2 className="size-[18px]" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <SheetTitle className="text-[17px] font-semibold tracking-tight text-zinc-900">
                Czy na pewno chcesz anulować wyjazd z {order?.id ?? ''}?
              </SheetTitle>
              {order && (
                <SheetDescription className="mt-1 text-[13px] leading-relaxed text-zinc-500">
                  {order.customer}{location ? ` (${location})` : ''} wróci do „Gotowe do wyjazdu” i inni kierowcy znów będą mogli je zabrać.
                </SheetDescription>
              )}
            </div>
          </div>
        </SheetHeader>
        <SheetFooter className="flex-row gap-2 border-t border-zinc-100 bg-white px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-12 flex-1 items-center justify-center rounded-xl border border-zinc-200 bg-white px-4 text-sm font-medium text-zinc-800 transition hover:bg-zinc-50 active:scale-[0.98]"
          >
            Wróć
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex h-12 flex-1 items-center justify-center rounded-xl bg-red-600 px-4 text-sm font-medium text-white transition hover:bg-red-700 active:scale-[0.98]"
          >
            Tak, anuluj
          </button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
