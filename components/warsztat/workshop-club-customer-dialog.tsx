'use client'

import { useState, type FormEvent } from 'react'
import useSWR, { mutate as globalMutate, preload } from 'swr'
import { toast } from 'sonner'
import { Check, Coins, Copy, LoaderCircle, Mail, MapPin, Minus, Phone, Plus, UserRound, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { getTier, MAX_STAFF_POINTS } from '@/lib/loyalty'
import { useClubTiers } from '@/lib/use-public-loyalty'
import { tierBadge } from '@/lib/club-tier-badge'
import { formatPhone } from '@/lib/phone'
import { useBackButtonClose } from '@/lib/use-back-button-close'
import { cn } from '@/lib/utils'
import { CustomerActivity } from './workshop-customer-activity'
import type { Customer } from './workshop-customers'

const QUICK_AMOUNTS = [10, 25, 50, 100]

const fetchCustomer = async (url: string) => {
  const response = await fetch(url, { cache: 'no-store' })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.error ?? 'Nie udało się pobrać klienta.')
  return (data?.customer ?? null) as Customer | null
}

const customerKey = (customerId: string) => `/api/workshop/customers?id=${customerId}`

export function useClubCustomer(customerId?: string) {
  return useSWR(customerId ? customerKey(customerId) : null, fetchCustomer, {
    revalidateOnFocus: false,
    revalidateIfStale: false,
    dedupingInterval: 30_000,
  })
}

export function prefetchClubCustomer(customerId: string) {
  void preload(customerKey(customerId), fetchCustomer)
}

export function ClubTierBadge({ tier }: { tier?: string }) {
  if (!tier || !(tier in tierBadge)) return null
  return <span className={`inline-flex h-5 items-center rounded-md px-1.5 text-[10px] font-bold ${tierBadge[tier as keyof typeof tierBadge]}`}>{tier}</span>
}

