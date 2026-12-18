'use client'

import { useState, type Dispatch, type SetStateAction } from 'react'
import { Split } from 'lucide-react'
import { formatMoney, paymentLabels, type PaymentMethod } from '@/lib/fiscal-receipt'
import { CashChange, PaymentPicker } from '@/components/warsztat/workshop-print-dialog'
import { createSplit, resolveSplit, SplitEditor, type SplitState } from '@/components/warsztat/workshop-split-payment'
import type { KitchenOrder } from '@/components/warsztat/order-data'

export type DoorPaymentMethod = PaymentMethod

const asMethod = (value?: string | null): PaymentMethod | null => value === 'cash' || value === 'card' || value === 'transfer' ? value : null

/** What the customer pays at the door, in grosze. */
export const orderTotalGrosze = (order: KitchenOrder) => Math.round((order.total ?? 0) * 100)

/** The method the bar expects – from the receipt, the recorded payment or the customer's choice. */
export const expectedDoorMethod = (order: KitchenOrder) => asMethod(order.receiptPaymentMethod) ?? asMethod(order.paymentMethod) ?? order.preferredPayment ?? null

/**
 * Same payment choice as the bar's settle dialog (one method or a split), plus a change calculator for cash.
 * `value` is what the server expects in p_value: a method or a JSON split array in grosze.
 */
export function useDoorPayment(order: KitchenOrder) {
  const total = orderTotalGrosze(order)
  const [method, setMethod] = useState<PaymentMethod | null>(order.paymentSplit ? null : expectedDoorMethod(order))
  const [split, setSplit] = useState<SplitState | null>(() => {
    if (!order.paymentSplit) return null
    const methods = order.paymentSplit.map((part) => part.method)
    const amounts = Object.fromEntries(order.paymentSplit.slice(0, -1).map((part) => [part.method, formatMoney(part.amount)]))
    return { methods, amounts, active: methods[0] }
  })
  const [received, setReceived] = useState('')
  const resolved = split ? resolveSplit(split, total) : null
  const value = split ? (resolved?.parts ? JSON.stringify(resolved.parts) : null) : method
  const cashPart = split ? resolved?.parts?.find((part) => part.method === 'cash')?.amount ?? null : method === 'cash' ? total : null
  const summary = split ? (resolved?.parts ? resolved.parts.map((part) => paymentLabels[part.method]).join(' + ') : null) : method ? paymentLabels[method] : null
  return { order, total, method, setMethod, split, setSplit, received, setReceived, value, cashPart, summary }
}

export type DoorPayment = ReturnType<typeof useDoorPayment>

export function DoorPaymentFields({ payment }: { payment: DoorPayment }) {
  const { order, total, method, setMethod, split, setSplit, received, setReceived, cashPart } = payment
  return (
    <div className="flex flex-col gap-3">
      {split
        ? <SplitEditor total={total} value={split} onChange={setSplit as Dispatch<SetStateAction<SplitState>>} />
        : <PaymentPicker value={method} onChange={setMethod} legend="Jak klient zapłacił?" preferred={order.preferredPayment} />}
      <button type="button" onClick={() => setSplit((current) => (current ? null : createSplit(method ?? 'cash')))} aria-pressed={!!split}
        className="flex h-11 items-center justify-center gap-2 rounded-xl border border-dashed border-border text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Split className="size-4" aria-hidden="true" />{split ? 'Jedna forma płatności' : 'Podział (np. gotówka + karta)'}
      </button>
      {cashPart !== null && cashPart > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-medium text-muted-foreground">
            Kalkulator reszty{split ? ` · gotówką ${formatMoney(cashPart)} zł` : ''} <span className="font-normal">(opcjonalnie)</span>
          </p>
          <CashChange total={cashPart} value={received} onChange={setReceived} />
        </div>
      )}
    </div>
  )
}
