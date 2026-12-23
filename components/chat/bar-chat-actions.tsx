'use client'

import { useRef, useState, type FormEvent } from 'react'
import useSWR, { mutate as globalMutate } from 'swr'
import { toast } from 'sonner'
import { Coins, Gift, Percent, Ticket, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { ClubCustomerDialog } from '@/components/warsztat/workshop-club-customer-dialog'
import { useAutoResizeTextarea } from '@/lib/use-auto-resize-textarea'
import { useBackButtonClose } from '@/lib/use-back-button-close'
import { chatKey } from '@/lib/order-chat'
import type { PerkKind } from '@/lib/order-complaints'
import { complaintKey, readError } from '@/lib/order-complaints-client'
import { cn } from '@/lib/utils'

type Product = { id: string; name: string; price: number }

const PERK_OPTIONS: { value: PerkKind; label: string; icon: typeof Coins; membersOnly?: boolean }[] = [
  { value: 'discount', label: 'Kod rabatowy', icon: Percent },
  { value: 'free_item', label: 'Produkt gratis', icon: Gift },
  { value: 'points', label: 'Dodaj Stars', icon: Coins, membersOnly: true },
]

const DISCOUNT_PRESETS: { label: string; type: 'amount' | 'percent'; value: string }[] = [
  { label: '10 zł', type: 'amount', value: '10' },
  { label: '15 zł', type: 'amount', value: '15' },
  { label: '25 zł', type: 'amount', value: '25' },
  { label: '10%', type: 'percent', value: '10' },
  { label: '20%', type: 'percent', value: '20' },
]

const POINTS_PRESETS = ['10', '25', '50', '100']

const fieldClass = 'h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 text-base text-zinc-900 outline-none placeholder:text-zinc-400 focus-visible:border-zinc-400 focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-primary/20 sm:text-sm'

const fetchJson = async <T,>(url: string): Promise<T> => {
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok) throw new Error(String(response.status))
  return response.json() as Promise<T>
}

