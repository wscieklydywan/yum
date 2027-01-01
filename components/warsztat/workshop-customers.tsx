'use client'

import { useEffect, useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { ChevronLeft, ChevronRight, Coins, LoaderCircle, Mail, MapPin, Minus, Phone, Plus, Search, UserRound, Users } from 'lucide-react'
import { toast } from 'sonner'
import { getTier, MAX_STAFF_POINTS } from '@/lib/loyalty'
import { useClubTiers } from '@/lib/use-public-loyalty'
import { formatPhone, isValidPhone, looksLikePhone, normalizePhone, phonePrefix } from '@/lib/phone'
import { tierBadge } from '@/lib/club-tier-badge'
import type { UserRole } from './workshop-access'
import { ClubInviteCard, LoyaltyRateCard } from './workshop-club-tools'
import { ClubCustomerDialog, prefetchClubCustomer } from './workshop-club-customer-dialog'
import { CustomerActivity } from './workshop-customer-activity'

export type Customer = { id: string; email: string; full_name: string | null; phone?: string | null; address?: string | null; points: number; status_points?: number | null; created_at: string }
type CustomerPage = { items: Customer[]; nextCursor: string | null; totalCount?: number | null; matchedCount?: number | null }

const quickAmounts = [10, 25, 50, 100]
const card = 'rounded-2xl border border-zinc-200/80 bg-white p-4 sm:p-5 shadow-xs'
const inputClass = 'h-12 w-full min-w-0 rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 text-base text-zinc-900 outline-none transition-colors placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white sm:h-11 sm:flex-1 sm:text-sm'

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url)
  const result = await response.json()
  if (!response.ok) throw new Error(result.error ?? 'Błąd pobierania danych.')
  return result
}

export function CustomerPoints({ customer, onUpdated, showActivity = true }: { customer: Customer; onUpdated: (points: number) => void; showActivity?: boolean }) {
  const [mode, setMode] = useState<'add' | 'subtract'>('add')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const tiers = useClubTiers()
  const statusPoints = customer.status_points ?? 0
  const tier = getTier(statusPoints, tiers)
  const subtract = mode === 'subtract'
  const sign = subtract ? '−' : '+'

  async function submit(event: FormEvent<HTMLFormElement>) {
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
    <div className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50 p-3 sm:p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><UserRound className="size-5" aria-hidden="true" /></span>
          <div className="min-w-0">
            <p className="truncate text-[14px] font-bold">{customer.full_name || customer.email.split('@')[0]}</p>
            <p className="truncate text-[11px] text-zinc-500">{customer.email}{customer.phone ? ` · ${formatPhone(customer.phone)}` : ''}</p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="flex items-center justify-end gap-1 text-[18px] font-extrabold tabular-nums"><Coins className="size-4 text-[#e0a21f]" aria-hidden="true" />{customer.points.toLocaleString('pl-PL')}</p>
          <p className="text-[10px] text-zinc-500">saldo do wymiany</p>
        </div>
      </div>
      <TierProgress tier={tier} statusPoints={statusPoints} />

      <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-white p-1 ring-1 ring-zinc-200" role="radiogroup" aria-label="Rodzaj operacji">
          {([['add', 'Dodaj', Plus], ['subtract', 'Odejmij', Minus]] as const).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              onClick={() => setMode(value)}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-[12px] font-bold transition-colors ${mode === value ? (value === 'add' ? 'bg-primary text-white' : 'bg-red-600 text-white') : 'text-zinc-600 hover:bg-zinc-50'}`}
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Szybki wybór punktów">
          {quickAmounts.map((value) => (
            <button key={value} type="button" onClick={() => setAmount(String(value))} aria-pressed={amount === String(value)} className={`h-8 rounded-lg px-3 text-[12px] font-semibold transition-colors ${amount === String(value) ? (subtract ? 'bg-red-600 text-white' : 'bg-primary text-white') : 'bg-white text-zinc-700 ring-1 ring-zinc-200 hover:bg-zinc-50'}`}>{sign}{value}</button>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="sr-only" htmlFor={`points-${customer.id}`}>Liczba punktów</label>
          <input id={`points-${customer.id}`} type="number" inputMode="numeric" min={1} max={MAX_STAFF_POINTS} step={1} value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="Punkty" className={`${inputClass} sm:max-w-28`} required />
          <label className="sr-only" htmlFor={`note-${customer.id}`}>Notatka</label>
          <input id={`note-${customer.id}`} value={note} onChange={(event) => setNote(event.target.value)} maxLength={120} placeholder={subtract ? 'Powód, np. korekta / wymiana na nagrodę' : 'Notatka, np. zamówienie #1042 (opcjonalnie)'} className={inputClass} />
          <button type="submit" disabled={busy || !amount} className={`flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-[12px] font-bold text-white transition-colors disabled:opacity-60 ${subtract ? 'bg-red-600 hover:bg-red-700' : 'bg-primary hover:bg-primary/90'}`}>
            {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : subtract ? <Minus className="size-4" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
            {subtract ? 'Odejmij punkty' : 'Dodaj punkty'}
          </button>
        </div>
      </form>
      {showActivity && <CustomerActivity key={customer.id} customerId={customer.id} points={customer.points} />}
    </div>
  )
}

function TierProgress({ tier, statusPoints }: { tier: ReturnType<typeof getTier>; statusPoints: number }) {
  return (
    <div className="mt-3 rounded-xl bg-white p-3 ring-1 ring-zinc-200">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${tierBadge[tier.name]}`}>{tier.name}{tier.percent > 0 ? ` · -${tier.percent}%` : ''}</span>
        <span className="font-semibold tabular-nums text-zinc-700">
          {statusPoints.toLocaleString('pl-PL')}{tier.next ? ` / ${tier.next.toLocaleString('pl-PL')}` : ''} z zamówień
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-100" role="progressbar" aria-label="Postęp do kolejnego poziomu" aria-valuenow={tier.progress} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-primary" style={{ width: `${tier.progress}%` }} />
      </div>
      <p className="mt-2 text-[10px] leading-relaxed text-zinc-500">
        {tier.nextTier ? `Do poziomu ${tier.nextTier.name} brakuje ${tier.missing.toLocaleString('pl-PL')} pkt z zamówień. ` : 'Najwyższy poziom. '}
        Poziom liczy tylko punkty za zamówienia – punkty dodane tutaj ręcznie zwiększają saldo, ale nie poziom. Rabat poziomu nalicza się sam przy zamówieniu.
      </p>
    </div>
  )
}

