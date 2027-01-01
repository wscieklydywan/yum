'use client'

import { useEffect, useState } from 'react'
import useSWR from 'swr'
import { AlertTriangle, CheckCircle2, LoaderCircle, Printer, Unlock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { formatMoney } from '@/lib/fiscal-receipt'
import { isNativeAndroid, PosnetPrinter, type ResetPendingPrintLockResult } from '@/lib/native-posnet'
import type { PendingDocumentSummary } from '@/app/api/workshop/documents/route'
import { useDocumentPrinter } from './use-document-printer'
import { POSNET_FOOTER_STATUS_EVENT, usePendingNonFiscalFooter } from './posnet-non-fiscal-recovery'
import { runDailyFiscalReport } from './workshop-daily-fiscal-report'

export const RECOVER_RECEIPT_EVENT = 'posnet-recover-receipt'

/** Opens the single "printer is stuck" flow – from settings and from printer error toasts. */
export function openReceiptRecovery() {
  window.dispatchEvent(new Event(RECOVER_RECEIPT_EVENT))
}

async function fetchPending(url: string) {
  const response = await fetch(url)
  const body = (await response.json().catch(() => null)) as { documents?: PendingDocumentSummary[]; error?: string } | null
  if (!response.ok) throw new Error(body?.error ?? 'Nie udało się wczytać zaległych paragonów.')
  return body?.documents ?? []
}

function documentLabel(document: PendingDocumentSummary) {
  return `${document.kind === 'refund' ? 'Zwrot' : document.nonFiscalOnly ? 'Gratisy' : 'Paragon'} ${document.orderNumber}`
}

function documentMeta(document: PendingDocumentSummary) {
  const time = new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit' }).format(new Date(document.createdAt))
  return `${time} · ${formatMoney(document.total)} zł`
}

/** After the unlock: the operator only answers whether the document is on paper. */
function StuckDocumentQuestion({ document, onResolved }: { document: PendingDocumentSummary; onResolved: () => void }) {
  const printer = useDocumentPrinter(undefined, document.id)
  const loading = !printer.pending

  async function run(action: () => Promise<boolean>) {
    if (await action()) onResolved()
  }

  return <li className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3">
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-sm font-bold">{documentLabel(document)}</span>
      <span className="text-xs tabular-nums text-muted-foreground">{documentMeta(document)}</span>
    </div>
    <p className="text-sm font-semibold">Czy ten {document.kind === 'refund' ? 'zwrot' : 'paragon'} wyszedł z drukarki?</p>
    {loading
      ? <p className="flex items-center gap-2 text-xs text-muted-foreground"><LoaderCircle className="size-4 animate-spin" aria-hidden="true" />Wczytywanie…</p>
      : <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" className="h-auto flex-col gap-0.5 py-2.5" onClick={() => void run(printer.confirmPrinted)} disabled={printer.busy}>
            <span className="font-bold">Tak, jest</span>
            <span className="text-[11px] font-normal text-muted-foreground">Zapisz jako wydrukowany</span>
          </Button>
          <Button className="h-auto flex-col gap-0.5 py-2.5" onClick={() => void run(printer.retry)} disabled={printer.busy}>
            <span className="font-bold">{printer.busy ? 'Drukowanie…' : 'Nie ma'}</span>
            <span className="text-[11px] font-normal opacity-80">Wydrukuj jeszcze raz</span>
          </Button>
        </div>}
    {!loading && <button type="button" onClick={() => void run(printer.discard)} disabled={printer.busy} className="self-start text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground disabled:opacity-50">
      Klient zrezygnował – anuluj dokument
    </button>}
  </li>
}

type Step = 'start' | 'working' | 'done'

/** One emergency flow for a stuck POSNET: unlock first, then resolve each unconfirmed document with a yes/no question. */
export function WorkshopReceiptRecoveryDialog() {
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<Step>('start')
  const [result, setResult] = useState<ResetPendingPrintLockResult | null>(null)
  const [unlockError, setUnlockError] = useState<string | null>(null)
  const { data: documents, error, isLoading, mutate } = useSWR(open ? '/api/workshop/documents' : null, fetchPending, { revalidateOnFocus: false })
  const footer = usePendingNonFiscalFooter(open && isNativeAndroid())

  useEffect(() => {
    const show = () => {
      setStep('start')
      setResult(null)
      setUnlockError(null)
      setOpen(true)
      void mutate()
    }
    window.addEventListener(RECOVER_RECEIPT_EVENT, show)
    return () => window.removeEventListener(RECOVER_RECEIPT_EVENT, show)
  }, [mutate])

  async function unlock() {
    setStep('working')
    setUnlockError(null)
    try {
      setResult((await PosnetPrinter.resetPendingPrintLock()) ?? {})
      setStep('done')
      window.dispatchEvent(new Event('posnet-footer-configuration-changed'))
      window.dispatchEvent(new Event(POSNET_FOOTER_STATUS_EVENT))
      void mutate()
    } catch (unlockFailure) {
      setUnlockError(unlockFailure instanceof Error && unlockFailure.message ? unlockFailure.message : 'Nie udało się odblokować drukarki.')
      setStep('start')
    }
  }

  async function finishFooter() {
    await footer.retry()
    await footer.refresh()
  }

  const stuck = documents ?? []

  return <Dialog open={open} onOpenChange={(next) => { if (step !== 'working') setOpen(next) }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      {step !== 'done' && <>
        <DialogHeader>
          <DialogTitle>Drukarka się zablokowała?</DialogTitle>
          <DialogDescription>
            Użyj, gdy drukarka nie drukuje, wisi albo cały czas pokazuje błąd – np. po utracie internetu albo zawieszeniu kasy.
          </DialogDescription>
        </DialogHeader>

        {isLoading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" aria-hidden="true" />Sprawdzam zaległe paragony…</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error instanceof Error ? error.message : 'Błąd wczytywania.'}</p>}
        {stuck.length > 0 && <div className="flex flex-col gap-1.5 rounded-xl bg-muted p-3">
          <p className="text-xs font-semibold text-muted-foreground">Bez potwierdzenia wydruku:</p>
          <ul className="flex flex-col gap-1">
            {stuck.map((document) => <li key={document.id} className="flex justify-between gap-3 text-sm">
              <span className="font-semibold">{documentLabel(document)}</span>
              <span className="tabular-nums text-muted-foreground">{documentMeta(document)}</span>
            </li>)}
          </ul>
        </div>}

        {footer.pending && <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
          <p className="text-sm font-semibold">Paragon{footer.status?.orderNumber ? ` ${footer.status.orderNumber}` : ''} się wydrukował, brakuje tylko stopki.</p>
          <p className="text-xs leading-relaxed">Jeśli tylko to jest problemem, dodrukuj samą stopkę – paragon nie wydrukuje się drugi raz.</p>
          <Button variant="outline" size="sm" onClick={() => void finishFooter()} disabled={footer.retrying} className="self-start border-amber-300 bg-card">
            <Printer data-icon="inline-start" aria-hidden="true" />{footer.retrying ? 'Drukowanie…' : 'Dodrukuj stopkę'}
          </Button>
        </div>}

        <div className="flex flex-col gap-2 text-xs leading-relaxed text-muted-foreground">
          <p>Odblokowanie anuluje niedokończoną transakcję na kasie i czyści zablokowany stan na tym tablecie. Paragon staje się fiskalny dopiero po ostatniej komendzie kasy, więc nic nie zostanie podwójnie zafiskalizowane bez Twojej decyzji.</p>
          {stuck.length > 0 && <p>Potem zapytamy Cię tylko, czy dany paragon jest na papierze.</p>}
        </div>

        {unlockError && <p role="alert" className="flex items-start gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span className="break-words">{unlockError} Spróbuj jeszcze raz. Jeśli to nie pomaga, zaktualizuj aplikację na tablecie.</span>
        </p>}

        <Button size="lg" onClick={() => void unlock()} disabled={step === 'working'} className="w-full">
          {step === 'working'
            ? <><LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden="true" />Odblokowywanie…</>
            : <><Unlock data-icon="inline-start" aria-hidden="true" />Odblokuj drukarkę</>}
        </Button>
      </>}

      {step === 'done' && <>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><CheckCircle2 className="size-5 text-emerald-600" aria-hidden="true" />Drukarka odblokowana</DialogTitle>
          <DialogDescription>
            {stuck.length > 0 ? 'Zostało tylko sprawdzić papier w drukarce.' : 'Możesz normalnie drukować dalej.'}
          </DialogDescription>
        </DialogHeader>

        {stuck.length > 0 && <ul className="flex flex-col gap-3">
          {stuck.map((document) => <StuckDocumentQuestion key={document.id} document={document} onResolved={() => void mutate()} />)}
        </ul>}

        {result?.reportMayHavePrinted && <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
          <p className="text-sm font-semibold">Czy raport dobowy wyszedł z drukarki?</p>
          <p className="text-xs leading-relaxed">Jeśli jest na papierze – nic nie rób. Jeśli nie ma, wydrukuj go ponownie.</p>
          <Button variant="outline" size="sm" onClick={() => void runDailyFiscalReport()} className="self-start border-amber-300 bg-card">
            <Printer data-icon="inline-start" aria-hidden="true" />Nie ma – wydrukuj raport
          </Button>
        </div>}

        {result?.printerCleanupError && <p className="text-xs leading-relaxed text-muted-foreground">
          Kasa zgłosiła przy sprzątaniu: {result.printerCleanupError}. Blokada i tak została zdjęta.
        </p>}

        <Button variant={stuck.length > 0 ? 'outline' : 'default'} onClick={() => setOpen(false)} className="w-full">
          {stuck.length > 0 ? 'Zamknij, zdecyduję później' : 'Gotowe'}
        </Button>
      </>}
    </DialogContent>
  </Dialog>
}
