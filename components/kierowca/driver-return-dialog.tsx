'use client'

import { useState } from 'react'
import { ChevronRight, X } from 'lucide-react'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import type { KitchenOrder } from '@/components/warsztat/order-data'
import { cn } from '@/lib/utils'

const REASONS = ['Zły adres', 'Problem z autem', 'Pomyliłem zamówienie']

type Props = { order: KitchenOrder | null; onClose: () => void; onConfirm: (reason: string) => void }

export function DriverReturnDialog({ order, onClose, onConfirm }: Props) {
  const [custom, setCustom] = useState('')
  return (
    <Sheet open={!!order} onOpenChange={(open) => { if (!open) { setCustom(''); onClose() } }}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="mx-auto flex max-h-[92dvh] w-full max-w-md flex-col gap-0 overflow-hidden rounded-t-[22px] border-t border-zinc-200/80 bg-white p-0 shadow-2xl sm:bottom-6 sm:rounded-[22px] sm:border"
      >
        <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-zinc-200 sm:hidden" />
        <SheetHeader className="px-5 pb-3 pt-4 text-left">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <SheetTitle className="text-[17px] font-semibold tracking-tight text-zinc-900">
                Wracasz z {order?.id ?? ''}?
              </SheetTitle>
              <SheetDescription className="mt-1 text-[13px] leading-relaxed text-zinc-500">
                Zamówienie wróci do „Gotowe do wyjazdu”, a bar zobaczy powód.
              </SheetDescription>
            </div>
            <button
              type="button"
              onClick={() => { setCustom(''); onClose() }}
              aria-label="Zamknij"
              className="-mr-1.5 -mt-0.5 grid size-8 shrink-0 place-items-center rounded-full text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </SheetHeader>

        <div className="flex flex-col gap-2 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="overflow-hidden rounded-2xl border border-zinc-200/80">
            {REASONS.map((reason, index) => (
              <button
                key={reason}
                type="button"
                onClick={() => onConfirm(reason)}
                className={cn(
                  'flex h-12 w-full items-center px-4 text-left text-sm text-zinc-800 hover:bg-zinc-50',
                  index > 0 && 'border-t border-zinc-100',
                )}
              >
                {reason}
                <ChevronRight className="ml-auto size-4 text-zinc-300" aria-hidden="true" />
              </button>
            ))}
          </div>
          <form
            autoComplete="off"
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              onConfirm(custom.trim() || 'Inny powód')
              setCustom('')
            }}
          >
            <label htmlFor="return-reason" className="sr-only">Inny powód</label>
            <input
              id="return-reason"
              value={custom}
              onChange={(event) => setCustom(event.target.value)}
              maxLength={200}
              autoComplete="off"
              placeholder="Inny powód…"
              className="h-12 min-w-0 flex-1 rounded-xl border border-zinc-200 px-3 text-sm outline-none focus:border-zinc-400"
            />
            <button
              type="submit"
              className="inline-flex h-12 items-center justify-center rounded-xl bg-zinc-900 px-4 text-sm font-medium text-white transition hover:bg-zinc-800 active:scale-[0.98]"
            >
              Zapisz
            </button>
          </form>
        </div>
      </SheetContent>
    </Sheet>
  )
}
