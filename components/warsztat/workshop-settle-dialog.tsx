'use client'

import { useCallback, useState, type ReactNode } from 'react'
import { AlertTriangle, Check, CircleCheck, FileCheck2, LoaderCircle, Pencil, Printer, ReceiptText, RotateCw, Send, Trash2, Wallet, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { hasPendingReceipt, hasUnbilledItems, isOrderPaid, receiptedQuantity, type KitchenOrder } from './order-data'
import { PaymentPanel } from './workshop-payment-dialog'
import { PrintPanel } from './workshop-print-dialog'
import { useDialogSession } from './use-dialog-session'
import { useBackButtonClose } from '@/lib/use-back-button-close'
import { SettleOrderSummary } from './workshop-settle-order-summary'
import { KsefInvoiceDialog } from './ksef/ksef-invoice-dialog'
import { useKsefCanSend } from './ksef/use-ksef-alert-count'
import { buildKsefLinesFromOrder } from '@/lib/ksef-xml'
import {
  KSEF_PAYMENT_LABELS,
  isValidPolishNip,
  normalizeNip,
  type KsefInvoiceSummary,
  type KsefPaymentMethod,
} from '@/lib/ksef-types'

export type SettleMode = 'pay-and-print' | 'pay' | 'print' | 'ksef'

type ModeOption = { mode: SettleMode; label: string; hint: string; icon: LucideIcon; disabledHint?: string }

/** What the order still needs decides which options make sense and which one is picked first. */
function settleOptions(order: KitchenOrder) {
  const unbilled = hasUnbilledItems(order)
  const anyReceipted = order.items.some((item) => receiptedQuantity(item) > 0)
  const ksefIssued = Boolean(order.ksefInvoiceNumber)
  const paid = isOrderPaid(order)
  const payable = order.status !== 'cancelled' || paid
  const pendingReceipt = hasPendingReceipt(order)
  const showKsefTab =
    Boolean(order.databaseId) &&
    order.status !== 'cancelled' &&
    !anyReceipted &&
    (ksefIssued || Boolean(order.buyerInvoiceRequested))

  const options: ModeOption[] = [
    {
      mode: 'pay-and-print',
      label: 'Opłać + paragon',
      hint: 'Płatność i paragon w jednym kroku',
      icon: ReceiptText,
      disabledHint: ksefIssued
        ? 'Faktura KSeF - bez paragonu'
        : pendingReceipt
        ? 'Paragon czeka na wydruk'
        : paid
        ? 'Już opłacone'
        : !unbilled
        ? 'Paragon już wydany'
        : !payable
        ? 'Zamówienie anulowane'
        : undefined,
    },
    ...(showKsefTab
      ? [{
          mode: 'ksef' as const,
          label: 'Faktura KSeF',
          hint: ksefIssued ? order.ksefInvoiceNumber! : 'Bez drukowania paragonu',
          icon: FileCheck2,
        }]
      : []),
    {
      mode: 'pay',
      label: paid ? 'Płatność' : 'Tylko opłać',
      hint: paid ? 'Szczegóły lub cofnięcie płatności' : 'Bez drukowania paragonu',
      icon: Wallet,
      disabledHint: !payable ? 'Zamówienie anulowane' : undefined,
    },
    {
      mode: 'print',
      label: pendingReceipt ? 'Ponów paragon' : 'Tylko paragon',
      hint: pendingReceipt ? 'Niewydrukowany - ponów lub anuluj' : 'Nie oznacza jako opłacone',
      icon: Printer,
      disabledHint: ksefIssued
        ? 'Faktura KSeF - bez paragonu'
        : !unbilled && !pendingReceipt
        ? 'Paragon już wydany'
        : undefined,
    },
  ]
  const initial: SettleMode = pendingReceipt
    ? 'print'
    : showKsefTab
    ? 'ksef'
    : unbilled && !paid && payable
    ? 'pay-and-print'
    : unbilled && paid
    ? 'print'
    : 'pay'
  return { options, initial }
}

function ModeSwitcher({ options, value, locked, onChange }: { options: ModeOption[]; value: SettleMode; locked: boolean; onChange: (mode: SettleMode) => void }) {
  const gridClass = options.length === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'
  return <div role="radiogroup" aria-label="Sposób rozliczenia" className={cn('grid gap-2', gridClass)}>
    {options.map((option) => {
      const selected = value === option.mode
      const disabled = !!option.disabledHint || (locked && !selected)
      const primary = option.mode === 'pay-and-print'
      return <button key={option.mode} type="button" role="radio" aria-checked={selected} disabled={disabled} onClick={() => onChange(option.mode)}
        className={cn(
          'flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-xl border-2 px-2 py-2 text-center transition-colors duration-100 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45 md:flex-row md:justify-start md:gap-2.5 md:px-2.5 md:text-left',
          primary
            ? selected ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-emerald-300 bg-emerald-50 text-emerald-900 enabled:hover:bg-emerald-100'
            : selected ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-card text-foreground enabled:hover:bg-muted',
        )}>
        <option.icon className="size-5 shrink-0" aria-hidden="true" />
        <span className="flex min-w-0 flex-col">
          <span className="text-[12px] font-bold leading-tight md:text-[13px]">{option.label}</span>
          <span className={cn('text-[10px] leading-snug', primary && selected ? 'text-emerald-50' : 'text-muted-foreground')}>{option.disabledHint ?? option.hint}</span>
        </span>
      </button>
    })}
  </div>
}

function SettleKsefPanel({
  order,
  switcher,
  onLockChange,
  onClose,
}: {
  order: KitchenOrder
  switcher: ReactNode
  onLockChange: (locked: boolean) => void
  onClose: () => void
}) {
  const paid = isOrderPaid(order)
  const ksefIssued = Boolean(order.ksefInvoiceNumber)
  const defaultMethod: KsefPaymentMethod =
    order.paymentMethod === 'cash' || order.preferredPayment === 'cash'
      ? 'cash'
      : order.paymentMethod === 'transfer'
      ? 'transfer'
      : 'card'

  const canSendNow = useKsefCanSend(!ksefIssued)
  const [buyerNip, setBuyerNip] = useState(order.buyerNip ?? '')
  const [buyerName, setBuyerName] = useState(order.buyerName ?? '')
  const [buyerEmail, setBuyerEmail] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<KsefPaymentMethod>(defaultMethod)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fullFormOpen, setFullFormOpen] = useState(false)

  const nipDigits = normalizeNip(buyerNip)
  const nipError = buyerNip.trim().length > 0 && !isValidPolishNip(buyerNip)

  const handleSend = async () => {
    setError(null)
    if (canSendNow === false) {
      const msg = 'KSeF nie jest skonfigurowany. Uzupełnij dane firmy i token w: Ustawienia -> KSeF.'
      toast.error(msg)
      setError(msg)
      return
    }
    if (!isValidPolishNip(nipDigits)) {
      setError('Wpisz poprawny 10-cyfrowy NIP firmy.')
      return
    }
    if (buyerName.trim().length < 2) {
      setError('Wpisz nazwę firmy nabywcy.')
      return
    }
    const lines = buildKsefLinesFromOrder({
      items: order.items,
      discount: order.discount,
      deliveryFee: order.deliveryFee,
      paymentMethod,
    })
    if (lines.length === 0) {
      setError('Zamówienie nie ma pozycji do zafakturowania.')
      return
    }
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })
    setBusy(true)
    onLockChange(true)
    try {
      const response = await fetch('/api/workshop/ksef/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: order.databaseId ?? null,
          orderNumber: Number.parseInt(order.id.replace(/\D/g, ''), 10) || null,
          buyerNip: nipDigits,
          buyerName: buyerName.trim(),
          buyerEmail: buyerEmail.trim(),
          issueDate: today,
          saleDate: today,
          paymentMethod,
          paid: true,
          markPaid: !paid,
          lines,
          sendNow: true,
        }),
      })
      const payload = (await response.json().catch(() => ({}))) as { invoice?: KsefInvoiceSummary; error?: string }
      if (!response.ok) {
        throw new Error(payload.error ?? 'Nie udało się wysłać faktury do KSeF.')
      }
      toast.success(
        payload.invoice?.status === 'accepted'
          ? `Faktura ${payload.invoice.invoiceNumber} przyjęta w KSeF`
          : `Faktura ${payload.invoice?.invoiceNumber} wysłana do KSeF`,
      )
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Nie udało się wysłać faktury do KSeF.')
    } finally {
      setBusy(false)
      onLockChange(false)
    }
  }

  return <>
    {switcher}
    {ksefIssued ? (
      <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950 md:mt-2">
        <div className="flex items-start gap-3">
          <CircleCheck className="mt-0.5 size-6 shrink-0 text-emerald-600" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-base font-extrabold">Faktura {order.ksefInvoiceNumber} w KSeF</p>
            <p className="mt-0.5 text-xs text-emerald-900">
              {order.buyerName ? `${order.buyerName} · ` : ''}
              {order.buyerNip ? `NIP ${order.buyerNip}` : ''}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-emerald-900">
              Nie drukuj paragonu ani kodu QR - faktura B2B trafiła już bezpośrednio do KSeF. Zwrot wykonasz przyciskiem „Zwrot” (wystawi korektę KOR).
            </p>
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button type="button" onClick={onClose}>Zamknij</Button>
        </div>
      </div>
    ) : (
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto md:pr-1">
        {error && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
            {error}
          </p>
        )}

        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs leading-snug text-emerald-950">
          Bez paragonu fiskalnego. Faktura trafi bezpośrednio do KSeF i zamówienie zostanie oznaczone jako opłacone.
        </div>

        <div className="grid gap-3 rounded-xl border border-border bg-muted/30 p-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
            NIP firmy *
            <input
              value={buyerNip}
              onChange={(e) => setBuyerNip(e.target.value)}
              inputMode="numeric"
              placeholder="np. 6423234493"
              className={cn(
                'h-10 rounded-lg border bg-background px-3 text-sm font-normal text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring',
                nipError ? 'border-red-400' : 'border-border',
              )}
            />
            {nipError && <span className="text-[11px] text-red-600">Niepoprawny NIP (suma kontrolna).</span>}
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
            Nazwa firmy *
            <input
              value={buyerName}
              onChange={(e) => setBuyerName(e.target.value)}
              placeholder="np. Firma Sp. z o.o."
              className="h-10 rounded-lg border border-border bg-background px-3 text-sm font-normal text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground sm:col-span-2">
            E-mail firmy (opcjonalnie)
            <input
              type="email"
              value={buyerEmail}
              onChange={(e) => setBuyerEmail(e.target.value)}
              placeholder="faktury@firma.pl"
              className="h-10 rounded-lg border border-border bg-background px-3 text-sm font-normal text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-muted-foreground">
            {paid ? 'Forma płatności na fakturze (już opłacone)' : 'Jak klient płaci?'}
          </span>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(KSEF_PAYMENT_LABELS) as KsefPaymentMethod[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setPaymentMethod(m)}
                className={cn(
                  'h-10 rounded-lg border text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  paymentMethod === m
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-card text-foreground hover:bg-muted',
                )}
              >
                {KSEF_PAYMENT_LABELS[m]}
              </button>
            ))}
          </div>
        </div>

        {canSendNow === false && (
          <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
            KSeF nie jest jeszcze skonfigurowany. Uzupełnij dane firmy i token w: Ustawienia -&gt; KSeF.
          </p>
        )}

        <div className="mt-auto flex flex-col gap-2 pt-2">
          <Button
            type="button"
            className="h-14 w-full bg-emerald-600 text-base font-bold text-white hover:bg-emerald-700"
            disabled={busy || canSendNow === null}
            onClick={() => void handleSend()}
          >
            {busy ? <LoaderCircle className="mr-2 size-5 animate-spin" aria-hidden="true" /> : <Send className="mr-2 size-5" aria-hidden="true" />}
            {busy ? 'Wysyłanie do KSeF...' : paid ? 'Wyślij fakturę do KSeF' : 'Opłać i wyślij fakturę KSeF'}
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setFullFormOpen(true)}>
            Otwórz pełny formularz faktury (edycja pozycji)
          </Button>
        </div>
      </div>
    )}
    {fullFormOpen && (
      <KsefInvoiceDialog
        open={fullFormOpen}
        onOpenChange={setFullFormOpen}
        canSendNow={Boolean(canSendNow)}
        onCreated={() => onClose()}
        initial={{
          orderId: order.databaseId ?? null,
          orderNumber: Number.parseInt(order.id.replace(/\D/g, ''), 10) || null,
          buyerNip,
          buyerName,
          buyerEmail,
          paymentMethod,
          markPaid: !paid,
          lines: buildKsefLinesFromOrder({
            items: order.items,
            discount: order.discount,
            deliveryFee: order.deliveryFee,
            paymentMethod,
          }),
        }}
      />
    )}
  </>
}

