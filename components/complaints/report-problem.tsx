'use client'

import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { CircleAlert, Clock3, MessageCircle } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { COMPLAINT_BODY_MAX, COMPLAINT_CATEGORIES, complaintCategoryLabel, describeCompensation, type ComplaintCategory, type CustomerComplaint } from '@/lib/order-complaints'
import { complaintKey, orderAuthHeaders, readError } from '@/lib/order-complaints-client'
import { cn } from '@/lib/utils'

const fieldClass = 'min-h-11 w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring sm:text-sm'

/** "Coś nie tak z zamówieniem?" – opens the report form. Guests also leave contact details. */
export function ReportProblemButton({ orderId, number, guest = false, onReported, className }: {
  orderId: string
  number: number | string
  guest?: boolean
  onReported?: (complaint: CustomerComplaint) => void
  className?: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn('inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}
      >
        <CircleAlert className="size-4 text-primary" aria-hidden="true" />
        Coś nie tak z zamówieniem?
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
          <DialogTitle>Coś nie tak z zamówieniem #{number}?</DialogTitle>
          <DialogDescription className="text-pretty leading-relaxed">
            Opisz, co się stało. Obsługa zobaczy zgłoszenie od razu i odpowie w czacie zamówienia. Zgłoszenie jest ważne 48 godzin.
          </DialogDescription>
          {open && <ReportForm orderId={orderId} guest={guest} onDone={(complaint) => { setOpen(false); onReported?.(complaint) }} />}
        </DialogContent>
      </Dialog>
    </>
  )
}

function ReportForm({ orderId, guest, onDone }: { orderId: string; guest: boolean; onDone: (complaint: CustomerComplaint) => void }) {
  const [category, setCategory] = useState<ComplaintCategory | null>(null)
  const [body, setBody] = useState('')
  const [contact, setContact] = useState({ name: '', phone: '', email: '' })
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (pending) return
    if (!category) { setError('Wybierz, co było nie tak.'); return }
    setPending(true)
    setError(null)
    const response = await fetch(complaintKey(orderId), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...orderAuthHeaders(orderId) },
      body: JSON.stringify({ category, body, ...(guest ? contact : {}) }),
    }).catch(() => null)
    setPending(false)
    if (!response?.ok) { setError(await readError(response)); return }
    const { complaint } = (await response.json()) as { complaint: CustomerComplaint }
    toast.success('Zgłoszenie wysłane. Odpowiemy w czacie zamówienia.')
    onDone(complaint)
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold text-foreground">Co było nie tak?</legend>
        <div className="flex flex-wrap gap-2">
          {COMPLAINT_CATEGORIES.map((item) => (
            <label key={item.value} className={cn('inline-flex min-h-10 cursor-pointer items-center rounded-full border px-3.5 text-sm font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring', category === item.value ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:bg-muted')}>
              <input type="radio" name="category" value={item.value} checked={category === item.value} onChange={() => setCategory(item.value)} className="sr-only" />
              {item.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={`complaint-body-${orderId}`} className="text-sm font-semibold text-foreground">Opisz krótko</label>
        <textarea id={`complaint-body-${orderId}`} value={body} onChange={(event) => setBody(event.target.value)} rows={4} maxLength={COMPLAINT_BODY_MAX} required minLength={5}
          placeholder="Np. zabrakło frytek w zestawie" className={cn(fieldClass, 'resize-none leading-relaxed')} />
      </div>

      {guest && (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-pretty text-sm leading-relaxed text-muted-foreground">Nie masz konta Yummy Club, więc podaj kontakt – bez tego nie możemy obsłużyć zgłoszenia.</legend>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`complaint-name-${orderId}`} className="text-sm font-semibold text-foreground">Imię</label>
            <input id={`complaint-name-${orderId}`} value={contact.name} onChange={(event) => setContact({ ...contact, name: event.target.value })} required autoComplete="given-name" maxLength={80} className={fieldClass} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`complaint-phone-${orderId}`} className="text-sm font-semibold text-foreground">Telefon</label>
            <input id={`complaint-phone-${orderId}`} type="tel" value={contact.phone} onChange={(event) => setContact({ ...contact, phone: event.target.value })} required autoComplete="tel" maxLength={20} className={fieldClass} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`complaint-email-${orderId}`} className="text-sm font-semibold text-foreground">E-mail</label>
            <input id={`complaint-email-${orderId}`} type="email" value={contact.email} onChange={(event) => setContact({ ...contact, email: event.target.value })} required autoComplete="email" maxLength={120} className={fieldClass} />
          </div>
        </fieldset>
      )}

      {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">{error}</p>}
      <button type="submit" disabled={pending} className="min-h-11 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50">
        {pending ? 'Wysyłanie…' : 'Wyślij zgłoszenie'}
      </button>
    </form>
  )
}

const formatDateTime = (value: string) => new Date(value).toLocaleString('pl-PL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' })

/** Compact order card once a problem was reported: status, outcome and a way into the chat. */
export function ComplaintStatusCard({ number, complaint, onOpenChat, unread = 0 }: { number: number | string; complaint: CustomerComplaint; onOpenChat: () => void; unread?: number }) {
  const open = complaint.status === 'open'
  const outcome = describeCompensation(complaint.resolution, complaint.detail)
  return (
    <section aria-label={`Zgłoszenie do zamówienia #${number}`} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-card-foreground">
      <div className="flex items-start gap-3">
        <span className={cn('grid size-10 shrink-0 place-items-center rounded-full', open ? 'bg-primary/10 text-primary' : 'bg-muted text-foreground')}>
          {open ? <Clock3 className="size-5" aria-hidden="true" /> : <CircleAlert className="size-5" aria-hidden="true" />}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Zamówienie #{number}</p>
          <p className="text-pretty font-semibold leading-snug text-foreground">
            {open ? 'Zgłoszenie w weryfikacji' : complaint.status === 'rejected' ? 'Zgłoszenie rozpatrzone' : 'Zgłoszenie rozwiązane'}
          </p>
          <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
            {open ? `${complaintCategoryLabel(complaint.category)} · obsługa odpowie w czacie` : outcome ?? 'Szczegóły w czacie'}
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
