'use client'

import { useState } from 'react'
import { UserX } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { formatPrice } from '@/lib/menu'
import type { KitchenOrder } from '@/components/warsztat/order-data'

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
    <Dialog open={!!order} onOpenChange={(open) => { if (!open) close() }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><UserX className="size-5 text-amber-700" aria-hidden="true" />Klient nie odebrał {order?.id}?</DialogTitle>
          <DialogDescription>
            Wieziesz jedzenie z powrotem na bar ({formatPrice(order?.total ?? 0)}). Bar zdecyduje, czy wysłać ponownie, czy anulować.
          </DialogDescription>
        </DialogHeader>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-xs font-bold uppercase tracking-wide text-[#706961]">Co się stało? (opcjonalnie)</legend>
          <div className="flex flex-wrap gap-2">
            {DETAILS.map((option) => (
              <button key={option} type="button" aria-pressed={detail === option} onClick={() => setDetail(detail === option ? null : option)}
                className={`h-10 rounded-full border px-3 text-sm font-semibold transition-colors ${detail === option ? 'border-[#211e1b] bg-[#211e1b] text-white' : 'border-[#ddd5cc] hover:bg-[#f6f3ef]'}`}>
                {option}
              </button>
            ))}
          </div>
          <label htmlFor="no-pickup-note" className="sr-only">Dodatkowa notatka</label>
          <input id="no-pickup-note" value={custom} onChange={(event) => setCustom(event.target.value)} maxLength={120} placeholder="Notatka dla baru…" className="h-11 rounded-xl border border-[#ddd5cc] px-3 text-sm" />
        </fieldset>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={close} className="h-12 rounded-xl border border-[#ddd5cc] text-sm font-bold">Wróć</button>
          <button type="button" onClick={confirm} className="h-12 rounded-xl bg-amber-500 text-sm font-black text-[#211e1b] hover:bg-amber-400">Zgłoś brak odbioru</button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