function CustomerLookup({ onOpenCustomer }: { onOpenCustomer: (customer: Customer) => void }) {
  const [term, setTerm] = useState('')
  const [busy, setBusy] = useState(false)
  const [notFound, setNotFound] = useState('')

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const raw = term.trim()
    if (!raw) return
    const byPhone = looksLikePhone(raw)
    const value = byPhone ? normalizePhone(raw) : raw.toLowerCase()
    if (byPhone && !isValidPhone(value)) {
      toast.error('Numer telefonu musi mieć 9 cyfr.')
      return
    }
    setBusy(true)
    setNotFound('')
    try {
      const result = await fetchJson<{ customer: Customer | null }>(
        `/api/workshop/customers?${byPhone ? 'phone' : 'email'}=${encodeURIComponent(value)}`,
      )
      if (!result.customer) {
        setNotFound(byPhone ? `Nie znaleziono klienta z numerem ${formatPhone(value)}.` : `Nie znaleziono klienta z adresem ${value}.`)
        return
      }
      onOpenCustomer(result.customer)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Nie udało się wyszukać klienta.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="customer-lookup-title" className={card}>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700">
          <Coins className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id="customer-lookup-title" className="text-[15px] font-bold tracking-tight text-zinc-900">Znajdź klienta</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-zinc-500">
            Wpisz numer telefonu albo adres e-mail, aby otworzyć konto i zmienić punkty.
          </p>
        </div>
      </div>
      <form onSubmit={search} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <label className="sr-only" htmlFor="customer-term">Numer telefonu lub adres e-mail klienta</label>
        <input
          id="customer-term"
          type="text"
          value={term}
          onChange={(event) => { setTerm(event.target.value); setNotFound('') }}
          placeholder="Telefon (9 cyfr) lub e-mail..."
          autoComplete="off"
          maxLength={254}
          className={inputClass}
          required
        />
        <button
          type="submit"
          disabled={busy}
          className="flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-5 text-xs font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
        >
          {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Search className="size-4" aria-hidden="true" />}
          Otwórz profil
        </button>
      </form>
      <p aria-live="polite" className="text-xs text-zinc-500">
        {notFound && <span className="mt-3 block rounded-xl border border-dashed border-zinc-200 px-3 py-3 text-center">{notFound}</span>}
      </p>
    </section>
  )
}

