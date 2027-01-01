'use client'

import { formatOrderNumber } from '@/lib/order-number'
import { useEffect, useMemo, useState } from 'react'
import { Loader2, Plus, Send, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  KSEF_PAYMENT_LABELS,
  KSEF_VAT_RATES,
  isValidPolishNip,
  normalizeNip,
  type KsefInvoiceSummary,
  type KsefLineInput,
  type KsefPaymentMethod,
  type KsefVatRate,
} from '@/lib/ksef-types'
import { calculateKsefTotals } from '@/lib/ksef-xml'
import type { EligibleKsefOrderOption } from '@/app/api/workshop/ksef/eligible-orders/route'

const inputClass =
  'h-10 w-full rounded-lg border border-[#e5ded6] bg-white px-3 text-sm text-[#211e1b] outline-none transition-colors focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25'
const labelClass = 'mb-1 block text-xs font-semibold text-[#5b534c]'
const pln = (value: number) => `${value.toFixed(2).replace('.', ',')} zł`

export type KsefInvoiceInitial = {
  orderId?: string | null
  orderNumber?: number | null
  buyerNip?: string
  buyerName?: string
  buyerAddressLine1?: string
  buyerAddressLine2?: string
  buyerEmail?: string
  paymentMethod?: KsefPaymentMethod
  isReceiptInvoice?: boolean
  receiptNumber?: string
  cashRegisterId?: string
  markPaid?: boolean
  lines?: KsefLineInput[]
}

