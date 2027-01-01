'use client'

import { formatOrderNumber } from '@/lib/order-number'
import { useState, type ReactNode } from 'react'
import { ArrowRight, CircleAlert, Clock3, MessageCircle, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { OrderChatPanel, useVisualViewportMetrics } from '@/components/chat/order-chat'
import { ReportForm } from '@/components/complaints/report-form'
import { useBackButtonClose } from '@/lib/use-back-button-close'
import { useRestaurantStatus } from '@/lib/use-restaurant-status'
import { isWithinHours, nextOpening } from '@/lib/restaurant-status'
import { complaintCategoryLabel, describeCompensation, type CustomerComplaint } from '@/lib/order-complaints'
import { cn } from '@/lib/utils'

/** "Coś nie tak z zamówieniem?" - opens a clean help dialog matching the chat UI (quick chat or problem report). */
export function ReportProblemButton({ orderId, number, guest = false, asCustomer = false, unread = 0, label = 'Coś nie tak z zamówieniem?', iconClassName = 'size-4 text-primary', onReported, onChatClosed, className }: {
  orderId: string
  number: number | string
  guest?: boolean
  asCustomer?: boolean
  unread?: number
  label?: ReactNode
  iconClassName?: string
  onReported?: (complaint: CustomerComplaint) => void
  onChatClosed?: () => void
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<'help' | 'chat'>('help')
  useBackButtonClose(open, (next) => {
    if (!next) {
      if (view === 'chat') onChatClosed?.()
      setView('help')
    }
    setOpen(next)
  })
  const closeChatView = () => {
    setView('help')
    onChatClosed?.()
  }
  useBackButtonClose(open && view === 'chat', (next) => {
    if (!next) closeChatView()
  })
  const viewport = useVisualViewportMetrics(open && view === 'chat')
  const { status: restaurant } = useRestaurantStatus({ enabled: open })

  const restaurantOpen = !restaurant
    ? true
    : restaurant.dayOpen && (!restaurant.autoHours || restaurant.overrideActive || isWithinHours(restaurant.openingHours, new Date(), 0))
  const nextOpen = restaurant && !restaurantOpen ? nextOpening(restaurant.openingHours) : null

  const openChat = () => {
    if (!restaurantOpen) return
    setView('chat')
  }

  return (
    <>
      <button
        type="button"
        onClick={() => { setView('help'); setOpen(true) }}
        className={cn('relative inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-bold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}
      >
        <CircleAlert className={iconClassName} aria-hidden="true" />
        <span className="truncate">{label}</span>
        {unread > 0 && (
          <span className="grid min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-extrabold tabular-nums text-primary-foreground">
            {unread}
          </span>
        )}
      </button>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next && view === 'chat') onChatClosed?.()
          if (!next) setView('help')
          setOpen(next)
        }}
      >
        <DialogContent
          showCloseButton={false}
          style={view === 'chat' && viewport.height ? { height: `${viewport.height}px` } : undefined}
          className={cn(
            'left-0 top-0 flex h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 bg-white p-0 pt-[env(safe-area-inset-top)] sm:left-1/2 sm:top-1/2 sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[22px] sm:border sm:border-zinc-200/80 sm:pt-0 sm:shadow-2xl',
            view === 'chat' ? 'sm:h-[min(680px,85dvh)]' : 'sm:h-auto sm:max-h-[min(680px,88dvh)]',
          )}
        >
          {view === 'chat' && open ? (
            <>
              <DialogTitle className="sr-only">Czat o zamówieniu {formatOrderNumber(number)}</DialogTitle>
              <DialogDescription className="sr-only">Wiadomości między klientem a Yummy.</DialogDescription>
              <div className="flex min-h-0 flex-1 flex-col animate-in fade-in slide-in-from-bottom-4 duration-200 motion-reduce:animate-none">
                <OrderChatPanel
                  orderId={orderId}
                  asCustomer={asCustomer}
                  keyboardOpen={viewport.keyboardOpen}
                  onClose={closeChatView}
                  titleAs="p"
                />
              </div>
            </>
          ) : null}

          <div className={cn('min-h-0 flex-1 flex-col', view === 'chat' ? 'hidden' : 'flex')}>
            <header className="flex shrink-0 items-center gap-2.5 border-b border-zinc-100 bg-white px-4 py-3">
              <img
                src="/icon.png"
                alt=""
                width={36}
                height={36}
                className="size-9 shrink-0 rounded-full object-cover ring-1 ring-zinc-200/80"
              />
              <div className="min-w-0 flex-1">
                <DialogTitle className="truncate text-[16px] font-semibold leading-tight tracking-tight text-zinc-900">
                  Pomoc · Zamówienie {formatOrderNumber(number)}
                </DialogTitle>
                <DialogDescription className="truncate text-xs text-zinc-500">
                  Napisz na czacie lub zgłoś problem
                </DialogDescription>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Zamknij okno pomocy"
                className="-mr-1.5 grid size-8 shrink-0 place-items-center rounded-full text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </header>

            {open && (
              <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto overscroll-contain bg-zinc-50/60 p-4 pb-[max(env(safe-area-inset-bottom),1rem)]">
                <button
                  type="button"
                  disabled={!restaurantOpen}
                  onClick={openChat}
                  className={cn(
                    'group flex w-full items-center gap-3.5 rounded-2xl p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2',
                    restaurantOpen
                      ? 'bg-ink text-ink-foreground shadow-sm hover:bg-ink/90 focus-visible:ring-ink focus-visible:ring-offset-2 active:scale-[0.99]'
                      : 'cursor-not-allowed border border-zinc-200/80 bg-zinc-200/65 text-zinc-500',
                  )}
                >
                  <span
                    className={cn(
                      'relative grid size-11 shrink-0 place-items-center rounded-full',
                      restaurantOpen ? 'bg-white/15 text-white' : 'bg-zinc-300/70 text-zinc-500',
                    )}
                  >
                    <MessageCircle className="size-5" aria-hidden="true" />
                    {restaurantOpen && (
                      <span className="absolute -right-0.5 -top-0.5 flex size-3.5 items-center justify-center rounded-full bg-ink" aria-hidden="true">
                        <span className="absolute inline-flex size-2.5 animate-ping rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex size-2.5 rounded-full bg-emerald-500" />
                      </span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-sm font-extrabold">
                      {restaurantOpen ? 'Napisz na czacie z lokalem' : 'Czat po zamknięciu lokalu'}
                      {restaurantOpen && unread > 0 && (
                        <span className="grid min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-extrabold tabular-nums text-primary-foreground">
                          {unread}
                        </span>
                      )}
                    </span>
                    <span className={cn('mt-0.5 block text-xs leading-snug', restaurantOpen ? 'text-white/75' : 'text-zinc-500')}>
                      {restaurantOpen
                        ? 'Najszybsza droga - odpisujemy na żywo w sprawie zamówienia.'
                        : nextOpen
                          ? `Lokal jest zamknięty (otwieramy ${nextOpen.day} o ${nextOpen.time}). Wyślij zgłoszenie poniżej.`
                          : 'Lokal jest teraz zamknięty. Wyślij zgłoszenie poniżej.'}
                    </span>
                  </span>
                  {restaurantOpen && (
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/10 text-white transition-transform group-hover:translate-x-0.5">
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </span>
                  )}
                </button>

                <div className="rounded-2xl border border-zinc-200/80 bg-white p-4">
                  <div className="mb-3">
                    <h3 className="text-sm font-bold text-zinc-900">Zgłoś brak lub problem z zamówieniem</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-zinc-500">
                      Wybierz, co się stało - zgłoszenie obsłużymy najpóźniej do 48h.
                    </p>
                  </div>
                  <ReportForm orderId={orderId} guest={guest} asCustomer={asCustomer} onDone={(complaint) => { setOpen(false); onReported?.(complaint) }} />
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

const formatDateTime = (value: string) => new Date(value).toLocaleString('pl-PL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' })

/** Compact order card once a problem was reported: status, outcome and a way into the chat. */
export function ComplaintStatusCard({ number, complaint, onOpenChat, unread = 0 }: { number: number | string; complaint: CustomerComplaint; onOpenChat: () => void; unread?: number }) {
  const open = complaint.status === 'open'
  const outcome = describeCompensation(complaint.resolution, complaint.detail)
  return (
    <section aria-label={`Zgłoszenie do zamówienia ${formatOrderNumber(number)}`} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-card-foreground">
      <div className="flex items-start gap-3">
        <span className={cn('grid size-10 shrink-0 place-items-center rounded-full', open ? 'bg-primary/10 text-primary' : 'bg-muted text-foreground')}>
          {open ? <Clock3 className="size-5" aria-hidden="true" /> : <CircleAlert className="size-5" aria-hidden="true" />}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Zamówienie {formatOrderNumber(number)}</p>
          <p className="text-pretty font-semibold leading-snug text-foreground">
            {open ? 'Zgłoszenie w weryfikacji' : complaint.status === 'rejected' ? 'Zgłoszenie rozpatrzone' : 'Zgłoszenie rozwiązane'}
          </p>
          <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
            {open ? `${complaintCategoryLabel(complaint.category)} · obsłużymy najpóźniej do 48 h` : outcome ?? 'Szczegóły w czacie'}
          </p>
          {!open && complaint.detail.code && (
            <p className="mt-1 text-sm text-foreground">Kod: <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono font-bold tracking-wider">{complaint.detail.code}</span></p>
          )}
          <p className="mt-1 text-xs text-muted-foreground">Ważne do {formatDateTime(complaint.expiresAt)}</p>
        </div>
      </div>
      <button type="button" onClick={onOpenChat} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
        <MessageCircle className="size-4" aria-hidden="true" />
        {open ? 'Otwórz czat zgłoszenia' : 'Zobacz odpowiedź'}
        {unread > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-primary-foreground px-1.5 text-xs font-bold text-primary">{unread}</span>}
      </button>
    </section>
  )
}
