'use client'

import { useRef, useState, type FormEvent } from 'react'
import useSWR, { mutate as globalMutate } from 'swr'
import { useAutoResizeTextarea } from '@/lib/use-auto-resize-textarea'
import { toast } from 'sonner'
import { Check, ChevronRight, CircleAlert, Copy } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { CHAT_UNREAD_KEY, chatKey } from '@/lib/order-chat'
import { complaintCategoryLabel, describeCompensation, type ComplaintResolution, type StaffComplaint } from '@/lib/order-complaints'
import { complaintKey, readError } from '@/lib/order-complaints-client'
import { cn } from '@/lib/utils'

type Product = { id: string; name: string; price: number }

const OPTIONS: { value: ComplaintResolution; label: string; membersOnly?: boolean }[] = [
  { value: 'free_item', label: 'Produkt gratis' },
  { value: 'discount', label: 'Kod rabatowy' },
  { value: 'points', label: 'Stars', membersOnly: true },
  { value: 'reply', label: 'Tylko odpowiedź' },
  { value: 'reject', label: 'Odrzuć' },
]

const fieldClass = 'min-h-10 w-full rounded-lg border border-input bg-background px-3 text-base text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm'
const formatDateTime = (value: string) => new Date(value).toLocaleString('pl-PL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' })

const fetchProducts = async (url: string) => {
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok) throw new Error(String(response.status))
  return response.json() as Promise<{ products: Product[] }>
}

/**
 * Bar view of a problem report: one compact row above the messages (so the thread keeps its space on phones);
 * details, guest contact and the compensation picker open in a dialog.
 */
export function ComplaintPanel({ orderId, complaint }: { orderId: string; complaint: StaffComplaint }) {
  const open = complaint.status === 'open'
  const [dialogOpen, setDialogOpen] = useState(false)
  const outcome = describeCompensation(complaint.resolution, complaint.detail)

  return (
    <section aria-label="Zgłoszenie problemu" className={cn('flex shrink-0 items-center gap-2 border-b border-border px-4 py-2', open ? 'bg-primary/5' : 'bg-muted/50')}>
      <CircleAlert className={cn('size-4 shrink-0', open ? 'text-primary' : 'text-muted-foreground')} aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-semibold leading-tight text-foreground">
          {open ? complaintCategoryLabel(complaint.category) : outcome ?? 'Rozpatrzone'}
        </span>
        <span className="truncate text-[11px] leading-relaxed text-muted-foreground">
          {open ? 'Zgłoszenie czeka' : 'Rozpatrzone'} · do {formatDateTime(complaint.expiresAt)}
        </span>
      </div>
      <button type="button" onClick={() => setDialogOpen(true)}
        className={cn('inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-bold transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', open ? 'bg-primary text-primary-foreground' : 'border border-border bg-card text-foreground')}>
        {open ? 'Rozpatrz' : 'Szczegóły'}
        <ChevronRight className="size-3.5" aria-hidden="true" />
      </button>
      <StaffComplaintDialog orderId={orderId} complaint={complaint} open={dialogOpen} onOpenChange={setDialogOpen} />
    </section>
  )
}

