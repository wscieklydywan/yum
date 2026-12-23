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
  return useSWR(customerId ? customerKey(customerId) : null, fetchCustomer, { revalidateOnFocus: false, dedupingInterval: 30_000 })
}

export function prefetchClubCustomer(customerId: string) {
  void preload(customerKey(customerId), fetchCustomer)
}

export function ClubTierBadge({ tier }: { tier?: string }) {
  if (!tier || !(tier in tierBadge)) return null
  return <span className={`inline-flex h-5 items-center rounded-md px-1.5 text-[10px] font-bold ${tierBadge[tier as keyof typeof tierBadge]}`}>{tier}</span>
}

function ContactCard({ customer }: { customer: Customer }) {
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
    <section className="rounded-2xl border border-zinc-200/80 bg-white p-4">
      <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">Dane kontaktowe</h3>
      <dl className="mt-2.5 flex flex-col divide-y divide-zinc-100">
        <div className="flex items-center justify-between gap-3 py-2.5 first:pt-1">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-zinc-100 text-zinc-600">
              <Phone className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">Telefon</dt>
              <dd className="truncate text-sm font-semibold tabular-nums text-zinc-900">
                {customer.phone ? formatPhone(customer.phone) : <span className="font-normal text-zinc-400">Brak numeru</span>}
              </dd>
            </div>
          </div>
          {customer.phone && (
            <a
              href={`tel:${customer.phone}`}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-emerald-600 px-3 text-xs font-bold text-white transition-colors hover:bg-emerald-700"
            >
              <Phone className="size-3.5" aria-hidden="true" />
              Zadzwoń
            </a>
          )}
        </div>

        <div className="flex items-center gap-2.5 py-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-zinc-100 text-zinc-600">
            <Mail className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">E-mail</dt>
            <dd className="truncate text-sm font-medium text-zinc-900">
              <a href={`mailto:${customer.email}`} className="hover:text-primary hover:underline">
                {customer.email}
              </a>
            </dd>
          </div>
        </div>

        <div className="flex items-start justify-between gap-3 py-2.5 last:pb-0.5">
          <div className="flex min-w-0 items-start gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-zinc-100 text-zinc-600">
              <MapPin className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">Zapamiętany adres</dt>
              <dd className="break-words text-sm font-medium leading-snug text-zinc-900">
                {customer.address || <span className="font-normal text-zinc-400">Brak zapisanego adresu</span>}
              </dd>
            </div>
          </div>
          {customer.address && (
            <button
              type="button"
              onClick={() => void copyAddress()}
              aria-label={copied ? 'Adres skopiowany' : 'Kopiuj adres'}
              className={cn(
                'grid size-8 shrink-0 place-items-center rounded-full transition-colors',
                copied ? 'bg-emerald-50 text-emerald-700' : 'text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700',
              )}
            >
              {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
            </button>
          )}
        </div>
      </dl>
    </section>
  )
}

function PointsCard({ customer, onUpdated }: { customer: Customer; onUpdated: (points: number) => void }) {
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
    <section className="rounded-2xl border border-zinc-200/80 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">Stars i poziom Club</h3>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${tierBadge[tier.name]}`}>
              {tier.name}{tier.percent > 0 ? ` · -${tier.percent}%` : ''}
            </span>
            <span className="text-xs font-semibold tabular-nums text-zinc-600">
              {statusPoints.toLocaleString('pl-PL')}{tier.next ? ` / ${tier.next.toLocaleString('pl-PL')}` : ''} z zamówień
            </span>
          </div>
        </div>
        <div className="rounded-2xl border border-amber-200/70 bg-amber-50/70 px-3.5 py-2 text-right">
          <p className="flex items-center justify-end gap-1.5 text-xl font-extrabold leading-none tabular-nums text-zinc-900">
            <Coins className="size-4 text-[#e0a21f]" aria-hidden="true" />
            {customer.points.toLocaleString('pl-PL')}
          </p>
          <p className="mt-1 text-[10.5px] font-medium text-amber-900/70">saldo Stars</p>
        </div>
      </div>

      <div className="mt-3 h-2 overflow-hidden rounded-full bg-zinc-100" role="progressbar" aria-label="Postęp do kolejnego poziomu" aria-valuenow={tier.progress} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${tier.progress}%` }} />
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">
        {tier.nextTier ? `Do poziomu ${tier.nextTier.name} brakuje ${tier.missing.toLocaleString('pl-PL')} pkt z zamówień. ` : 'Najwyższy poziom Club. '}
        Korekty ręczne zmieniają saldo bez zmiany poziomu.
      </p>

      <form onSubmit={submit} className="mt-4 flex flex-col gap-3 border-t border-zinc-100 pt-4">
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

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[120px_minmax(0,1fr)]">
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
 * the bar order sheet and the bar order chat menu.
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
        showCloseButton={false}
        finalFocus={(closeType) => closeType === 'keyboard'}
        className="inset-0 top-0 left-0 flex h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 bg-white p-0 shadow-2xl sm:inset-auto sm:top-1/2 sm:left-1/2 sm:h-[min(86dvh,760px)] sm:w-[calc(100%-2rem)] sm:max-w-3xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border sm:border-zinc-200/80"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-100 bg-white px-4 py-3.5 sm:px-6">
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
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Zamknij profil klienta"
            className="grid size-9 shrink-0 place-items-center rounded-full text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#faf9f7] p-4 pb-[max(env(safe-area-inset-bottom),1rem)] sm:p-6">
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-zinc-500">
              <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
              Wczytywanie konta klienta...
            </div>
          ) : error ? (
            <p role="alert" className="rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-800">{error.message}</p>
          ) : !data ? (
            <p className="rounded-2xl border border-dashed border-zinc-200 bg-white p-6 text-center text-sm text-zinc-500">
              Nie udało się znaleźć konta klienta.
            </p>
          ) : (
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
              <div className="flex flex-col gap-4">
                <ContactCard customer={data} />
                <PointsCard
                  customer={data}
                  onUpdated={(points) => {
                    void mutate({ ...data, points }, { revalidate: false })
                    void globalMutate((key) => typeof key === 'string' && key.startsWith('/api/workshop/customers?list=1'))
                  }}
                />
              </div>
              <div className="rounded-2xl border border-zinc-200/80 bg-white p-4">
                <CustomerActivity customerId={data.id} points={data.points} clean />
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