/** Shows the standardized Yummy Club customer profile dialog from the bar chat menu. */
export function BarCustomerAccountDialog({ customerId, name, open, onOpenChange }: {
  customerId: string
  name?: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return <ClubCustomerDialog customerId={customerId} name={name} open={open} onOpenChange={onOpenChange} />
}

/** Bar sends a proactive perk card (discount code, free item, or Stars) directly inside the chat thread. */
export function BarSendPerkDialog({ orderId, hasCustomer, open, onOpenChange }: {
  orderId: string
  hasCustomer: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  useBackButtonClose(open, onOpenChange)
  const options = PERK_OPTIONS.filter((item) => hasCustomer || !item.membersOnly)
  const [kind, setKind] = useState<PerkKind>('discount')
  const [productId, setProductId] = useState('')
  const [discountType, setDiscountType] = useState<'amount' | 'percent'>('amount')
  const [discountValue, setDiscountValue] = useState('15')
  const [points, setPoints] = useState('50')
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)
  const messageRef = useRef<HTMLTextAreaElement>(null)
  useAutoResizeTextarea(messageRef, message, 128)

  const { data: menu } = useSWR<{ products: Product[] }>(open && kind === 'free_item' ? complaintKey(orderId) : null, fetchJson, { revalidateOnFocus: false })

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (pending) return
    setPending(true)
    const response = await fetch(`/api/chat/${orderId}/perk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind,
        productId,
        discountType,
        discountValue: Number(discountValue.replace(',', '.')),
        points: Number(points),
        message,
      }),
    }).catch(() => null)
    setPending(false)
    if (!response?.ok) {
      toast.error(await readError(response, 'Nie udało się wysłać bonusu.'))
      return
    }
    toast.success('Wysłano bonus na czat.')
    setMessage('')
    onOpenChange(false)
    void globalMutate(chatKey(orderId))
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next && !options.some((item) => item.value === kind)) {
          setKind(options[0]?.value ?? 'discount')
        }
        onOpenChange(next)
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-3xl border border-zinc-200/80 bg-white p-0 shadow-2xl sm:max-w-lg"
      >
        <header className="flex items-start justify-between gap-3 border-b border-zinc-100 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700">
              <Ticket className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <DialogTitle className="text-base font-bold tracking-tight text-zinc-900">
                Wyślij bonus klientowi
              </DialogTitle>
              <DialogDescription className="text-xs leading-snug text-zinc-500">
                Pojawi się jako rozwijana karta w czacie.
              </DialogDescription>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Zamknij okno bonusu"
            className="grid size-8 shrink-0 place-items-center rounded-full text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </header>

        <form onSubmit={submit} className="flex flex-col gap-4 overflow-y-auto p-5">
          <div
            className={cn('grid gap-1 rounded-2xl bg-zinc-100 p-1', options.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}
            role="tablist"
            aria-label="Rodzaj bonusu"
          >
            {options.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={kind === value}
                onClick={() => setKind(value)}
                className={cn(
                  'flex flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11.5px] font-bold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:gap-1.5 sm:py-2.5 sm:text-xs',
                  kind === value ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-500 hover:text-zinc-900',
                )}
              >
                <Icon className="size-4 shrink-0 sm:size-3.5" aria-hidden="true" />
                <span className="whitespace-nowrap">{label}</span>
              </button>
            ))}
          </div>

          <div className="min-h-[126px]">
            {kind === 'discount' && (
              <div className="flex flex-col gap-2">
                <label htmlFor={`perk-discount-${orderId}`} className="text-xs font-semibold text-zinc-600">
                  Wysokość rabatu (jednorazowy kod na 30 dni)
                </label>
                <div className="grid grid-cols-5 gap-1.5">
                  {DISCOUNT_PRESETS.map((preset) => {
                    const active = discountType === preset.type && discountValue === preset.value
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => { setDiscountType(preset.type); setDiscountValue(preset.value) }}
                        className={cn(
                          'h-9 rounded-xl border px-1 text-center text-xs font-bold transition-colors',
                          active ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-200 bg-zinc-50/70 text-zinc-700 hover:bg-zinc-100',
                        )}
                      >
                        {preset.label}
                      </button>
                    )
                  })}
                </div>
                <div className="flex gap-2">
                  <input
                    id={`perk-discount-${orderId}`}
                    inputMode="decimal"
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    required
                    className={cn(fieldClass, 'min-w-0 flex-1 font-semibold')}
                  />
                  <div className="grid h-11 w-24 shrink-0 grid-cols-2 gap-1 rounded-xl bg-zinc-100 p-1" role="radiogroup" aria-label="Jednostka rabatu">
                    {(['amount', 'percent'] as const).map((unit) => (
                      <button
                        key={unit}
                        type="button"
                        role="radio"
                        aria-checked={discountType === unit}
                        onClick={() => setDiscountType(unit)}
                        className={cn(
                          'rounded-lg text-xs font-bold transition-colors',
                          discountType === unit ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-500 hover:text-zinc-900',
                        )}
                      >
                        {unit === 'amount' ? 'zł' : '%'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {kind === 'free_item' && (
              <div className="flex flex-col gap-2">
                <label htmlFor={`perk-product-${orderId}`} className="text-xs font-semibold text-zinc-600">
                  Produkt na jednorazowy kod
                </label>
                <div className="flex min-h-9 items-center">
                  <span className="inline-flex items-center rounded-xl bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-600">
                    Kod ważny 30 dni - klient wpisze go w koszyku
                  </span>
                </div>
                <select id={`perk-product-${orderId}`} value={productId} onChange={(e) => setProductId(e.target.value)} required className={fieldClass}>
                  <option value="">{menu ? 'Wybierz produkt z menu...' : 'Wczytywanie menu...'}</option>
                  {menu?.products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
                </select>
              </div>
            )}

            {kind === 'points' && (
              <div className="flex flex-col gap-2">
                <label htmlFor={`perk-points-${orderId}`} className="text-xs font-semibold text-zinc-600">
                  Liczba punktów Stars (1 - 1000)
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {POINTS_PRESETS.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setPoints(val)}
                      className={cn(
                        'h-9 rounded-xl border text-xs font-bold transition-colors',
                        points === val ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-200 bg-zinc-50/70 text-zinc-700 hover:bg-zinc-100',
                      )}
                    >
                      +{val}
                    </button>
                  ))}
                </div>
                <input id={`perk-points-${orderId}`} inputMode="numeric" value={points} onChange={(e) => setPoints(e.target.value)} required className={cn(fieldClass, 'font-semibold')} />
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`perk-message-${orderId}`} className="text-xs font-semibold text-zinc-600">Wiadomość do klienta (opcjonalnie)</label>
            <textarea
              ref={messageRef}
              id={`perk-message-${orderId}`}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={2}
              maxLength={600}
              placeholder="Np. W ramach podziękowania / rekompensaty..."
              className={cn(fieldClass, 'h-auto min-h-[68px] max-h-32 resize-none py-2.5 leading-relaxed')}
            />
          </div>

          <button
            type="submit"
            disabled={pending}
            className="min-h-11 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            {pending ? 'Wysyłanie...' : 'Wyślij na czat'}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
