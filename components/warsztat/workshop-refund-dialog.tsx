'use client'

import { useMemo, useState } from 'react'
import { Loader2, Minus, Plus, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { createRefund, formatMoney, type PaymentMethod } from '@/lib/fiscal-receipt'
import { refundableQuantity, type KitchenOrder } from './order-data'
import { IssuesAlert, PaymentPicker, PendingDocumentBar } from './workshop-print-dialog'
import { useDocumentPrinter } from './use-document-printer'
import { useDialogSession } from './use-dialog-session'
import type { KsefInvoiceSummary } from '@/lib/ksef-types'

const reasons = ['Danie zepsute / reklamacja', 'Pomyłka w zamówieniu', 'Klient zrezygnował', 'Brak produktu']

export function WorkshopRefundDialog({ order, onClose }: { order: KitchenOrder | null; onClose: () => void }) {
  const { current, session } = useDialogSession(order)
  return <Dialog open={!!order} onOpenChange={(open) => { if (!open) onClose() }}>
    <DialogContent className="workshop-dashboard flex max-h-[92dvh] flex-col gap-4 overflow-y-auto sm:max-w-md">
      {current && <RefundForm key={`${current.databaseId}-${session}`} order={current} onClose={onClose} />}
    </DialogContent>
  </Dialog>
}

function RefundForm({ order, onClose }: { order: KitchenOrder; onClose: () => void }) {
  const printer = useDocumentPrinter()
  const isKsefOrder = Boolean(order.ksefInvoiceNumber)
  const refundable = order.items.filter((item) => {
    if (!item.id || item.cancelled) return false
    if (isKsefOrder) {
      return (item.unitPrice ?? 0) > 0 && Math.max(0, item.quantity - (item.refunded ?? 0)) > 0
    }
    return refundableQuantity(item) > 0
  })
  const [quantities, setQuantities] = useState<Record<string, number>>({})
  const [reason, setReason] = useState(reasons[0])
  const [payment, setPayment] = useState<PaymentMethod>('cash')
  const [ksefBusy, setKsefBusy] = useState(false)
  const [ksefError, setKsefError] = useState<string | null>(null)
  const lines = Object.entries(quantities).filter(([, quantity]) => quantity > 0).map(([itemId, quantity]) => ({ itemId, quantity }))
  const draft = useMemo(() => (isKsefOrder ? null : createRefund(order, lines, reason, payment)), [isKsefOrder, order, JSON.stringify(lines), reason, payment]) // eslint-disable-line react-hooks/exhaustive-deps
  const ksefRefundTotalGrosze = useMemo(() => {
    if (!isKsefOrder) return 0
    const active = order.items.filter((item) => !item.cancelled && (item.unitPrice ?? 0) > 0 && item.quantity > 0)
    const rawTotal = active.reduce((sum, item) => sum + (item.unitPrice ?? 0) * item.quantity, 0)
    const discount = Math.max(0, Number(order.discount ?? 0))
    const factor = rawTotal > 0 && discount > 0 ? Math.max(0, (rawTotal - Math.min(discount, rawTotal)) / rawTotal) : 1
    return Math.round(
      lines.reduce((sum, line) => {
        const item = order.items.find((entry) => entry.id === line.itemId)
        return sum + (item ? (item.unitPrice ?? 0) * factor * line.quantity : 0)
      }, 0) * 100,
    )
  }, [isKsefOrder, order, lines])
  const shownTotal = isKsefOrder ? ksefRefundTotalGrosze : (printer.pending ?? draft?.receipt)?.total ?? 0
  const busy = printer.busy || ksefBusy

  function close() {
    if (!busy) onClose()
  }

  async function submit() {
    if (!order.databaseId || lines.length === 0) return
    if (isKsefOrder) {
      setKsefError(null)
      setKsefBusy(true)
      try {
        const response = await fetch('/api/workshop/ksef/corrections', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId: order.databaseId,
            lines,
            reason,
            paymentMethod: payment === 'card' ? 'card' : 'cash',
          }),
        })
        const data = (await response.json().catch(() => ({}))) as { invoice?: KsefInvoiceSummary; error?: string }
        if (!response.ok) throw new Error(data.error ?? 'Nie udało się wysłać korekty do KSeF.')
        toast.success(`Wysłano korektę ${data.invoice?.invoiceNumber ?? 'KOR'} do KSeF`)
        onClose()
      } catch (cause) {
        setKsefError(cause instanceof Error ? cause.message : 'Nie udało się wysłać korekty do KSeF.')
      } finally {
        setKsefBusy(false)
      }
      return
    }
    if (!draft || draft.issues.length) return
    if (await printer.issue(order.databaseId, { kind: 'refund', payment, reason, lines })) onClose()
  }

  return <>
    <DialogHeader>
      <DialogTitle>{isKsefOrder ? `Zwrot (korekta KSeF) · ${order.id}` : `Zwrot · ${order.id}`}</DialogTitle>
      <DialogDescription>{isKsefOrder
        ? `Zwrot automatycznie wystawi fakturę korygującą (KOR) do faktury ${order.ksefInvoiceNumber} i wyśle ją do KSeF - nic nie trzeba drukować.`
        : `Wybierz zafiskalizowane pozycje do zwrotu. ${printer.adapter.id === 'posnet-thermal-xl2-online' ? 'POSNET wydrukuje ogólny, niefiskalny zwrot towaru z jego łączną kwotą.' : 'Powstanie szczegółowy, niefiskalny protokół zwrotu.'} Wybrane pozycje, powód i szczegóły pozostaną w systemie Yummy. To nie jest fiskalna korekta paragonu.`}</DialogDescription>
    </DialogHeader>

    {ksefError && (
      <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
        {ksefError}
      </p>
    )}

    {!isKsefOrder && printer.pending ? <PendingDocumentBar refund busy={printer.busy} onConfirmPrinted={() => void printer.confirmPrinted().then((ok) => ok && onClose())} onReprint={() => void printer.resetAndReprint().then((ok) => ok && onClose())} onDiscard={() => void printer.discard()} /> : <>
      {refundable.length === 0 ? <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">{isKsefOrder ? 'Wszystkie pozycje z tej faktury zostały już zwrócone.' : 'Nic do zwrotu - najpierw musi zostać wydrukowany paragon.'}</p> : <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
        {refundable.map((item) => {
          const max = isKsefOrder ? Math.max(0, item.quantity - (item.refunded ?? 0)) : refundableQuantity(item)
          const value = quantities[item.id!] ?? 0
          const set = (next: number) => setQuantities((current) => ({ ...current, [item.id!]: Math.min(max, Math.max(0, next)) }))
          return <li key={item.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{item.name}</p>
              <p className="text-xs text-muted-foreground">{isKsefOrder ? `Na fakturze: ${max} szt.` : `Na paragonie: ${max} szt.`} · {item.unitPrice?.toFixed(2).replace('.', ',')} zł</p>
            </div>
            <div role="group" aria-label={`Ilość do zwrotu: ${item.name}`} className="flex h-8 items-center rounded-lg border border-border">
              <button type="button" aria-label="Mniej" onClick={() => set(value - 1)} disabled={value <= 0} className="grid size-8 place-items-center disabled:opacity-40"><Minus className="size-3.5" aria-hidden="true" /></button>
              <span className="w-6 text-center font-semibold tabular-nums" aria-live="polite">{value}</span>
              <button type="button" aria-label="Więcej" onClick={() => set(value + 1)} disabled={value >= max} className="grid size-8 place-items-center disabled:opacity-40"><Plus className="size-3.5" aria-hidden="true" /></button>
            </div>
          </li>
        })}
      </ul>}

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-xs font-medium text-muted-foreground">Powód zwrotu</legend>
        <div className="flex flex-wrap gap-1.5">
          {reasons.map((option) => <button key={option} type="button" aria-pressed={reason === option} onClick={() => setReason(option)} className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${reason === option ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground'}`}>{option}</button>)}
        </div>
        <input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={120} aria-label="Powód zwrotu (własny opis)" className="mt-1 h-9 rounded-lg border border-border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      </fieldset>

      <PaymentPicker value={payment} onChange={setPayment} legend="Zwrot formą" />
      {!isKsefOrder && draft && lines.length > 0 && <IssuesAlert issues={draft.issues} />}
    </>}

    <DialogFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
      <p className="text-sm font-semibold tabular-nums">{shownTotal > 0 ? `-${formatMoney(shownTotal)} zł` : ''}</p>
      <div className="flex gap-2">
        <Button variant="outline" onClick={close} disabled={busy}>Zamknij</Button>
        {(isKsefOrder || !printer.pending) && <Button variant="destructive" onClick={() => void submit()} disabled={busy || lines.length === 0 || (!isKsefOrder && (draft?.issues.length ?? 0) > 0)}>{busy ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <Undo2 data-icon="inline-start" />}{busy ? 'Wysyłanie…' : isKsefOrder ? 'Zwróć i wyślij korektę KSeF' : 'Zwróć i drukuj'}</Button>}
      </div>
    </DialogFooter>
  </>
}