type SettleDialogProps = {
  order: KitchenOrder | null
  onClose: () => void
  /** Notified when the printer fails; the handler decides whether to leave the dialog or keep the retry inside it. */
  onPrintFailed?: () => void
  /** A „Dodaj i rozlicz” order that is still being saved in the background (or whose save failed). */
  saveState?: SaveState | null
  onRetrySave?: () => void
  onEditDraft?: () => void
  onDiscardDraft?: () => void
}

export type SaveState = { status: 'saving' } | { status: 'error'; error: string }

/** One „Rozlicz” entry point that hosts the existing payment and receipt flows side by side. */
export function WorkshopSettleDialog(props: SettleDialogProps) {
  const { current, open, session } = useDialogSession(props.order)
  return <SettleDialog key={session} {...props} order={current} open={open} />
}

const pillClass = 'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold'

/** Lives in the header row and never exceeds the title's height, so appearing or disappearing never resizes the dialog. */
function SaveStatus({ state, saved, onRetry, onEdit, onDiscard }: { state: SaveState | null; saved: boolean; onRetry?: () => void; onEdit?: () => void; onDiscard?: () => void }) {
  if (state?.status === 'saving') return <span role="status" className={cn(pillClass, 'border-amber-200 bg-amber-50 text-amber-900')}>
    <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />Zapisuję…
  </span>
  if (state?.status === 'error') return <div role="alert" className="flex shrink-0 items-center gap-1.5">
    <span className={cn(pillClass, 'border-red-200 bg-red-50 text-red-900')} title={`${state.error} Dane są bezpieczne na tym urządzeniu.`}>
      <AlertTriangle className="size-3.5" aria-hidden="true" />Nie zapisano
      <span className="sr-only">: {state.error} Dane są bezpieczne na tym urządzeniu.</span>
    </span>
    {onDiscard && <Button type="button" size="sm" variant="outline" className="h-7 border-red-200 px-2 text-red-700 hover:bg-red-50 hover:text-red-800" onClick={onDiscard} aria-label="Usuń niezapisane zamówienie"><Trash2 data-icon="inline-start" /><span className="hidden sm:inline">Usuń</span></Button>}
    {onEdit && <Button type="button" size="sm" variant="outline" className="h-7 px-2" onClick={onEdit} aria-label="Popraw zamówienie"><Pencil data-icon="inline-start" /><span className="hidden sm:inline">Popraw</span></Button>}
    {onRetry && <Button type="button" size="sm" className="h-7 px-2" onClick={onRetry} aria-label="Ponów zapis"><RotateCw data-icon="inline-start" /><span className="hidden sm:inline">Ponów</span></Button>}
  </div>
  if (saved) return <span role="status" className={cn(pillClass, 'border-emerald-200 bg-emerald-50 text-emerald-800')}>
    <Check className="size-3.5" aria-hidden="true" />Zapisano
  </span>
  return null
}