function ContactStrip({ customer }: { customer: Customer }) {
  const [copied, setCopied] = useState(false)

  const copyAddress = async () => {
    if (!customer.address) return
    try {
      await navigator.clipboard.writeText(customer.address)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.error('Nie udało się skopiować adresu.')
    }
  }

  return (
    <div className="border-b border-zinc-100 bg-zinc-50/60 px-4 py-3 sm:px-6">
      <div className="flex flex-wrap items-center gap-2">
        {customer.phone ? (
          <a
            href={`tel:${customer.phone}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-emerald-600 px-3 text-xs font-bold text-white transition-opacity hover:opacity-95"
          >
            <Phone className="size-3.5" aria-hidden="true" />
            <span className="tabular-nums">{formatPhone(customer.phone)}</span>
          </a>
        ) : (
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-zinc-100 px-3 text-xs text-zinc-400">
            <Phone className="size-3.5" aria-hidden="true" />
            Brak telefonu
          </span>
        )}

        <a
          href={`mailto:${customer.email}`}
          className="inline-flex h-8 min-w-0 max-w-full items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:text-zinc-900"
        >
          <Mail className="size-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
          <span className="truncate">{customer.email}</span>
        </a>

        {customer.address ? (
          <button
            type="button"
            onClick={() => void copyAddress()}
            title="Kliknij, aby skopiować adres"
            className={cn(
              'inline-flex h-8 min-w-0 max-w-full items-center gap-1.5 rounded-full border px-3 text-xs transition-colors',
              copied
                ? 'border-emerald-200 bg-emerald-50 font-semibold text-emerald-700'
                : 'border-zinc-200 bg-white font-medium text-zinc-700 hover:border-zinc-300 hover:text-zinc-900',
            )}
          >
            <MapPin className="size-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
            <span className="truncate">{customer.address}</span>
            {copied ? <Check className="size-3 shrink-0" aria-hidden="true" /> : <Copy className="size-3 shrink-0 text-zinc-400" aria-hidden="true" />}
          </button>
        ) : (
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-zinc-100 px-3 text-xs text-zinc-400">
            <MapPin className="size-3.5" aria-hidden="true" />
            Brak adresu
          </span>
        )}
      </div>
    </div>
  )
}

function PointsSection({ customer, onUpdated }: { customer: Customer; onUpdated: (points: number) => void }) {
  const [mode, setMode] = useState<'add' | 'subtract'>('add')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const tiers = useClubTiers()
  const statusPoints = customer.status_points ?? 0
  const tier = getTier(statusPoints, tiers)
  const subtract = mode === 'subtract'
  const sign = subtract ? '-' : '+'

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const value = Number(amount)
    if (!Number.isInteger(value) || value < 1 || value > MAX_STAFF_POINTS) {
      toast.error(`Podaj liczbę punktów od 1 do ${MAX_STAFF_POINTS}.`)
      return
    }
    if (subtract && value > customer.points) {
      toast.error(`Klient ma tylko ${customer.points.toLocaleString('pl-PL')} pkt.`)
      return
    }
    setBusy(true)
    try {
      const response = await fetch('/api/workshop/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: customer.id, amount: subtract ? -value : value, note }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error)
      onUpdated(result.points)
      setAmount('')
      setNote('')
      toast.success(subtract ? `Odjęto ${value} pkt` : `Dodano ${value} pkt`)
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : 'Nie udało się zmienić punktów.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="Stars i korekta punktów" className="p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">Poziom Club</h3>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${tierBadge[tier.name]}`}>
            {tier.name}{tier.percent > 0 ? ` · -${tier.percent}%` : ''}
          </span>
        </div>
        <span className="text-xs font-semibold tabular-nums text-zinc-500">
          {statusPoints.toLocaleString('pl-PL')}{tier.next ? ` / ${tier.next.toLocaleString('pl-PL')}` : ''} z zamówień
        </span>
      </div>

      <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-zinc-100" role="progressbar" aria-label="Postęp do kolejnego poziomu" aria-valuenow={tier.progress} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${tier.progress}%` }} />
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">
        {tier.nextTier ? `Brakuje ${tier.missing.toLocaleString('pl-PL')} pkt z zamówień do poziomu ${tier.nextTier.name}. ` : 'Najwyższy poziom Club. '}
        Korekty ręczne zmieniają saldo bez zmiany poziomu.
      </p>

      <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-100 p-1" role="radiogroup" aria-label="Rodzaj operacji">
          {([['add', 'Dodaj punkty', Plus], ['subtract', 'Odejmij punkty', Minus]] as const).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              onClick={() => setMode(value)}
              className={cn(
                'flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors',
                mode === value ? (value === 'add' ? 'bg-white text-zinc-900 shadow-xs' : 'bg-red-600 text-white shadow-xs') : 'text-zinc-500 hover:text-zinc-900',
              )}
            >
              <Icon className="size-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Szybki wybór punktów">
          {QUICK_AMOUNTS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setAmount(String(value))}
              aria-pressed={amount === String(value)}
              className={cn(
                'h-9 rounded-xl border text-xs font-bold transition-colors',
                amount === String(value)
                  ? (subtract ? 'border-red-600 bg-red-600 text-white' : 'border-zinc-900 bg-zinc-900 text-white')
                  : 'border-zinc-200 bg-zinc-50/70 text-zinc-700 hover:bg-zinc-100',
              )}
            >
              {sign}{value}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[112px_minmax(0,1fr)]">
          <div className="flex flex-col gap-1">
            <label htmlFor={`modal-points-${customer.id}`} className="text-[11px] font-semibold text-zinc-500">
              Liczba Stars
            </label>
            <input
              id={`modal-points-${customer.id}`}
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_STAFF_POINTS}
              step={1}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="Np. 50"
              className="h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 text-base font-semibold text-zinc-900 outline-none placeholder:font-normal placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white sm:text-sm"
              required
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`modal-note-${customer.id}`} className="text-[11px] font-semibold text-zinc-500">
              Notatka (opcjonalnie)
            </label>
            <input
              id={`modal-note-${customer.id}`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={120}
              placeholder={subtract ? 'Np. korekta / wymiana na nagrodę' : 'Np. zamówienie #1042 / rekompensata'}
              className="h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 text-base text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white sm:text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={busy || !amount}
          className={cn(
            'flex h-11 w-full items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-50',
            subtract ? 'bg-red-600' : 'bg-primary',
          )}
        >
          {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : subtract ? <Minus className="size-4" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
          {subtract ? 'Odejmij punkty Stars' : 'Dodaj punkty Stars'}
        </button>
      </form>
    </section>
  )
}

/**
 * Unified, fullscreen-on-mobile Yummy Club customer profile dialog shared between
 * the bar order sheet, the bar order chat menu and the customer database.
 */
export function ClubCustomerDialog({ customerId, name, tier, open, onOpenChange }: {
  customerId: string | null
  name?: string
  tier?: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  useBackButtonClose(open, onOpenChange)
  const { data, error, isLoading, mutate } = useClubCustomer(open && customerId ? customerId : undefined)
  const tiers = useClubTiers()
  const resolvedTier = data ? getTier(data.status_points ?? 0, tiers).name : tier
  const displayName = data?.full_name || name || data?.email.split('@')[0] || 'Klient Yummy Club'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-keep-size
        showCloseButton={false}
        finalFocus={(closeType) => closeType === 'keyboard'}
        overlayClassName="duration-150"
        className="inset-0 top-0 left-0 flex h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 bg-white p-0 shadow-2xl duration-150 data-open:zoom-in-100 data-closed:zoom-out-100 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:h-[min(82dvh,640px)] sm:w-[calc(100%-2rem)] sm:max-w-3xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border sm:border-zinc-200/80"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-100 bg-white px-4 py-3.5 pt-[max(0.875rem,env(safe-area-inset-top))] sm:px-6 sm:pt-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-zinc-100 text-zinc-700">
              <UserRound className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <DialogTitle className="truncate text-base font-bold tracking-tight text-zinc-900">
                  {displayName}
                </DialogTitle>
                <ClubTierBadge tier={resolvedTier} />
              </div>
              <DialogDescription className="truncate text-xs text-zinc-500">
                {data?.created_at
                  ? `Konto Yummy Club · od ${new Date(data.created_at).toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw' })}`
                  : 'Konto Yummy Club · dane, punkty i historia'}
              </DialogDescription>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {data && (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/80 bg-amber-50/90 px-3 py-1.5">
                <Coins className="size-3.5 text-[#d99a0b]" aria-hidden="true" />
                <span className="text-sm font-extrabold tabular-nums text-zinc-900">{data.points.toLocaleString('pl-PL')}</span>
                <span className="hidden text-[11px] font-semibold text-amber-900/70 sm:inline">Stars</span>
              </div>
            )}
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="Zamknij profil klienta"
              className="grid size-9 shrink-0 place-items-center rounded-full text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain bg-white pb-[max(env(safe-area-inset-bottom),0.5rem)] md:overflow-hidden md:pb-0">
          {isLoading ? (
            <div className="flex flex-1 items-center justify-center gap-2 py-16 text-sm text-zinc-500">
              <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
              Wczytywanie konta klienta...
            </div>
          ) : error ? (
            <div className="p-4 sm:p-6">
              <p role="alert" className="rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-800">{error.message}</p>
            </div>
          ) : !data ? (
            <div className="p-4 sm:p-6">
              <p className="rounded-2xl border border-dashed border-zinc-200 bg-zinc-50/50 p-6 text-center text-sm text-zinc-500">
                Nie udało się znaleźć konta klienta.
              </p>
            </div>
          ) : (
            <div className="flex flex-col md:min-h-0 md:flex-1">
              <ContactStrip customer={data} />
              <div className="grid divide-y divide-zinc-100 md:min-h-0 md:flex-1 md:grid-cols-2 md:divide-x md:divide-y-0">
                <div className="md:min-h-0 md:overflow-y-auto md:overscroll-contain">
                  <PointsSection
                    customer={data}
                    onUpdated={(points) => {
                      void mutate({ ...data, points }, { revalidate: false })
                      void globalMutate((key) => typeof key === 'string' && key.startsWith('/api/workshop/customers?list=1'))
                    }}
                  />
                </div>
                <div className="p-4 sm:p-6 md:min-h-0 md:overflow-y-auto md:overscroll-contain">
                  <CustomerActivity key={data.id} customerId={data.id} points={data.points} clean />
                </div>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
