'use client'

import { formatOrderNumber } from '@/lib/order-number'
import { useState } from 'react'
import { toast } from 'sonner'
import { ArrowRight, Check, LoaderCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ASSIGNABLE_METHODS, cashMethodLabels, type CashMethod, type CashUnassignedOrder } from '@/lib/cash-report-types'
import { SPLIT_LABEL } from '@/lib/payment-split'

const CASH_REPORT_KEY = '/api/workshop/cash-report'

const money = (value: number) => `${value.toFixed(2).replace('.', ',')} zł`
const time = (value: string) => new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit' }).format(new Date(value))
const methodLabel = (method: CashMethod | 'split') => (method === 'split' ? SPLIT_LABEL : cashMethodLabels[method])

type Props = {
  order: CashUnassignedOrder
  receiptMethod?: CashMethod
  paymentMethod?: CashMethod | 'split'
  onSaved: () => Promise<unknown>
}

/** One order on the cash report whose payment method needs fixing. The whole report is signed once when saved. */
export function CashReportPaymentFix({ order, receiptMethod, paymentMethod, onSaved }: Props) {
  const [busy, setBusy] = useState<CashMethod | null>(null)
  const confirmable = !!receiptMethod && !!paymentMethod && paymentMethod !== 'split'

  async function save(method: CashMethod) {
    setBusy(method)
    const response = await fetch(CASH_REPORT_KEY, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: order.id, method, ...(method === paymentMethod ? { confirm: true } : {}) }),
    }).catch(() => null)
    const result = response ? await response.json().catch(() => null) : null
    setBusy(null)
    if (!response?.ok) { toast.error(result?.error ?? 'Nie udało się zapisać formy płatności.'); return }
    toast.success(`${formatOrderNumber(order.number)}: ${cashMethodLabels[method]}`)
    await onSaved()
  }

  return <li className="flex flex-col gap-2 rounded-lg bg-white px-2.5 py-2 text-[12px]">
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="font-bold">{formatOrderNumber(order.number)}</span>
      <span className="text-[#756e67]">{order.type} · {time(order.createdAt)}</span>
      <span className="ml-auto font-bold tabular-nums">{money(order.total)}</span>
    </div>
    {receiptMethod && paymentMethod && <p className="flex flex-wrap items-center gap-1.5 text-[11px]">
      <span className="rounded bg-[#f7f3ef] px-1.5 py-0.5 font-semibold">Paragon: {cashMethodLabels[receiptMethod]}</span>
      <ArrowRight className="size-3 text-[#8b827a]" aria-hidden="true" />
      <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-950">W systemie: {methodLabel(paymentMethod)}</span>
    </p>}
    {confirmable && <button type="button" disabled={!!busy} onClick={() => void save(paymentMethod)} className="flex min-h-9 w-full items-center justify-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50">
      {busy === paymentMethod ? <LoaderCircle className="size-3.5 shrink-0 animate-spin" aria-hidden="true" /> : <Check className="size-3.5 shrink-0" aria-hidden="true" />}
      Klient faktycznie zapłacił: {cashMethodLabels[paymentMethod]}
    </button>}
    <div className="flex flex-col gap-1">
      {receiptMethod && <span className="text-[10px] text-[#756e67]">albo zmień na:</span>}
      <div className="flex flex-wrap gap-1" role="group" aria-label={`Forma płatności zamówienia ${order.number}`}>
        {ASSIGNABLE_METHODS.filter((method) => method !== paymentMethod).map((method) => <button key={method} type="button" disabled={!!busy} onClick={() => void save(method)} className={cn('inline-flex h-8 items-center gap-1 rounded-md border border-[#e5ded6] px-2.5 text-[11px] font-semibold hover:bg-[#f7f3ef] disabled:opacity-50')}>
          {busy === method && <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />}
          {cashMethodLabels[method]}
        </button>)}
      </div>
    </div>
  </li>
}
