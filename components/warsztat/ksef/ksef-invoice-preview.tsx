'use client'

import { useEffect, useRef } from 'react'
import { Download, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  KSEF_PAYMENT_LABELS,
  KSEF_STATUS_LABELS,
  formatNip,
  type KsefInvoiceSummary,
} from '@/lib/ksef-types'

const pln = (value: number) => `${value.toFixed(2).replace('.', ',')} zł`

function KsefQrCode({ url }: { url: string }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    if (!url) return
    void import('qr-code-styling').then(({ default: QRCode }) => {
      if (cancelled || !ref.current) return
      ref.current.replaceChildren()
      const code = new QRCode({
        width: 132,
        height: 132,
        data: url,
        qrOptions: { errorCorrectionLevel: 'M' },
        dotsOptions: { color: '#211e1b', type: 'square' },
        backgroundOptions: { color: '#ffffff' },
      })
      code.append(ref.current)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [url])

  return <div ref={ref} className="grid size-[132px] place-items-center overflow-hidden rounded-lg border border-[#e5ded6] bg-white p-1" />
}

export function KsefInvoicePreview({
  invoice,
  open,
  onOpenChange,
}: {
  invoice: KsefInvoiceSummary | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  if (!invoice) return null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="workshop-dashboard max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto rounded-2xl p-5">
        <DialogHeader>
          <DialogTitle className="text-lg font-extrabold text-[#211e1b]">
            Faktura {invoice.invoiceNumber}
          </DialogTitle>
          <DialogDescription className="text-xs text-[#7d756d]">
            Status: {KSEF_STATUS_LABELS[invoice.status]}
            {invoice.environment !== 'prod' ? ` · środowisko ${invoice.environment.toUpperCase()}` : ''}
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2 flex flex-col gap-4 text-sm text-[#211e1b]">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[#ece5dd] bg-[#faf8f5] p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#8a817a]">Sprzedawca</p>
              <p className="mt-1 font-bold">{invoice.sellerName}</p>
              <p className="text-xs text-[#5b534c]">NIP: {formatNip(invoice.sellerNip)}</p>
              <p className="text-xs text-[#5b534c]">{invoice.sellerAddressLine1}</p>
              {invoice.sellerAddressLine2 && <p className="text-xs text-[#5b534c]">{invoice.sellerAddressLine2}</p>}
            </div>

            <div className="rounded-xl border border-[#ece5dd] bg-[#faf8f5] p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#8a817a]">Nabywca</p>
              <p className="mt-1 font-bold">{invoice.buyerName}</p>
              <p className="text-xs text-[#5b534c]">NIP: {formatNip(invoice.buyerNip)}</p>
              {invoice.buyerAddressLine1 && <p className="text-xs text-[#5b534c]">{invoice.buyerAddressLine1}</p>}
              {invoice.buyerAddressLine2 && <p className="text-xs text-[#5b534c]">{invoice.buyerAddressLine2}</p>}
              {invoice.buyerEmail && <p className="text-xs text-[#5b534c]">{invoice.buyerEmail}</p>}
            </div>
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-[#5b534c]">
            <span>Data wystawienia: <strong className="text-[#211e1b]">{invoice.issueDate}</strong></span>
            <span>Data sprzedaży: <strong className="text-[#211e1b]">{invoice.saleDate}</strong></span>
            <span>Płatność: <strong className="text-[#211e1b]">{KSEF_PAYMENT_LABELS[invoice.paymentMethod]}</strong> ({invoice.paid ? 'opłacona' : `termin ${invoice.paymentDueDate ?? '-'}`})</span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#ece5dd]">
            <table className="w-full min-w-[440px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#ece5dd] bg-[#faf8f5] text-left text-[11px] uppercase tracking-wider text-[#8a817a]">
                  <th className="px-3 py-2">Nazwa</th>
                  <th className="px-3 py-2 text-right">Ilość</th>
                  <th className="px-3 py-2 text-right">VAT</th>
                  <th className="px-3 py-2 text-right">Netto</th>
                  <th className="px-3 py-2 text-right">Brutto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0ebe5]">
                {invoice.items.map((line, index) => (
                  <tr key={index}>
                    <td className="px-3 py-2 font-medium">{line.name}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{line.quantity} {line.unit}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{line.vatRate === 'zw' ? 'zw' : `${line.vatRate}%`}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{pln(line.netTotal)}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{pln(line.grossTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-[#f4efe9] p-4">
            <div className="flex flex-col gap-1 text-xs text-[#5b534c]">
              <span>Razem netto: <strong className="tabular-nums text-[#211e1b]">{pln(invoice.netTotal)}</strong></span>
              <span>Razem VAT: <strong className="tabular-nums text-[#211e1b]">{pln(invoice.vatTotal)}</strong></span>
              <span className="mt-1 text-base font-black text-[#211e1b]">
                Do zapłaty: <span className="tabular-nums text-primary">{pln(invoice.grossTotal)}</span>
              </span>
              {invoice.ksefNumber && (
                <span className="mt-1 font-mono text-[11px] font-bold text-emerald-800">
                  Nr KSeF: {invoice.ksefNumber}
                </span>
              )}
            </div>
            {invoice.qrUrl && (
              <div className="flex flex-col items-center gap-1">
                <KsefQrCode url={invoice.qrUrl} />
                <span className="text-[10px] font-semibold text-[#7d756d]">Kod weryfikacyjny KSeF</span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <a
              href={`/api/workshop/ksef/invoices/${invoice.id}?format=xml`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#e5ded6] bg-white px-3 text-xs font-bold text-[#211e1b] hover:bg-[#faf8f5]"
            >
              <Download className="size-3.5" aria-hidden="true" />
              Pobierz XML FA(3)
            </a>
            <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="mr-1.5 size-3.5" aria-hidden="true" />
              Drukuj
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