const tierFilters = [
  { id: '', label: 'Wszyscy' },
  { id: 'fan', label: 'Fan' },
  { id: 'silver', label: 'Srebrny' },
  { id: 'gold', label: 'Złoty' },
] as const

function CustomerList({ onSelect, refreshKey }: { onSelect: (customer: Customer) => void; refreshKey: number }) {
  const tiers = useClubTiers()
  const [tierFilter, setTierFilter] = useState<(typeof tierFilters)[number]['id']>('')
  const [filter, setFilter] = useState('')
  const [query, setQuery] = useState('')
  const [cursors, setCursors] = useState<(string | null)[]>([null])
  const cursor = cursors[cursors.length - 1]

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      if (looksLikePhone(filter)) {
        const digits = phonePrefix(filter)
        setQuery(digits.length >= 3 ? digits : '')
      } else {
        const next = filter.replace(/\s+/g, ' ').trim().toLowerCase()
        setQuery(next.length >= 2 ? next : '')
      }
      setCursors([null])
    }, 450)
    return () => window.clearTimeout(timeout)
  }, [filter])

  const params = new URLSearchParams({ list: '1' })
  if (query) params.set('q', query)
  if (tierFilter) params.set('tier', tierFilter)
  if (cursor) params.set('cursor', cursor)
  const { data, error, isLoading, isValidating, mutate } = useSWR<CustomerPage>(`/api/workshop/customers?${params}`, fetchJson, {
    keepPreviousData: true,
    revalidateOnFocus: false,
    dedupingInterval: 30_000,
  })

  useEffect(() => {
    if (refreshKey) void mutate()
  }, [refreshKey, mutate])

  const totalCount = data?.totalCount ?? null
  const matchedCount = data?.matchedCount ?? null
  const isFiltered = Boolean(query || tierFilter)

  return (
    <section aria-labelledby="customer-list-title" className="overflow-hidden rounded-2xl border border-zinc-200/80 bg-white shadow-xs">
      <div className="border-b border-zinc-100 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-zinc-100 text-zinc-700">
              <Users className="size-5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="customer-list-title" className="text-[15px] font-bold tracking-tight text-zinc-900">Wszyscy klienci</h2>
                {totalCount !== null && (
                  <span className="inline-flex h-6 items-center rounded-full bg-zinc-100 px-2.5 text-xs font-bold tabular-nums text-zinc-700">
                    {isFiltered && matchedCount !== null
                      ? `${matchedCount.toLocaleString('pl-PL')} z ${totalCount.toLocaleString('pl-PL')}`
                      : `${totalCount.toLocaleString('pl-PL')}`}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-500">Kliknij klienta, aby otworzyć pełny profil i edytować Stars.</p>
            </div>
          </div>
          {isValidating && <LoaderCircle className="size-4 animate-spin text-zinc-400" aria-label="Ładowanie" />}
        </div>

        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <label className="flex h-12 w-full min-w-0 items-center gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 transition-colors focus-within:border-zinc-400 focus-within:bg-white sm:h-11 sm:flex-1">
            <Search className="size-4 shrink-0 text-zinc-400" aria-hidden="true" />
            <span className="sr-only">Szukaj po e-mailu, telefonie, ulicy lub miejscowości</span>
            <input
              type="search"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder="Szukaj po e-mailu, telefonie, ulicy lub mieście..."
              className="min-w-0 flex-1 bg-transparent text-base text-zinc-900 outline-none placeholder:text-zinc-400 sm:text-sm"
            />
          </label>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Filtruj po poziomie">
            {tierFilters.map(({ id, label }) => (
              <button
                key={id || 'all'}
                type="button"
                role="radio"
                aria-checked={tierFilter === id}
                onClick={() => { setTierFilter(id); setCursors([null]) }}
                className={`h-9 rounded-xl border px-3 text-xs font-bold transition-colors ${tierFilter === id ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-200 bg-zinc-50/70 text-zinc-700 hover:bg-zinc-100'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error ? (
        <p className="m-4 rounded-xl bg-red-50 px-3 py-3 text-xs text-red-700">{error.message}</p>
      ) : isLoading && !data ? (
        <div className="flex flex-col divide-y divide-zinc-100">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="px-4 py-3.5 sm:px-5">
              <div className="h-11 animate-pulse rounded-xl bg-zinc-100" />
            </div>
          ))}
        </div>
      ) : data && data.items.length === 0 ? (
        <p className="m-4 rounded-xl border border-dashed border-zinc-200 px-3 py-8 text-center text-xs text-zinc-500">
          {query ? 'Brak klientów pasujących do filtra.' : 'Nie ma jeszcze żadnych klientów.'}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-zinc-100">
          {data?.items.map((customer) => (
            <li key={customer.id}>
              <button
                type="button"
                onPointerEnter={() => prefetchClubCustomer(customer.id)}
                onPointerDown={() => prefetchClubCustomer(customer.id)}
                onClick={() => onSelect(customer)}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-zinc-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-zinc-100 text-zinc-600">
                  <UserRound className="size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-zinc-900">
                    {customer.full_name || customer.email.split('@')[0]}
                  </span>
                  <span className="mt-1 flex flex-col gap-0.5 text-xs text-zinc-500 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3 sm:gap-y-0.5">
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <Mail className="size-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                      <span className="truncate">{customer.email}</span>
                    </span>
                    {customer.phone && (
                      <span className="inline-flex shrink-0 items-center gap-1.5 tabular-nums text-zinc-600">
                        <Phone className="size-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                        {formatPhone(customer.phone)}
                      </span>
                    )}
                    {customer.address && (
                      <span className="inline-flex min-w-0 items-center gap-1.5 text-zinc-600">
                        <MapPin className="size-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                        <span className="truncate">{customer.address}</span>
                      </span>
                    )}
                  </span>
                </span>
                {(() => {
                  const tier = getTier(customer.status_points ?? 0, tiers)
                  return (
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className="text-xs font-extrabold tabular-nums text-zinc-900">{customer.points.toLocaleString('pl-PL')} Stars</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${tierBadge[tier.name]}`}>{tier.name}</span>
                    </span>
                  )
                })()}
                <ChevronRight className="size-4 shrink-0 text-zinc-400" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-zinc-100 bg-zinc-50/50 px-4 py-3 sm:px-5">
        <button type="button" onClick={() => setCursors((current) => current.slice(0, -1))} disabled={cursors.length <= 1} className="flex h-9 items-center gap-1 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-40"><ChevronLeft className="size-4" aria-hidden="true" />Poprzednia</button>
        <span className="text-xs text-zinc-500">Strona {cursors.length}</span>
        <button type="button" onClick={() => data?.nextCursor && setCursors((current) => [...current, data.nextCursor])} disabled={!data?.nextCursor} className="flex h-9 items-center gap-1 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-40">Następna<ChevronRight className="size-4" aria-hidden="true" /></button>
      </div>
    </section>
  )
}

export function WorkshopCustomers({ userRole, embedded = false }: { userRole: UserRole; embedded?: boolean }) {
  const [selected, setSelected] = useState<Customer | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const isAdmin = userRole === 'admin' || userRole === 'szef'

  const openCustomer = (customer: Customer) => {
    setSelected(customer)
    setDialogOpen(true)
  }

  return (
    <div className="flex flex-col gap-4">
      {!embedded && (
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-500">Yummy Club</p>
          <h1 className="mt-1 text-[21px] font-extrabold tracking-tight sm:text-[24px]">Baza klientów</h1>
        </div>
      )}
      <div className={`grid items-start gap-4 ${isAdmin && !embedded ? 'lg:grid-cols-2' : ''}`}>
        <ClubInviteCard />
        {isAdmin && !embedded && <LoyaltyRateCard />}
        {!isAdmin && <CustomerLookup onOpenCustomer={openCustomer} />}
      </div>
      {isAdmin && (
        <CustomerList
          onSelect={openCustomer}
          refreshKey={0}
        />
      )}
      <ClubCustomerDialog
        customerId={selected?.id ?? null}
        name={selected?.full_name ?? undefined}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
      />
    </div>
  )
}