export function KsefInvoiceDialog({
  open,
  onOpenChange,
  initial,
  canSendNow = false,
  allowForeignBuyer = false,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initial?: KsefInvoiceInitial
  canSendNow?: boolean
  allowForeignBuyer?: boolean
  onCreated?: (invoice: KsefInvoiceSummary) => void
}) {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })
  const [buyerKind, setBuyerKind] = useState<'pl' | 'eu' | 'other'>('pl')
  const [buyerCountry, setBuyerCountry] = useState('DE')
  const [buyerNip, setBuyerNip] = useState(() => initial?.buyerNip ?? '')
  const [buyerName, setBuyerName] = useState(() => initial?.buyerName ?? '')
  const [buyerAddressLine1, setBuyerAddressLine1] = useState(() => initial?.buyerAddressLine1 ?? '')
  const [buyerAddressLine2, setBuyerAddressLine2] = useState(() => initial?.buyerAddressLine2 ?? '')
  const [buyerEmail, setBuyerEmail] = useState(() => initial?.buyerEmail ?? '')
  const [issueDate, setIssueDate] = useState(today)
  const [saleDate, setSaleDate] = useState(today)
  const [paymentMethod, setPaymentMethod] = useState<KsefPaymentMethod>(initial?.paymentMethod ?? 'card')
  const [paid, setPaid] = useState(true)
  const [paymentDueDate, setPaymentDueDate] = useState(today)
  const [lines, setLines] = useState<KsefLineInput[]>(() =>
    initial?.lines?.length
      ? initial.lines
      : [{ name: '', unit: 'szt.', quantity: 1, unitPriceGross: 0, vatRate: '8' }],
  )
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(() => initial?.orderId ?? null)
  const [selectedOrderNumber, setSelectedOrderNumber] = useState<number | null>(() => initial?.orderNumber ?? null)
  const [selectedMarkPaid, setSelectedMarkPaid] = useState<boolean>(() => Boolean(initial?.markPaid))
  const [eligibleOptions, setEligibleOptions] = useState<EligibleKsefOrderOption[]>([])
  const [selectedEligibleKey, setSelectedEligibleKey] = useState('')
  const [busy, setBusy] = useState<'draft' | 'send' | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !allowForeignBuyer || initial?.orderId) return
    let active = true
    fetch('/api/workshop/ksef/eligible-orders', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { options?: EligibleKsefOrderOption[] } | null) => {
        if (active && Array.isArray(d?.options)) setEligibleOptions(d.options)
      })
      .catch(() => {})
    return () => { active = false }
  }, [open, allowForeignBuyer, initial?.orderId])

  function applyEligible(key: string) {
    setSelectedEligibleKey(key)
    const option = eligibleOptions.find((entry) => entry.key === key)
    if (!option) {
      setSelectedOrderId(null)
      setSelectedOrderNumber(null)
      setSelectedMarkPaid(false)
      return
    }
    setSelectedOrderId(option.orderId)
    setSelectedOrderNumber(option.orderNumber)
    setSelectedMarkPaid(option.markPaid)
    if (option.buyerNip) setBuyerNip(option.buyerNip)
    if (option.buyerName) setBuyerName(option.buyerName)
    if (option.buyerEmail) setBuyerEmail(option.buyerEmail)
    setPaymentMethod(option.paymentMethod)
    setPaid(option.paid)
    setLines(option.lines)
  }

  const nipDigits = normalizeNip(buyerNip)
  const nipError = buyerKind === 'pl' && buyerNip.trim().length > 0 && !isValidPolishNip(buyerNip)

  const totals = useMemo(() => {
    const valid = lines.filter((l) => Number.isFinite(l.quantity) && l.quantity > 0 && Number.isFinite(l.unitPriceGross) && l.unitPriceGross > 0)
    return calculateKsefTotals(valid)
  }, [lines])

  function updateLine(index: number, patch: Partial<KsefLineInput>) {
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)))
  }

  function addLine() {
    setLines((prev) => [...prev, { name: '', unit: 'szt.', quantity: 1, unitPriceGross: 0, vatRate: '8' }])
  }

  function removeLine(index: number) {
    setLines((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev))
  }

  async function submit(sendNow: boolean) {
    setError(null)
    if (buyerKind === 'pl' && !isValidPolishNip(nipDigits)) {
      setError('Wpisz poprawny 10-cyfrowy NIP nabywcy.')
      return
    }
    if (buyerKind !== 'pl') {
      if (!/^[A-Z]{2}$/.test(buyerCountry.trim().toUpperCase())) {
        setError('Wpisz 2-literowy kod kraju (np. CZ, DE, US).')
        return
      }
      if (buyerNip.replace(/[\s-]/g, '').length < 4) {
        setError('Wpisz numer podatkowy nabywcy.')
        return
      }
    }
    if (buyerName.trim().length < 2) {
      setError('Wpisz nazwę firmy nabywcy.')
      return
    }
    const cleanLines = lines.filter((l) => l.name.trim() && l.quantity > 0 && l.unitPriceGross > 0)
    if (cleanLines.length === 0) {
      setError('Dodaj co najmniej jedną pozycję z nazwą, ilością i ceną brutto.')
      return
    }

    setBusy(sendNow ? 'send' : 'draft')
    try {
      const response = await fetch('/api/workshop/ksef/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: selectedOrderId,
          orderNumber: selectedOrderNumber,
          buyerKind,
          buyerCountry: buyerKind === 'pl' ? 'PL' : buyerCountry.trim().toUpperCase(),
          buyerNip: buyerKind === 'pl' ? nipDigits : buyerNip.trim(),
          buyerName: buyerName.trim(),
          buyerAddressLine1: buyerAddressLine1.trim(),
          buyerAddressLine2: buyerAddressLine2.trim(),
          buyerEmail: buyerEmail.trim(),
          issueDate,
          saleDate,
          paymentMethod,
          paid,
          paymentDueDate: paid ? null : paymentDueDate,
          markPaid: selectedMarkPaid && paid,
          lines: cleanLines,
          sendNow,
        }),
      })
      const payload = (await response.json().catch(() => ({}))) as { invoice?: KsefInvoiceSummary; error?: string }
      if (!response.ok) {
        if (payload.invoice) onCreated?.(payload.invoice)
        throw new Error(payload.error ?? 'Nie udało się zapisać faktury.')
      }
      if (payload.invoice) onCreated?.(payload.invoice)
      if (sendNow) {
        toast.success(
          payload.invoice?.status === 'accepted'
            ? `Faktura ${payload.invoice.invoiceNumber} przyjęta w KSeF`
            : `Faktura ${payload.invoice?.invoiceNumber} wysłana do KSeF`,
        )
      } else {
        toast.success(`Zapisano szkic ${payload.invoice?.invoiceNumber}`)
      }
      onOpenChange(false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Nie udało się wystawić faktury.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next) }}>
      <DialogContent className="workshop-dashboard max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto rounded-2xl p-5">
        <DialogHeader>
          <DialogTitle className="text-lg font-extrabold text-[#211e1b]">
            {initial?.orderNumber ? `Faktura KSeF do zamówienia ${formatOrderNumber(initial.orderNumber)}` : 'Nowa faktura KSeF (FA 3)'}
          </DialogTitle>
          <DialogDescription className="text-xs text-[#7d756d]">
            Wpisz dane nabywcy i pozycje w cenach brutto. System sam wyliczy netto, VAT i wygeneruje XML FA(3).
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2 flex flex-col gap-4">
          {error && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {error}
            </p>
          )}

          {allowForeignBuyer && !initial?.orderId && eligibleOptions.length > 0 && (
            <div className="rounded-xl border border-[#ece5dd] bg-[#faf8f5] p-3">
              <label htmlFor="ksef-link-order" className={labelClass}>
                Powiąż z zamówieniem lub kateringiem bez paragonu (opcjonalnie)
              </label>
              <select
                id="ksef-link-order"
                value={selectedEligibleKey}
                onChange={(e) => applyEligible(e.target.value)}
                className={inputClass}
              >
                <option value="">Bez powiązania (ręczna faktura)</option>
                {eligibleOptions.map((option) => (
                  <option key={option.key} value={option.key}>{option.label}</option>
                ))}
              </select>
            </div>
          )}

          {/* Buyer section */}
          <div className="grid gap-3 rounded-xl border border-[#ece5dd] bg-[#faf8f5] p-3.5 sm:grid-cols-2">
            {allowForeignBuyer && (
              <div className="sm:col-span-2 grid gap-2 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="ksef-buyer-kind" className={labelClass}>Typ nabywcy</label>
                  <select
                    id="ksef-buyer-kind"
                    value={buyerKind}
                    onChange={(e) => setBuyerKind(e.target.value as 'pl' | 'eu' | 'other')}
                    className={inputClass}
                  >
                    <option value="pl">Polska firma (NIP)</option>
                    <option value="eu">Firma z UE (VAT-UE)</option>
                    <option value="other">Firma spoza UE (Nr ID)</option>
                  </select>
                </div>
                {buyerKind !== 'pl' && (
                  <div>
                    <label htmlFor="ksef-buyer-country" className={labelClass}>Kod kraju (ISO)</label>
                    <input
                      id="ksef-buyer-country"
                      maxLength={2}
                      value={buyerCountry}
                      onChange={(e) => setBuyerCountry(e.target.value.toUpperCase())}
                      placeholder={buyerKind === 'eu' ? 'DE' : 'US'}
                      className={inputClass}
                    />
                  </div>
                )}
              </div>
            )}
            <div>
              <label htmlFor="ksef-buyer-nip" className={labelClass}>
                {buyerKind === 'eu' ? 'Nr VAT-UE (bez prefiksu) *' : buyerKind === 'other' ? 'Zagraniczny nr ID *' : 'NIP nabywcy *'}
              </label>
              <input
                id="ksef-buyer-nip"
                value={buyerNip}
                onChange={(e) => setBuyerNip(e.target.value)}
                placeholder={buyerKind === 'eu' ? 'np. 123456789' : buyerKind === 'other' ? 'np. 987654321' : 'np. 6423234493'}
                inputMode={buyerKind === 'pl' ? 'numeric' : 'text'}
                className={`${inputClass} ${nipError ? 'border-red-400 focus-visible:border-red-500' : ''}`}
              />
              {nipError && <p className="mt-1 text-[11px] font-medium text-red-600">Błędny NIP (niepoprawna suma kontrolna)</p>}
            </div>
            <div>
              <label htmlFor="ksef-buyer-name" className={labelClass}>Nazwa firmy nabywcy *</label>
              <input
                id="ksef-buyer-name"
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                placeholder="np. Nazwa Firmy Sp. z o.o."
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="ksef-buyer-addr1" className={labelClass}>Ulica i numer (opcjonalnie)</label>
              <input
                id="ksef-buyer-addr1"
                value={buyerAddressLine1}
                onChange={(e) => setBuyerAddressLine1(e.target.value)}
                placeholder="np. ul. Przykładowa 12"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="ksef-buyer-addr2" className={labelClass}>Kod i miasto (opcjonalnie)</label>
              <input
                id="ksef-buyer-addr2"
                value={buyerAddressLine2}
                onChange={(e) => setBuyerAddressLine2(e.target.value)}
                placeholder="np. 44-270 Rybnik"
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="ksef-buyer-email" className={labelClass}>E-mail nabywcy (opcjonalnie)</label>
              <input
                id="ksef-buyer-email"
                type="email"
                value={buyerEmail}
                onChange={(e) => setBuyerEmail(e.target.value)}
                placeholder="faktury@firma.pl"
                className={inputClass}
              />
            </div>
          </div>

          {/* Dates & payment */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="ksef-issue-date" className={labelClass}>Data wystawienia</label>
              <input id="ksef-issue-date" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label htmlFor="ksef-sale-date" className={labelClass}>Data sprzedaży</label>
              <input id="ksef-sale-date" type="date" value={saleDate} onChange={(e) => setSaleDate(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label htmlFor="ksef-payment" className={labelClass}>Płatność</label>
              <select
                id="ksef-payment"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as KsefPaymentMethod)}
                className={inputClass}
              >
                {(Object.keys(KSEF_PAYMENT_LABELS) as KsefPaymentMethod[]).map((method) => (
                  <option key={method} value={method}>{KSEF_PAYMENT_LABELS[method]}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 rounded-xl border border-[#ece5dd] bg-[#faf8f5] p-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-[#3f3833]">
                <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} className="size-4 accent-primary" />
                Opłacona
              </label>
              {!paid && (
                <div className="flex items-center gap-2">
                  <span className="text-[#7d756d]">Termin płatności:</span>
                  <input type="date" value={paymentDueDate} onChange={(e) => setPaymentDueDate(e.target.value)} className="h-8 rounded-lg border border-[#e5ded6] bg-white px-2 text-xs" />
                </div>
              )}
            </div>
          </div>

          {/* Line items */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-[#7d756d]">Pozycje na fakturze (brutto)</p>
              <button
                type="button"
                onClick={addLine}
                className="inline-flex h-8 items-center gap-1 rounded-full bg-[#f4efe9] px-3 text-xs font-bold text-[#211e1b] hover:bg-[#e8e0d6]"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                Dodaj pozycję
              </button>
            </div>

            <div className="flex flex-col gap-2">
              {lines.map((line, index) => (
                <div key={index} className="grid grid-cols-12 items-end gap-2 rounded-xl border border-[#ece5dd] bg-white p-2.5">
                  <div className="col-span-12 sm:col-span-5">
                    <label className={labelClass}>Nazwa towaru / usługi</label>
                    <input
                      value={line.name}
                      onChange={(e) => updateLine(index, { name: e.target.value })}
                      placeholder="np. Usługa gastronomiczna"
                      className={inputClass}
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <label className={labelClass}>Ilość</label>
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      value={line.quantity || ''}
                      onChange={(e) => updateLine(index, { quantity: Number(e.target.value) })}
                      className={inputClass}
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <label className={labelClass}>Cena brutto</label>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={line.unitPriceGross || ''}
                      onChange={(e) => updateLine(index, { unitPriceGross: Number(e.target.value) })}
                      className={inputClass}
                    />
                  </div>
                  <div className="col-span-3 sm:col-span-2">
                    <label className={labelClass}>VAT</label>
                    <select
                      value={line.vatRate}
                      onChange={(e) => updateLine(index, { vatRate: e.target.value as KsefVatRate })}
                      className={inputClass}
                    >
                      {KSEF_VAT_RATES.map((rate) => (
                        <option key={rate} value={rate}>{rate === 'zw' ? 'zw' : `${rate}%`}</option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-1 flex justify-end pb-1">
                    <button
                      type="button"
                      disabled={lines.length <= 1}
                      onClick={() => removeLine(index)}
                      aria-label="Usuń pozycję"
                      className="grid size-8 place-items-center rounded-lg text-[#9a928a] hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Totals summary */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#f4efe9] px-4 py-3 text-xs">
            <div className="flex flex-wrap gap-4 text-[#5b534c]">
              <span>Netto: <strong className="tabular-nums text-[#211e1b]">{pln(totals.netTotal)}</strong></span>
              <span>VAT: <strong className="tabular-nums text-[#211e1b]">{pln(totals.vatTotal)}</strong></span>
            </div>
            <p className="text-sm font-black text-[#211e1b]">
              Razem brutto: <span className="tabular-nums text-primary">{pln(totals.grossTotal)}</span>
            </p>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button type="button" variant="outline" disabled={Boolean(busy)} onClick={() => onOpenChange(false)}>
              Anuluj
            </Button>
            <Button type="button" disabled={Boolean(busy) || !canSendNow} onClick={() => void submit(true)}>
              {busy === 'send' ? <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" /> : <Send className="mr-1.5 size-4" aria-hidden="true" />}
              {canSendNow ? 'Wystaw i wyślij do KSeF' : 'Brak tokena KSeF'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