/** Full report for the bar; also opened from the complaint tile in the message list. */
export function StaffComplaintDialog({ orderId, complaint, open, onOpenChange }: { orderId: string; complaint: StaffComplaint; open: boolean; onOpenChange: (open: boolean) => void }) {
  const pending = complaint.status === 'open'
  const outcome = describeCompensation(complaint.resolution, complaint.detail)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-md flex-col gap-4 overflow-y-auto rounded-2xl p-5">
        <div className="flex flex-col gap-1">
          <ComplaintStatusChip status={complaint.status} />
          <DialogTitle className="text-pretty text-lg font-extrabold leading-tight text-foreground">{complaintCategoryLabel(complaint.category)}</DialogTitle>
          <DialogDescription className="text-xs leading-relaxed text-muted-foreground">
            Zgłoszono {formatDateTime(complaint.createdAt)} · ważne do {formatDateTime(complaint.expiresAt)}
          </DialogDescription>
        </div>
        <p className="whitespace-pre-wrap text-pretty rounded-xl bg-muted px-3 py-2.5 text-sm leading-relaxed text-foreground">{complaint.body}</p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {complaint.member
            ? 'Członek Yummy Club – możesz dodać Stars.'
            : complaint.contact && <>Gość · {complaint.contact.name} · <a className="font-semibold text-foreground underline" href={`tel:${complaint.contact.phone}`}>{complaint.contact.phone}</a> · <a className="break-all font-semibold text-foreground underline" href={`mailto:${complaint.contact.email}`}>{complaint.contact.email}</a></>}
        </p>
        {pending ? <ResolveForm orderId={orderId} member={complaint.member} onDone={() => onOpenChange(false)} /> : (
          <div className="flex flex-col gap-2 rounded-xl border border-border px-3 py-2.5">
            <p className="text-sm font-semibold text-foreground">{outcome}</p>
            {complaint.detail.code && <CodeChip code={complaint.detail.code} />}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function ComplaintStatusChip({ status }: { status: StaffComplaint['status'] }) {
  const label = status === 'open' ? 'Czeka na rozpatrzenie' : status === 'resolved' ? 'Rozpatrzone' : 'Odrzucone'
  return (
    <span className={cn('inline-flex w-fit items-center rounded-full px-2 py-0.5 text-[11px] font-bold', status === 'open' ? 'bg-primary/10 text-primary' : status === 'resolved' ? 'bg-accent text-accent-foreground' : 'bg-muted text-muted-foreground')}>
      {label}
    </span>
  )
}

/** Discount code with one-tap copy. */
export function CodeChip({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.error('Nie udało się skopiować kodu.')
    }
  }
  return (
    <button type="button" onClick={(event) => { event.stopPropagation(); void copy() }} aria-label={`Kopiuj kod ${code}`}
      className="inline-flex w-fit items-center gap-2 rounded-lg border border-dashed border-primary/50 bg-primary/5 px-2.5 py-1.5 font-mono text-sm font-bold tracking-wider text-foreground transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {code}
      {copied ? <Check className="size-3.5 text-primary" aria-hidden="true" /> : <Copy className="size-3.5 text-muted-foreground" aria-hidden="true" />}
    </button>
  )
}

function ResolveForm({ orderId, member, onDone }: { orderId: string; member: boolean; onDone?: () => void }) {
  const [resolution, setResolution] = useState<ComplaintResolution>('free_item')
  const [productId, setProductId] = useState('')
  const [discountType, setDiscountType] = useState<'amount' | 'percent'>('amount')
  const [discountValue, setDiscountValue] = useState('15')
  const [points, setPoints] = useState('50')
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)
  const messageRef = useRef<HTMLTextAreaElement>(null)
  useAutoResizeTextarea(messageRef, message, 160)
  const { data } = useSWR(resolution === 'free_item' ? complaintKey(orderId) : null, fetchProducts, { revalidateOnFocus: false })
  const options = OPTIONS.filter((option) => member || !option.membersOnly)
  const needsMessage = resolution === 'reply' || resolution === 'reject'

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (pending) return
    setPending(true)
    const response = await fetch(complaintKey(orderId), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resolution, productId, discountType, discountValue: Number(discountValue.replace(',', '.')), points: Number(points), message }),
    }).catch(() => null)
    setPending(false)
    if (!response?.ok) { toast.error(await readError(response)); return }
    toast.success('Zgłoszenie rozpatrzone. Klient zobaczy odpowiedź w czacie.')
    onDone?.()
    void globalMutate(chatKey(orderId))
    void globalMutate(CHAT_UNREAD_KEY)
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <fieldset>
        <legend className="mb-1.5 text-xs font-semibold text-muted-foreground">Rozwiązanie</legend>
        <div className="flex flex-wrap gap-1.5">
          {options.map((option) => (
            <label key={option.value} className={cn('inline-flex min-h-9 cursor-pointer items-center rounded-full border px-3 text-xs font-bold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring', resolution === option.value ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:bg-muted')}>
              <input type="radio" name={`resolution-${orderId}`} value={option.value} checked={resolution === option.value} onChange={() => setResolution(option.value)} className="sr-only" />
              {option.label}
            </label>
          ))}
        </div>
      </fieldset>

      {resolution === 'free_item' && (
        <div className="flex flex-col gap-1">
          <label htmlFor={`complaint-product-${orderId}`} className="text-xs font-semibold text-muted-foreground">Produkt na kod (jednorazowy, 30 dni)</label>
          <select id={`complaint-product-${orderId}`} value={productId} onChange={(event) => setProductId(event.target.value)} required className={fieldClass}>
            <option value="">{data ? 'Wybierz produkt…' : 'Wczytywanie menu…'}</option>
            {data?.products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
          </select>
        </div>
      )}
      {resolution === 'discount' && (
        <div className="flex gap-2">
          <div className="flex flex-1 flex-col gap-1">
            <label htmlFor={`complaint-discount-${orderId}`} className="text-xs font-semibold text-muted-foreground">Wartość</label>
            <input id={`complaint-discount-${orderId}`} inputMode="decimal" value={discountValue} onChange={(event) => setDiscountValue(event.target.value)} required className={fieldClass} />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`complaint-discount-type-${orderId}`} className="text-xs font-semibold text-muted-foreground">Typ</label>
            <select id={`complaint-discount-type-${orderId}`} value={discountType} onChange={(event) => setDiscountType(event.target.value as 'amount' | 'percent')} className={fieldClass}>
              <option value="amount">zł</option>
              <option value="percent">%</option>
            </select>
          </div>
        </div>
      )}
      {resolution === 'points' && (
        <div className="flex flex-col gap-1">
          <label htmlFor={`complaint-points-${orderId}`} className="text-xs font-semibold text-muted-foreground">Liczba Stars</label>
          <input id={`complaint-points-${orderId}`} inputMode="numeric" value={points} onChange={(event) => setPoints(event.target.value)} required className={fieldClass} />
        </div>
      )}
      <div className="flex flex-col gap-1">
        <label htmlFor={`complaint-message-${orderId}`} className="text-xs font-semibold text-muted-foreground">{needsMessage ? 'Odpowiedź dla klienta' : 'Wiadomość dla klienta (opcjonalnie)'}</label>
        <textarea ref={messageRef} id={`complaint-message-${orderId}`} value={message} onChange={(event) => setMessage(event.target.value)} rows={2} maxLength={600} required={needsMessage}
          placeholder="Przepraszamy za kłopot…" className={cn(fieldClass, 'min-h-[60px] max-h-40 resize-none py-2 leading-relaxed')} />
      </div>
      <button type="submit" disabled={pending} className={cn('min-h-10 rounded-full px-4 text-sm font-bold transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50', resolution === 'reject' ? 'bg-destructive text-destructive-foreground' : 'bg-primary text-primary-foreground')}>
        {pending ? 'Zapisywanie…' : resolution === 'reject' ? 'Odrzuć zgłoszenie' : 'Zatwierdź i wyślij klientowi'}
      </button>
    </form>
  )
}
