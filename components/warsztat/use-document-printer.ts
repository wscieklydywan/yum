'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import useSWR from 'swr'
import { defaultReceiptAdapter, RECEIPT_REQUIRES_POSNET, type FiscalReceipt, type PaymentMethod, type PaymentPart, type ReceiptPrinterAdapter, type ReceiptRecoveryStatus, type RefundRequestLine } from '@/lib/fiscal-receipt'
import { getReceiptPrinterAdapter, hasCachedPosnetFooter, isRealNativeAndroid, PosnetPrinter } from '@/lib/native-posnet'
import { TRAINING_NOTE, useTrainingSandbox } from './training/training-sandbox'
import { toastPrinterError } from './workshop-daily-fiscal-report'
import { isVatLockError } from '@/lib/posnet-vat-memory'

export type DocumentRequest =
  | { kind: 'receipt'; payment: PaymentMethod; split?: PaymentPart[]; buyerNip?: string; paid?: boolean; cashReceived?: number }
  | { kind: 'refund'; payment: PaymentMethod; reason: string; lines: RefundRequestLine[] }

async function readError(response: Response, fallback: string) {
  const body = (await response.json().catch(() => null)) as { error?: string } | null
  return body?.error ?? fallback
}

/**
 * Issues a receipt/refund on the server first (which reserves the items so they cannot be billed twice),
 * then prints it. A failed print keeps the document pending so it can be retried with the same id or voided.
 */
async function fetchStoredDocument(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(await readError(response, 'Nie udało się wczytać zaległego paragonu.'))
  const body = (await response.json()) as { document: FiscalReceipt; status: string }
  return body.status === 'pending' ? body.document : null
}

/** Documents whose print failed on this device; the card offers „Ponów” right away instead of waiting out „Drukowanie…”. */
const failedHere = new Set<string>()
const failedListeners = new Set<() => void>()
let failedVersion = 0

function setFailedHere(id: string, failed: boolean) {
  if (failed === failedHere.has(id)) return
  if (failed) failedHere.add(id)
  else failedHere.delete(id)
  failedVersion++
  failedListeners.forEach((listener) => listener())
}

export function useFailedHere(id: string | undefined) {
  useSyncExternalStore(
    (onChange) => { failedListeners.add(onChange); return () => { failedListeners.delete(onChange) } },
    () => failedVersion,
    () => 0,
  )
  return !!id && failedHere.has(id)
}