function SettleDialog({ order, open, onClose, onPrintFailed, saveState, onRetrySave, onEditDraft, onDiscardDraft }: SettleDialogProps & { open: boolean }) {
  const { options, initial } = order ? settleOptions(order) : { options: [], initial: 'pay' as SettleMode }
  const [mode, setMode] = useState<SettleMode>(initial)
  const [locked, setLocked] = useState(false)
  const onLockChange = useCallback((next: boolean) => setLocked(next), [])
  useBackButtonClose(open, (next) => { if (!next && !locked) onClose() })
  // A „Dodaj i rozlicz” order starts as a local copy; this instance is keyed per open, so the first value is the opening one.
  const [startedUnsaved] = useState(() => Boolean(order && !order.databaseId))
  // Keep the last save state during the close fade so the header doesn't change while the dialog disappears.
  const [frozenSave, setFrozenSave] = useState(saveState ?? null)
  if (open && frozenSave !== (saveState ?? null)) setFrozenSave(saveState ?? null)
  const shownSave = open ? saveState ?? null : frozenSave

  const switcher = <ModeSwitcher options={options} value={mode} locked={locked} onChange={setMode} />
  const hasKsefTab = options.some((option) => option.mode === 'ksef')
  const anyReceipted = Boolean(order?.items.some((item) => receiptedQuantity(item) > 0))
  const canToggleKsef = Boolean(!hasKsefTab && order && order.databaseId && order.status !== 'cancelled' && !anyReceipted && !order.ksefInvoiceNumber)
  const ksefSwitchBar = canToggleKsef && !locked ? (
    <label className={cn(
      'flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-colors',
      mode === 'ksef' ? 'border-primary/40 bg-primary/5 text-primary' : 'border-border bg-card text-foreground hover:bg-muted/60',
    )}>
      <input
        type="checkbox"
        checked={mode === 'ksef'}
        onChange={(event) => setMode(event.target.checked ? 'ksef' : 'pay-and-print')}
        className="size-4 shrink-0 accent-primary"
      />
      <FileCheck2 className="size-4 shrink-0 text-primary" aria-hidden="true" />
      <span>Faktura KSeF</span>
    </label>
  ) : null
  const combinedSwitcher = ksefSwitchBar ? <div className="flex flex-col gap-2">{switcher}{ksefSwitchBar}</div> : switcher
  // The order form vanishes in the same frame, so a fade-in here would flash the page underneath.
  const instant = startedUnsaved ? 'data-open:animate-none' : undefined

  return <Dialog open={open} onOpenChange={(next) => { if (!next && !locked) onClose() }}>
    <DialogContent overlayClassName={cn('max-md:backdrop-blur-none max-md:supports-backdrop-filter:backdrop-blur-none', instant)} className={cn('workshop-dashboard fixed inset-0 top-0 left-0 flex h-[100dvh] max-h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-3 overflow-y-auto overscroll-contain rounded-none border-0 p-4 pb-[max(env(safe-area-inset-bottom),1rem)] pt-[max(env(safe-area-inset-top),0.875rem)] ring-0 data-open:zoom-in-100 data-closed:zoom-out-100 md:top-1/2 md:left-1/2 md:h-[min(calc((100dvh-2rem)/var(--ui-zoom,1)),46rem)] md:max-h-[calc((100dvh-1.5rem)/var(--ui-zoom,1))] md:w-[calc((100vw-1.5rem)/var(--ui-zoom,1))] md:max-w-5xl md:-translate-x-1/2 md:-translate-y-1/2 md:gap-4 md:overflow-hidden md:rounded-xl md:border md:p-4 md:ring-1 md:ring-foreground/10 lg:max-w-6xl lg:p-5', instant)}>
      <DialogHeader className="min-h-7 flex-row items-center gap-2 pr-10 md:min-h-11 md:pr-14">
        <DialogTitle className="min-w-0 flex-1 truncate">{order && !order.databaseId ? 'Rozlicz nowe zamówienie' : `Rozlicz zamówienie ${order?.id ?? ''}`}</DialogTitle>
        <SaveStatus state={shownSave} saved={startedUnsaved && Boolean(order?.databaseId)} onRetry={onRetrySave} onEdit={onEditDraft} onDiscard={onDiscardDraft} />
      </DialogHeader>
      {order && <div className="flex flex-col gap-3 md:min-h-0 md:flex-1 lg:flex-row lg:gap-5">
        <SettleOrderSummary order={order} />
        <div className="flex min-w-0 flex-col gap-3 md:min-h-0 md:flex-1 md:gap-4">
          {mode === 'print'
            ? <PrintPanel order={order} onClose={onClose} embedded={{ switcher: combinedSwitcher, onLockChange, onPrintFailed }} />
            : mode === 'ksef'
            ? <SettleKsefPanel order={order} switcher={combinedSwitcher} onLockChange={onLockChange} onClose={onClose} />
            : <PaymentPanel order={order} onClose={onClose} embedded={{ mode, switcher: combinedSwitcher, onLockChange, onPrintFailed }} />}
        </div>
      </div>}
    </DialogContent>
  </Dialog>
}
