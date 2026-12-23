'use client'

import { useState } from 'react'
import { UserX, X } from 'lucide-react'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { formatPrice } from '@/lib/menu'
import type { KitchenOrder } from '@/components/warsztat/order-data'
import { cn } from '@/lib/utils'

const DETAILS = ['Nie otwiera drzwi', 'Nie odbiera telefonu', 'Odmówił odbioru']

type Props = { order: KitchenOrder | null; onClose: () => void; onConfirm: (note: string) => void }

export function DriverNoPickupDialog({ order, onClose, onConfirm }: Props) {
  const [detail, setDetail] = useState<string | null>(null)
  const [custom, setCustom] = useState('')

  function close() {
    setDetail(null)
    setCustom('')
    onClose()
  }

  function confirm() {
    const note = [detail, custom.trim()].filter(Boolean).join(' · ')
    onConfirm(note ? `Klient nie odebrał: ${note}` : 'Klient nie odebrał')
    setDetail(null)
    setCustom('')
  }

  return (
    <Sheet open={!!order} onOpenChange={(open) => { if (!open) close() }}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="mx-auto flex max-h-[92dvh] w-full max-w-md flex-col gap-0 overflow-hidden rounded-t-[22px] border-t border-zinc-200/80 bg-white p-0 shadow-2xl sm:bottom-6 sm:rounded-[22px] sm:border"
      >
        <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-zinc-200 sm:hidden" />
        <SheetHeader className="px-5 pb-3 pt-4 text-left">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-amber-50 text-amber-600">
              <UserX className="size-[18px]" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <SheetTitle className="text-[17px] font-semibold tracking-tight text-zinc-900">
                Klient nie odebrał {order?.id ?? ''}?
              </SheetTitle>
              <SheetDescription className="mt-1 text-[13px] leading-relaxed text-zinc-500">
                Wieziesz jedzenie z powrotem na bar ({formatPrice(order?.total ?? 0)}). Bar zdecyduje, czy wysłać ponownie, czy anulować.
              </SheetDescription>
            </div>
            <button
              type="button"
              onClick={close}
              aria-label="Zamknij"
              className="-mr-1.5 -mt-0.5 grid size-8 shrink-0 place-items-center rounded-full text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </SheetHeader>

        <fieldset className="flex flex-col gap-3 px-5 pb-4">
          <legend className="text-xs text-zinc-500">
            Co się stało? <span className="text-zinc-400">(opcjonalnie)</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {DETAILS.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={detail === option}
                onClick={() => setDetail(detail === option ? null : option)}
                className={cn(
                  'h-9 rounded-full border px-3.5 text-[13px] transition',
                  detail === option
                    ? 'border-zinc-900 bg-zinc-900 text-white'
                    : 'border-zinc-200 text-zinc-700 hover:bg-zinc-50',
                )}
              >
                {option}
              </button>
            ))}
          </div>
          <label htmlFor="no-pickup-note" className="sr-only">Dodatkowa notatka</label>
          <input
            id="no-pickup-note"
            value={custom}
            onChange={(event) => setCustom(event.target.value)}
            maxLength={120}
            autoComplete="off"
            placeholder="Notatka dla baru…"
            className="h-11 rounded-xl border border-zinc-200 px-3 text-sm outline-none focus:border-zinc-400"
          />
        </fieldset>

        <SheetFooter className="flex-row gap-2 border-t border-zinc-100 bg-white px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={close}
            className="inline-flex h-12 items-center justify-center rounded-xl border border-zinc-200 bg-white px-5 text-sm font-medium text-zinc-800 transition hover:bg-zinc-50 active:scale-[0.98]"
          >
            Wróć
          </button>
          <button
            type="button"
            onClick={confirm}
            className="inline-flex h-12 flex-1 items-center justify-center rounded-xl bg-amber-500 px-4 text-sm font-medium text-white transition hover:bg-amber-600 active:scale-[0.98]"
          >
            Zgłoś brak odbioru
          </button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