function markPrinting(id: string) {
  setFailedHere(id, false)
  void fetch(`/api/workshop/documents/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'printing' }) }).catch(() => null)
}

/** `resumeDocumentId` loads a document left pending by an earlier, interrupted print so it can be retried or voided. */
export function useDocumentPrinter(preferredAdapter?: ReceiptPrinterAdapter, resumeDocumentId?: string) {
  const [adapter, setAdapter] = useState<ReceiptPrinterAdapter>(preferredAdapter ?? defaultReceiptAdapter)
  const [localPending, setLocalPending] = useState<FiscalReceipt | null>(null)
  const [finishedIds, setFinishedIds] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [recoveryStatus, setRecoveryStatus] = useState<ReceiptRecoveryStatus | null>(null)
  const sandbox = useTrainingSandbox()
  const { data: stored } = useSWR(resumeDocumentId && !sandbox ? `/api/workshop/documents/${resumeDocumentId}` : null, fetchStoredDocument, { revalidateOnFocus: false })
  const pending = localPending ?? (stored && !finishedIds.includes(stored.id) ? stored : null)
  const pendingId = pending?.id

  function setPending(document: FiscalReceipt | null) {
    if (!document && pending) setFinishedIds((ids) => [...ids, pending.id])
    setLocalPending(document)
  }

  useEffect(() => {
    let mounted = true
    const refreshAdapter = () => {
      void (preferredAdapter ? Promise.resolve(preferredAdapter) : getReceiptPrinterAdapter()).then((resolved) => {
        if (mounted) setAdapter(resolved)
      }).catch((error: unknown) => {
        if (!mounted) return
        toast.error(error instanceof Error ? error.message : 'Nie udało się odczytać konfiguracji drukarki.')
        setAdapter(defaultReceiptAdapter)
      })
    }
    refreshAdapter()
    window.addEventListener('posnet-configuration-changed', refreshAdapter)
    return () => {
      mounted = false
      window.removeEventListener('posnet-configuration-changed', refreshAdapter)
    }
  }, [preferredAdapter])

  useEffect(() => {
    let mounted = true
    setRecoveryStatus(null)
    if (!pendingId || !adapter.getRecoveryStatus) return () => { mounted = false }
    void adapter.getRecoveryStatus(pendingId).then((status) => {
      if (mounted) setRecoveryStatus(status)
    }).catch((error: unknown) => {
      if (mounted) toast.error(error instanceof Error ? error.message : 'Nie udało się odczytać stanu polecenia POSNET.')
    })
    return () => { mounted = false }
  }, [adapter, pendingId])

  async function printAndConfirm(document: FiscalReceipt, print: () => Promise<void> = () => adapter.print(document)) {
    try {
      await print()
    } catch (error) {
      setPending(document)
      setFailedHere(document.id, true)
      if (adapter.getRecoveryStatus) {
        try {
          setRecoveryStatus(await adapter.getRecoveryStatus(document.id))
        } catch (statusError) {
          toastPrinterError(statusError, 'Nie udało się odczytać stanu polecenia POSNET.')
        }
      }
      if (document.kind === 'receipt' && isVatLockError(error)) {
        toast.error('Kasa odrzuciła pozycję: zmieniono stawkę VAT', {
          description: 'Któraś pozycja była już sprzedana pod tą nazwą w niższej stawce VAT. Kasa fiskalna nie pozwala wrócić do wyższej stawki pod tą samą nazwą (kod 2106). Odblokowanie kolejki tu nie pomoże – trzeba wydrukować pozycje z dopiskiem stawki, np. „Sos czosnkowy 8%”.',
          duration: 30000,
          action: { label: 'Dopisz stawkę VAT i drukuj', onClick: () => { void printWithVatSuffix(document) } },
        })
        return false
      }
      toastPrinterError(error, 'Nie udało się wydrukować.', 'Dokument pozostaje nierozliczony. Sprawdź stan drukarki przed ponowieniem.')
      return false
    }
    const response = await fetch(`/api/workshop/documents/${document.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'printed' }) }).catch(() => null)
    if (!response?.ok) {
      setPending(document)
      setFailedHere(document.id, true)
      toast.error('Wydrukowano, ale nie zapisano potwierdzenia.', { description: 'Kliknij „Ponów”, kasa rozpozna ten sam dokument po ID.' })
      return false
    }
    setPending(null)
    setRecoveryStatus(null)
    const label = document.kind === 'refund' ? 'Zwrot' : 'Paragon'
    if (adapter.fiscal && document.kind === 'receipt' && !document.nonFiscalOnly) toast.success(`${label} ${document.orderNumber} wysłany do kasy fiskalnej`)
    else if (document.kind === 'receipt' && document.nonFiscalOnly) toast.success(`Dokument niefiskalny ${document.orderNumber} zapisany`, { description: 'Pozycje gratisowe nie zostały wysłane do transakcji fiskalnej.' })
    else if (document.kind === 'refund') {
      const description = adapter.id === 'posnet-thermal-xl2-online'
        ? 'POSNET wydrukował ogólny zwrot towaru (niefiskalny); szczegóły są w systemie Yummy.'
        : adapter.fiscal
          ? 'Zwrot przekazano do drukarki; wydruk jest niefiskalny i nie stanowi korekty fiskalnej.'
          : 'Szczegółowy protokół zwrotu został wydrukowany niefiskalnie.'
      toast.success(`${label} ${document.orderNumber} zapisany`, { description })
    }
    else toast.success(`${label} ${document.orderNumber} zapisany`, { description: 'Wydruk niefiskalny — fiskalny wyda kasa po podłączeniu.' })
    return true
  }

  /** After a 2106 the bridge has already cancelled the transaction, so the renamed receipt is built and printed from scratch. */
  async function printWithVatSuffix(document: FiscalReceipt) {
    setBusy(true)
    try {
      const response = await fetch(`/api/workshop/documents/${document.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'vat-suffix' }) }).catch(() => null)
      if (!response?.ok) { toast.error(response ? await readError(response, 'Nie udało się zmienić nazw na paragonie.') : 'Brak połączenia z serwerem.'); return false }
      const { document: renamed } = (await response.json()) as { document: FiscalReceipt }
      setPending(renamed)
      markPrinting(renamed.id)
      return await printAndConfirm(renamed)
    } finally {
      setBusy(false)
    }
  }

  async function issue(orderDatabaseId: string, request: DocumentRequest) {
    if (busy) return false
    if (sandbox) {
      sandbox.issueDocument(orderDatabaseId, request)
      toast.success(request.kind === 'refund' ? 'Zwrot zapisany (szkolenie)' : 'Paragon „wydrukowany” (szkolenie)', { description: TRAINING_NOTE })
      return true
    }
    if (request.kind === 'receipt' && !adapter.fiscal) {
      toast.error(RECEIPT_REQUIRES_POSNET)
      return false
    }
    if (request.kind === 'receipt' && adapter.id === 'posnet-thermal-xl2-online' && isRealNativeAndroid()) {
      try {
        const footer = await PosnetPrinter.getNonFiscalFooterSettings()
        if (!hasCachedPosnetFooter(footer)) {
          toast.error('Stopka POSNET (ustawienia lub komendy) nie jest zapisana lokalnie.', { description: 'Odśwież konfigurację w ustawieniach drukarki przed wystawieniem dokumentu.' })
          return false
        }
      } catch (error) {
        toastPrinterError(error, 'Nie udało się odczytać lokalnej konfiguracji stopki POSNET.')
        return false
      }
    }
    setBusy(true)
    try {
      const response = await fetch(`/api/workshop/orders/${orderDatabaseId}/documents`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request) }).catch(() => null)
      if (!response) { toast.error('Brak połączenia z serwerem.'); return false }
      if (!response.ok) { toast.error(await readError(response, 'Nie udało się wystawić dokumentu.')); return false }
      const { document, resumed } = (await response.json()) as { document: FiscalReceipt; resumed?: boolean }
      if (resumed) markPrinting(document.id)
      if (resumed) toast('Dokańczam poprzedni, niewydrukowany paragon', { description: 'Najpierw wydrukuj albo anuluj zaległy dokument.' })
      return await printAndConfirm(document)
    } finally {
      setBusy(false)
    }
  }

  async function retry() {
    if (!pending || busy) return false
    if (pending.kind === 'receipt' && !adapter.fiscal) {
      toast.error(RECEIPT_REQUIRES_POSNET, { description: 'Dokończ wydruk na tablecie z kasą albo anuluj zaległy paragon.' })
      return false
    }
    setBusy(true)
    markPrinting(pending.id)
    try { return await printAndConfirm(pending) } finally { setBusy(false) }
  }

  /**
   * Operator checked the paper and the document is NOT there: fully reset the tablet's print queue
   * (cancels an unfinished transaction on POSNET, clears the stuck journal) and print it again.
   * The bridge still refuses to print an ID it has recorded as completed, so this cannot double a finished receipt.
   */
  async function resetAndReprint() {
    if (!pending || busy) return false
    if (pending.kind === 'receipt' && !adapter.fiscal) {
      toast.error(RECEIPT_REQUIRES_POSNET, { description: 'Dokończ wydruk na tablecie z kasą albo anuluj zaległy paragon.' })
      return false
    }
    const document = pending
    setBusy(true)
    markPrinting(document.id)
    try {
      if (isRealNativeAndroid()) {
        try {
          await PosnetPrinter.resetPendingPrintLock()
        } catch (error) {
          setFailedHere(document.id, true)
          toastPrinterError(error, 'Nie udało się zresetować kolejki drukarki.', 'Spróbuj jeszcze raz. Jeśli to nie pomaga, zaktualizuj aplikację na tablecie.')
          return false
        }
        window.dispatchEvent(new Event('posnet-footer-configuration-changed'))
      }
      setRecoveryStatus(null)
      return await printAndConfirm(document)
    } finally {
      setBusy(false)
    }
  }

  async function forceRetry() {
    const printAgain = adapter.forceRetryReceipt
    if (!pending || pending.kind !== 'receipt' || !printAgain || busy) return false
    setBusy(true)
    markPrinting(pending.id)
    try {
      return await printAndConfirm(pending, () => printAgain(pending))
    } finally {
      setBusy(false)
    }
  }

  async function discard() {
    if (!pending || busy) return false
    setBusy(true)
    try {
      if (adapter.canVoidDocument) {
        try {
          if (!(await adapter.canVoidDocument(pending.id))) {
            toast.error('Nie można bezpiecznie anulować dokumentu.', { description: 'Drukarka może już przetwarzać paragon. Odzyskaj wynik wydruku albo sprawdź kasę przed dalszym działaniem.' })
            return false
          }
        } catch (error) {
          toastPrinterError(error, 'Nie udało się sprawdzić stanu drukarki.')
          return false
        }
      }
      const response = await fetch(`/api/workshop/documents/${pending.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'void' }) }).catch(() => null)
      if (!response?.ok) { toast.error(response ? await readError(response, 'Nie udało się anulować dokumentu.') : 'Brak połączenia z serwerem.'); return false }
      setPending(null)
      toast('Dokument anulowany', { description: 'Pozycje wróciły do rozliczenia.' })
      return true
    } finally {
      setBusy(false)
    }
  }

  /** Operator saw the receipt on paper: record it as printed without sending anything to the printer. */
  async function confirmPrinted() {
    if (!pending || busy) return false
    setBusy(true)
    try {
      const response = await fetch(`/api/workshop/documents/${pending.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'printed' }) }).catch(() => null)
      if (!response?.ok) { toast.error(response ? await readError(response, 'Nie udało się zapisać potwierdzenia.') : 'Brak połączenia z serwerem.'); return false }
      setFailedHere(pending.id, false)
      setPending(null)
      setRecoveryStatus(null)
      toast.success(`Zapisano: ${pending.kind === 'refund' ? 'zwrot' : 'paragon'} ${pending.orderNumber} wydrukowany`)
      return true
    } finally {
      setBusy(false)
    }
  }

  return {
    adapter,
    pending,
    confirmPrinted,
    busy,
    recoveryStatus,
    /** Receipts may only go to a real fiscal device (POSNET via the Android bridge); training mode never prints. */
    receiptsAllowed: Boolean(sandbox) || adapter.fiscal,
    canForceRetry: Boolean(pending && recoveryStatus?.matchesDocument && recoveryStatus.recoverable && adapter.forceRetryReceipt),
    issue,
    retry,
    resetAndReprint,
    forceRetry,
    discard,
    reset: () => setPending(null),
  }
}
