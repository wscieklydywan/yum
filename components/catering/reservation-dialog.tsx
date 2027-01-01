'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, CalendarDays, Check, CheckCircle2, Clock, Info, Loader2, MapPin, Minus, Phone, Plus, Store, Truck, X } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { ProductPhoto } from '@/components/yummy/product-photo'
import {
  CATERING_ADDRESS,
  CATERING_PHONE_DISPLAY,
  CATERING_PHONE_TEL,
  addonsForPackage,
  cateringTimeWindowForDate,
  firstActivePackage,
  flavors,
  formatPln,
  getPackage,
  isPackageAvailable,
  isSylwesterSeason,
  nextNewYearsEve,
  occasions,
  validateCateringTimeForDate,
  type OccasionId,
} from '@/lib/catering'
import { useCateringPackages } from '@/lib/use-catering-packages'
import { useRestaurantStatus } from '@/lib/use-restaurant-status'
import { OPEN_RESERVATION_EVENT, openBoxChoice, type OpenReservationDetail } from '@/lib/reservation-events'
import { useBackButtonClose } from '@/lib/use-back-button-close'
import { cn } from '@/lib/utils'

type Result = { reference: string; totalPrice: number }
type Step = 'box' | 'details'

const inputClass =
  'h-10 w-full rounded-xl border border-border bg-cream/60 px-3.5 text-base outline-none transition-colors placeholder:text-foreground/35 focus:border-primary focus:bg-white focus:ring-2 focus:ring-primary/20 sm:text-sm'

function tomorrowIso() {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function ReservationDialog({
  staffMode = false,
  onCreated,
}: {
  staffMode?: boolean
  onCreated?: (result: Result) => void
} = {}) {
  const sylwesterActive = isSylwesterSeason()
  const visibleOccasions = sylwesterActive ? occasions : occasions.filter((o) => o.id !== 'sylwester')

  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<Step>('box')
  const [slug, setSlug] = useState('party-box')
  const [pkgGroup, setPkgGroup] = useState<'party' | 'business'>('party')
  const [quantity, setQuantity] = useState(1)
  const [occasion, setOccasion] = useState<OccasionId>(sylwesterActive ? 'sylwester' : 'urodziny')
  const [date, setDate] = useState('')
  const [slot, setSlot] = useState<string>('14:00')
  const [fulfillment, setFulfillment] = useState<'pickup' | 'delivery'>('pickup')
  const [address, setAddress] = useState('')
  const [picked, setPicked] = useState<Record<string, number>>({})
  const [addons, setAddons] = useState<Record<string, number>>({})
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [notes, setNotes] = useState('')
  const [consent, setConsent] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const [expandedPkgInfo, setExpandedPkgInfo] = useState<string | null>(null)
  const [expandedFlavorInfo, setExpandedFlavorInfo] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const notesRef = useRef<HTMLTextAreaElement>(null)

  const livePackages = useCateringPackages()
  const { status: restaurantStatus } = useRestaurantStatus({ enabled: open })
  const nonHiddenPackages = useMemo(() => livePackages.filter((p) => (p.status ?? 'active') !== 'hidden'), [livePackages])
  const pkg = useMemo(() => {
    const pickedPkg = getPackage(slug, nonHiddenPackages)
    if (pickedPkg && isPackageAvailable(pickedPkg)) return pickedPkg
    return firstActivePackage(nonHiddenPackages) ?? nonHiddenPackages[0] ?? livePackages[0]
  }, [slug, nonHiddenPackages, livePackages])
  const groupPackages = nonHiddenPackages.filter((p) => p.group === pkgGroup)
  const hasPartyGroup = nonHiddenPackages.some((p) => p.group === 'party')
  const hasBusinessGroup = nonHiddenPackages.some((p) => p.group === 'business')
  const businessHasActive = nonHiddenPackages.some((p) => p.group === 'business' && isPackageAvailable(p))
  const sylwester = nextNewYearsEve()
  const need = pkg.burgers * quantity
  const pickedTotal = useMemo(() => Object.values(picked).reduce((a, b) => a + b, 0), [picked])
  const allPicked = pickedTotal === need
  const packageAddons = useMemo(() => addonsForPackage(pkg), [pkg])
  const addonsTotal = useMemo(() => packageAddons.reduce((sum, a) => sum + (addons[a.id] ?? 0) * a.price, 0), [packageAddons, addons])
  const pickedAddons = useMemo(() => packageAddons.filter((a) => (addons[a.id] ?? 0) > 0), [packageAddons, addons])
  const total = Math.round((pkg.price * quantity + addonsTotal) * 100) / 100
  const effectiveDate = occasion === 'sylwester' ? sylwester.iso : date
  const timeWindow = useMemo(
    () => (effectiveDate ? cateringTimeWindowForDate(effectiveDate, restaurantStatus?.openingHours ?? null) : null),
    [effectiveDate, restaurantStatus?.openingHours],
  )
  const timeValidation = useMemo(
    () => (effectiveDate && slot ? validateCateringTimeForDate(effectiveDate, slot, restaurantStatus?.openingHours ?? null) : null),
    [effectiveDate, slot, restaurantStatus?.openingHours],
  )

  const close = useCallback(() => setOpen(false), [])
  useBackButtonClose(open, setOpen)
  const backToBox = useCallback((nextOpen: boolean) => {
    if (!nextOpen) setStep('box')
  }, [])
  useBackButtonClose(open && step === 'details' && !result, backToBox)

  useEffect(() => {
    function onOpen(event: Event) {
      const detail = ((event as CustomEvent<OpenReservationDetail>).detail ?? {}) as OpenReservationDetail
      const candidate = detail.slug ? getPackage(detail.slug, nonHiddenPackages) : undefined
      const fallback = firstActivePackage(nonHiddenPackages) ?? nonHiddenPackages[0]
      const target = candidate && isPackageAvailable(candidate) ? candidate : fallback
      if (target) {
        setSlug(target.slug)
        setPkgGroup(target.group)
        setPicked({})
      }
      if (detail.occasion && occasions.some((o) => o.id === detail.occasion)) {
        setOccasion(detail.occasion as OccasionId)
      }
      setStep('box')
      setResult(null)
      setError('')
      setOpen(true)
    }
    window.addEventListener(OPEN_RESERVATION_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_RESERVATION_EVENT, onOpen)
  }, [nonHiddenPackages])

  function resizeNotes(el: HTMLTextAreaElement | null) {
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(180, Math.max(40, el.scrollHeight))}px`
    el.style.overflowY = el.scrollHeight > 180 ? 'auto' : 'hidden'
  }

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'instant' })
    if (step === 'details') resizeNotes(notesRef.current)
  }, [step, result])

  function changePackage(nextSlug: string) {
    const found = getPackage(nextSlug, nonHiddenPackages)
    if (!found || !isPackageAvailable(found)) return
    setSlug(nextSlug)
    setPkgGroup(found.group)
    setPicked({})
  }

  function changeGroup(nextGroup: 'party' | 'business') {
    setPkgGroup(nextGroup)
    const first = firstActivePackage(nonHiddenPackages, nextGroup)
    if (first && pkg.group !== nextGroup) changePackage(first.slug)
  }

  function changeQuantity(next: number) {
    const q = Math.min(10, Math.max(1, next))
    setQuantity(q)
    const max = (pkg?.burgers ?? 0) * q
    if (pickedTotal > max) setPicked({})
  }

  function stepFlavor(id: string, delta: number) {
    setPicked((prev) => {
      const current = prev[id] ?? 0
      const nextValue = Math.max(0, current + delta)
      const sum = Object.values(prev).reduce((a, b) => a + b, 0) - current + nextValue
      if (sum > need) return prev
      const copy = { ...prev, [id]: nextValue }
      if (nextValue === 0) delete copy[id]
      return copy
    })
  }

  function stepAddon(id: string, delta: number) {
    setAddons((prev) => {
      const nextValue = Math.min(20, Math.max(0, (prev[id] ?? 0) + delta))
      const copy = { ...prev, [id]: nextValue }
      if (nextValue === 0) delete copy[id]
      return copy
    })
  }

  function distributeEvenly() {
    const base = Math.floor(need / flavors.length)
    let rem = need % flavors.length
    const next: Record<string, number> = {}
    for (const f of flavors) {
      const val = base + (rem > 0 ? 1 : 0)
      if (rem > 0) rem -= 1
      if (val > 0) next[f.id] = val
    }
    setPicked(next)
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    if (!allPicked) {
      setStep('box')
      return
    }
    if (!effectiveDate) return setError('Wybierz datę odbioru lub dostawy.')
    const timeCheck = validateCateringTimeForDate(effectiveDate, slot, restaurantStatus?.openingHours ?? null)
    if (!timeCheck.ok) return setError(timeCheck.error)
    setSubmitting(true)
    try {
      const response = await fetch('/api/catering/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          packageSlug: pkg.slug,
          quantity,
          occasion,
          eventDate: effectiveDate,
          timeSlot: timeCheck.clock,
          fulfillment,
          address: fulfillment === 'delivery' ? address : undefined,
          flavors: picked,
          addons: Object.fromEntries(pickedAddons.map((a) => [a.id, addons[a.id]])),
          customerName: name,
          phone,
          email,
          notes,
          consent: staffMode ? true : consent,
        }),
      })
      const data = (await response.json()) as Partial<Result> & { error?: string }
      if (!response.ok) throw new Error(data.error ?? 'Nie udało się wysłać rezerwacji.')
      const created = data as Result
      setResult(created)
      onCreated?.(created)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nie udało się wysłać rezerwacji.')
    } finally {
      setSubmitting(false)
    }
  }

  function reset() {
    setResult(null)
    setStep('box')
    setPicked({})
    setAddons({})
    setNotes('')
    setConsent(false)
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        showCloseButton={false}
        data-keep-size={staffMode ? '' : undefined}
        overlayClassName="bg-black/45 backdrop-blur-none supports-backdrop-filter:backdrop-blur-none duration-200 ease-out data-closed:duration-150 max-sm:bg-[#f5f2ee]"
        className="inset-0 flex max-h-none w-full max-w-none translate-x-0 translate-y-0 transform-gpu flex-col gap-0 overflow-hidden rounded-none border-0 bg-[#f5f2ee] p-0 text-foreground ring-0 duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] data-open:slide-in-from-bottom-6 data-open:zoom-in-100 data-closed:duration-150 data-closed:ease-in data-closed:slide-out-to-bottom-4 data-closed:zoom-out-100 sm:inset-auto sm:left-1/2 sm:top-1/2 sm:h-[min(780px,90svh)] sm:max-h-[min(780px,90svh)] sm:max-w-xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:ring-1 sm:ring-black/5 sm:data-open:slide-in-from-bottom-0 sm:data-open:zoom-in-[0.97] sm:data-closed:slide-out-to-bottom-0 sm:data-closed:zoom-out-[0.97]"
      >
        <DialogClose className="absolute right-3.5 top-[max(0.875rem,env(safe-area-inset-top))] z-20 grid size-9 touch-manipulation place-items-center rounded-full bg-card text-foreground shadow-sm ring-1 ring-black/8 transition-colors hover:bg-muted sm:right-4 sm:top-4">
          <X className="size-4" aria-hidden="true" />
          <span className="sr-only">Zamknij</span>
        </DialogClose>

        {result ? (
          <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto p-6 text-center sm:p-10">
            <span className="grid size-16 place-items-center rounded-full bg-primary/10 text-primary">
              <CheckCircle2 className="size-9" aria-hidden="true" />
            </span>
            <DialogTitle className="mt-5 text-2xl font-black tracking-tight sm:text-3xl">
              Rezerwacja przyjęta!
            </DialogTitle>
            <DialogDescription className="mt-2.5 max-w-md text-sm text-muted-foreground sm:text-base">
              Zadzwonimy lub napiszemy, aby potwierdzić szczegóły. Zachowaj numer rezerwacji:
            </DialogDescription>
            <p className="mt-4 rounded-2xl bg-ink px-6 py-3 font-mono text-2xl font-bold tracking-widest text-club-gold">
              {result.reference}
            </p>
            <p className="mt-4 text-base font-bold sm:text-lg">
              {pkg.name}
              {quantity > 1 ? ` × ${quantity}` : ''} · {formatPln(result.totalPrice)}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {occasion === 'sylwester' ? `Sylwester (${effectiveDate})` : effectiveDate} · {slot}
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={close}
                className="h-11 rounded-full bg-primary px-7 text-sm font-bold text-primary-foreground shadow-sm hover:bg-primary/90"
              >
                Gotowe
              </button>
              <button
                type="button"
                onClick={reset}
                className="h-11 rounded-full bg-card px-6 text-sm font-semibold ring-1 ring-border hover:bg-muted"
              >
                Kolejna rezerwacja
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
            <div className="shrink-0 border-b border-border/70 bg-card">
              <div className="px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-4">
                <div className="pr-12">
                  <div className="flex h-5 items-center gap-1.5 overflow-hidden whitespace-nowrap">
                    <span className="truncate text-[11px] font-bold uppercase leading-none tracking-wider text-primary">
                      {occasion === 'sylwester' ? `Sylwester ${sylwester.year}` : 'Rezerwacja cateringu'}
                    </span>
                    {pkg.group === 'party' && (
                      <>
                        <span className="shrink-0 leading-none text-border" aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() => {
                            close()
                            openBoxChoice({ slug: pkg.slug })
                          }}
                          className="inline-flex h-5 shrink-0 items-center text-[11px] font-bold leading-none text-muted-foreground underline-offset-2 hover:text-primary hover:underline"
                        >
                          Wolisz na dzisiaj?
                        </button>
                      </>
                    )}
                  </div>
                  <DialogTitle className="mt-0.5 truncate text-lg font-black leading-tight tracking-tight sm:text-2xl">
                    {step === 'box' ? 'Skomponuj swój zestaw' : 'Termin i dane kontaktowe'}
                  </DialogTitle>
                  <DialogDescription className="sr-only">
                    Krok {step === 'box' ? '1 z 2: wybór zestawu i smaków' : '2 z 2: termin oraz dane kontaktowe'}
                  </DialogDescription>
                </div>

                <div className="mt-2.5 grid grid-cols-2 gap-1.5 rounded-xl bg-muted/70 p-1">
                  <button
                    type="button"
                    onClick={() => setStep('box')}
                    className={cn(
                      'flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors',
                      step === 'box' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <span className={cn('grid size-4 place-items-center rounded-full text-[10px]', step === 'box' ? 'bg-primary text-white' : 'bg-border text-foreground')}>
                      1
                    </span>
                    <span>Zestaw i smaki</span>
                  </button>
                  <button
                    type="button"
                    disabled={!allPicked}
                    onClick={() => {
                      if (allPicked) setStep('details')
                    }}
                    className={cn(
                      'flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-45',
                      step === 'details' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <span className={cn('grid size-4 place-items-center rounded-full text-[10px]', step === 'details' ? 'bg-primary text-white' : 'bg-border text-foreground')}>
                      2
                    </span>
                    <span>Termin i dane</span>
                  </button>
                </div>
              </div>

              {step === 'box' && (
                <div className="border-t border-border/50 bg-cream/40 px-4 py-2 sm:px-6">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">Burgery</span>
                      <span
                        className={cn(
                          'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-black tabular-nums',
                          pickedTotal === need
                            ? 'bg-emerald-100 text-emerald-800'
                            : pickedTotal > 0
                              ? 'bg-primary/10 text-primary'
                              : 'bg-card text-foreground ring-1 ring-border/80',
                        )}
                      >
                        {pickedTotal === need
                          ? `Gotowe (${need}/${need})`
                          : pickedTotal > 0
                            ? `Zostało ${need - pickedTotal} z ${need}`
                            : `Do wyboru: ${need}`}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {pickedTotal > 0 && (
                        <button
                          type="button"
                          onClick={() => setPicked({})}
                          className="h-6 touch-manipulation rounded-full px-2 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        >
                          Wyczyść
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={distributeEvenly}
                        className="h-6 touch-manipulation rounded-full bg-card px-2.5 text-[11px] font-bold text-foreground ring-1 ring-border transition-colors hover:bg-muted"
                      >
                        Po równo
                      </button>
                    </div>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-border/80" aria-hidden="true">
                    <div
                      className={cn('h-full rounded-full transition-all duration-300', pickedTotal === need ? 'bg-emerald-500' : 'bg-primary')}
                      style={{ width: `${Math.min(100, (pickedTotal / need) * 100)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            <div
              ref={scrollRef}
              className="min-h-0 min-w-0 flex-1 space-y-5 overflow-x-clip overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5"
            >
              {step === 'box' ? (
                <>
                  <section aria-label="Zestaw i liczba sztuk">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Zestaw</h3>
                      {(hasPartyGroup || hasBusinessGroup) && (
                        <div role="tablist" aria-label="Kategoria zestawów" className="inline-flex rounded-full bg-card p-0.5 ring-1 ring-border/80">
                          {(
                            [
                              ...(hasPartyGroup ? [['party', 'Party Box', false] as const] : []),
                              ...(hasBusinessGroup ? [['business', 'Business Box', !businessHasActive] as const] : []),
                            ]
                          ).map(([id, label, soon]) => (
                            <button
                              key={id}
                              type="button"
                              role="tab"
                              aria-selected={pkgGroup === id}
                              onClick={() => changeGroup(id)}
                              className={cn(
                                'inline-flex h-7 items-center gap-1 rounded-full px-3 text-[11px] font-bold transition-colors',
                                pkgGroup === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                              )}
                            >
                              <span>{label}</span>
                              {soon && (
                                <span
                                  className={cn(
                                    'rounded-full px-1.5 py-0.2 text-[9px] font-extrabold uppercase',
                                    pkgGroup === id ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800',
                                  )}
                                >
                                  Wkrótce
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="overflow-hidden rounded-2xl bg-card ring-1 ring-border/80">
                      <div className="divide-y divide-border/60">
                        {groupPackages.map((p) => {
                          const available = isPackageAvailable(p)
                          const selected = pkg.slug === p.slug
                          const infoOpen = expandedPkgInfo === p.slug
                          return (
                            <div
                              key={p.slug}
                              className={cn(
                                'transition-colors',
                                !available ? 'bg-muted/35 opacity-80' : selected ? 'bg-primary/[0.04]' : 'hover:bg-cream/60',
                              )}
                            >
                              <div className="flex min-h-[60px] items-center justify-between gap-2 px-3.5 py-2.5 sm:px-4">
                                <label className={cn('flex min-w-0 flex-1 items-center gap-3', available ? 'cursor-pointer' : 'cursor-not-allowed')}>
                                  <input
                                    type="radio"
                                    name="package"
                                    value={p.slug}
                                    disabled={!available}
                                    checked={selected}
                                    onChange={() => changePackage(p.slug)}
                                    className="sr-only"
                                  />
                                  <span
                                    className={cn(
                                      'grid size-5 shrink-0 place-items-center rounded-full border-2 transition-colors',
                                      !available
                                        ? 'border-border/70 bg-muted'
                                        : selected
                                          ? 'border-primary bg-primary text-white'
                                          : 'border-border bg-white',
                                    )}
                                  >
                                    {selected && available && <Check className="size-3 stroke-[3]" aria-hidden="true" />}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <p className="text-sm font-black leading-tight">{p.name}</p>
                                      {!available && (
                                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                          Wkrótce dostępne
                                        </span>
                                      )}
                                    </div>
                                    <p className="mt-0.5 text-xs text-muted-foreground">
                                      {p.audience} · {p.burgers} mini burgerów
                                    </p>
                                  </div>
                                </label>
                                <div className="flex shrink-0 items-center gap-2">
                                  <button
                                    type="button"
                                    aria-expanded={infoOpen}
                                    aria-label={`Co zawiera ${p.name}`}
                                    onClick={() => setExpandedPkgInfo((cur) => (cur === p.slug ? null : p.slug))}
                                    className={cn(
                                      'grid size-7 touch-manipulation place-items-center rounded-full transition-colors',
                                      infoOpen ? 'bg-primary text-white' : 'bg-muted/80 text-muted-foreground hover:bg-border hover:text-foreground',
                                    )}
                                  >
                                    <Info className="size-3.5" aria-hidden="true" />
                                  </button>
                                  <span className={cn('text-sm font-black sm:text-base', available ? 'text-primary' : 'text-muted-foreground')}>
                                    {formatPln(p.price)}
                                  </span>
                                </div>
                              </div>
                              {infoOpen && (
                                <ul className="border-t border-border/50 bg-cream/50 px-4 py-2.5 pl-12 text-xs text-muted-foreground">
                                  {p.items.map((item) => (
                                    <li key={item} className="flex items-center gap-1.5 py-0.5">
                                      <Check className="size-3 shrink-0 text-primary" aria-hidden="true" />
                                      <span>{item}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          )
                        })}
                        {pkgGroup === 'party' && (
                          <button
                            type="button"
                            onClick={() => {
                              close()
                              openBoxChoice({ slug: pkg.slug })
                            }}
                            className="flex min-h-[60px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-cream/60 sm:px-4"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-extrabold text-foreground sm:text-sm">Zamawiasz na dzisiaj?</p>
                              <p className="mt-0.5 text-[11px] text-muted-foreground sm:text-xs">
                                Party Box zamówisz też od ręki z menu
                              </p>
                            </div>
                            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-primary">
                              Na dziś <ArrowRight className="size-3.5" aria-hidden="true" />
                            </span>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center justify-between border-t border-border/80 bg-cream/60 px-4 py-2.5">
                        <span className="text-xs font-bold text-foreground sm:text-sm">Liczba zestawów</span>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            aria-label="Mniej zestawów"
                            disabled={quantity <= 1}
                            onClick={() => changeQuantity(quantity - 1)}
                            className="grid size-8 touch-manipulation place-items-center rounded-full bg-white ring-1 ring-border hover:bg-muted disabled:opacity-40"
                          >
                            <Minus className="size-3.5" aria-hidden="true" />
                          </button>
                          <span className="w-5 text-center text-sm font-black tabular-nums">{quantity}</span>
                          <button
                            type="button"
                            aria-label="Więcej zestawów"
                            disabled={quantity >= 10}
                            onClick={() => changeQuantity(quantity + 1)}
                            className="grid size-8 touch-manipulation place-items-center rounded-full bg-ink text-white hover:bg-primary disabled:opacity-40"
                          >
                            <Plus className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </section>

                  <section aria-label="Smaki mini burgerów">
                    <div className="mb-2 flex items-baseline justify-between gap-2">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Smaki mini burgerów</h3>
                      <span className="text-[11px] font-semibold text-muted-foreground">Wybierz dokładnie {need} szt.</span>
                    </div>

                    <div className="overflow-hidden rounded-2xl bg-card ring-1 ring-border/80">
                      <ul className="divide-y divide-border/60">
                        {flavors.map((f) => {
                          const count = picked[f.id] ?? 0
                          const infoOpen = expandedFlavorInfo === f.id
                          return (
                            <li
                              key={f.id}
                              className={cn(
                                'px-3 py-2.5 transition-colors sm:px-4',
                                count > 0 && 'bg-primary/[0.035]',
                              )}
                            >
                              <div className="flex min-w-0 items-center gap-3 sm:gap-3.5">
                                <div className="relative size-11 shrink-0 overflow-hidden rounded-xl bg-cream sm:size-12">
                                  <ProductPhoto src={f.image} alt={f.name} sizes="48px" />
                                </div>

                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <span className="truncate text-sm font-black tracking-tight">{f.name}</span>
                                    <button
                                      type="button"
                                      aria-expanded={infoOpen}
                                      aria-label={`Skład i sosy: ${f.name}`}
                                      onClick={() => setExpandedFlavorInfo((cur) => (cur === f.id ? null : f.id))}
                                      className={cn(
                                        'grid size-5 shrink-0 touch-manipulation place-items-center rounded-full transition-colors',
                                        infoOpen ? 'bg-primary text-white' : 'bg-muted text-muted-foreground hover:bg-border hover:text-foreground',
                                      )}
                                    >
                                      <Info className="size-3" aria-hidden="true" />
                                    </button>
                                  </div>
                                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted-foreground sm:text-xs">{f.description}</p>
                                </div>

                                <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                                  <button
                                    type="button"
                                    aria-label={`Mniej: ${f.name}`}
                                    disabled={count === 0}
                                    onClick={() => stepFlavor(f.id, -1)}
                                    className="grid size-8 touch-manipulation place-items-center rounded-full bg-muted text-foreground hover:bg-border disabled:opacity-30"
                                  >
                                    <Minus className="size-3.5" aria-hidden="true" />
                                  </button>
                                  <span className="w-5 text-center text-sm font-black tabular-nums">{count}</span>
                                  <button
                                    type="button"
                                    aria-label={`Więcej: ${f.name}`}
                                    disabled={pickedTotal >= need}
                                    onClick={() => stepFlavor(f.id, 1)}
                                    className="grid size-8 touch-manipulation place-items-center rounded-full bg-ink text-white hover:bg-primary disabled:opacity-30"
                                  >
                                    <Plus className="size-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              </div>
                              {infoOpen && (
                                <div className="mt-2 rounded-xl bg-cream/80 px-3 py-2 text-xs text-foreground/85 ring-1 ring-border/60">
                                  <p>{f.description}</p>
                                  <p className="mt-1 font-bold text-primary">Sosy: {f.sauces}</p>
                                </div>
                              )}
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                  </section>

                  {packageAddons.length > 0 && (
                    <section aria-label="Dodaj do zamówienia">
                      <div className="mb-2 flex items-baseline justify-between gap-2">
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Dodaj do zamówienia</h3>
                        <span className="text-[11px] font-semibold text-muted-foreground">
                          {addonsTotal > 0 ? `+${formatPln(addonsTotal)}` : 'Opcjonalnie'}
                        </span>
                      </div>

                      <div className="overflow-hidden rounded-2xl bg-card ring-1 ring-border/80">
                        <ul className="divide-y divide-border/60">
                          {packageAddons.map((a) => {
                            const count = addons[a.id] ?? 0
                            return (
                              <li
                                key={a.id}
                                className={cn(
                                  'px-3 py-2.5 transition-colors sm:px-4',
                                  count > 0 && 'bg-primary/[0.035]',
                                )}
                              >
                                <div className="flex min-w-0 items-center gap-3 sm:gap-3.5">
                                  <div className="relative size-10 shrink-0 overflow-hidden rounded-xl bg-cream sm:size-11">
                                    <ProductPhoto src={a.image} alt={a.name} sizes="44px" />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-baseline justify-between gap-2">
                                      <span className="truncate text-sm font-black tracking-tight">{a.name}</span>
                                      <span className="shrink-0 text-xs font-extrabold text-primary">+{formatPln(a.price)}</span>
                                    </div>
                                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground sm:text-xs">{a.description}</p>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                                    <button
                                      type="button"
                                      aria-label={`Mniej: ${a.name}`}
                                      disabled={count === 0}
                                      onClick={() => stepAddon(a.id, -1)}
                                      className="grid size-8 touch-manipulation place-items-center rounded-full bg-muted text-foreground hover:bg-border disabled:opacity-30"
                                    >
                                      <Minus className="size-3.5" aria-hidden="true" />
                                    </button>
                                    <span className="w-5 text-center text-sm font-black tabular-nums">{count}</span>
                                    <button
                                      type="button"
                                      aria-label={`Więcej: ${a.name}`}
                                      disabled={count >= 20}
                                      onClick={() => stepAddon(a.id, 1)}
                                      className="grid size-8 touch-manipulation place-items-center rounded-full bg-ink text-white hover:bg-primary disabled:opacity-30"
                                    >
                                      <Plus className="size-3.5" aria-hidden="true" />
                                    </button>
                                  </div>
                                </div>
                              </li>
                            )
                          })}
                        </ul>
                      </div>
                    </section>
                  )}
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-3 rounded-2xl bg-card px-4 py-3 ring-1 ring-border/80">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-black">
                        {pkg.name} {quantity > 1 ? `× ${quantity}` : ''} · {formatPln(total)}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        Wybrane mini burgery: {need}/{need}
                        {pickedAddons.length > 0 &&
                          ` · Dodatki: ${pickedAddons.map((a) => `${a.name} ×${addons[a.id]}`).join(', ')}`}
                      </p>
                    </div>
                    <button type="button" onClick={() => setStep('box')} className="shrink-0 text-xs font-bold text-primary hover:underline">
                      Zmień
                    </button>
                  </div>

                  <section aria-label="Okazja i termin" className="rounded-2xl bg-card p-4 ring-1 ring-border/80">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Okazja i termin</h3>

                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {visibleOccasions.map((o) => (
                        <button
                          key={o.id}
                          type="button"
                          aria-pressed={occasion === o.id}
                          onClick={() => setOccasion(o.id)}
                          className={cn(
                            'h-8 touch-manipulation rounded-full px-3.5 text-xs font-bold transition-colors',
                            occasion === o.id ? 'bg-primary text-primary-foreground shadow-sm' : 'bg-cream text-foreground/80 ring-1 ring-border hover:bg-muted',
                          )}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>

                    <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {occasion === 'sylwester' ? (
                        <div className="flex h-10 items-center gap-2 rounded-xl bg-ink px-3.5 text-xs font-bold text-club-gold sm:text-sm">
                          <CalendarDays className="size-4 shrink-0" aria-hidden="true" /> 31 grudnia {sylwester.year}
                        </div>
                      ) : (
                        <input
                          type="date"
                          required
                          aria-label="Data odbioru"
                          min={tomorrowIso()}
                          value={date}
                          onChange={(e) => {
                            setDate(e.target.value)
                            setError('')
                          }}
                          className={inputClass}
                        />
                      )}
                      <div className="relative flex items-center">
                        <Clock className="pointer-events-none absolute left-3.5 size-4 text-primary/80" aria-hidden="true" />
                        <input
                          type="time"
                          required
                          aria-label="Godzina odbioru lub dostawy"
                          value={slot}
                          min={timeWindow && !timeWindow.closed && timeWindow.maxMinutes < 1440 ? timeWindow.minClock : undefined}
                          max={timeWindow && !timeWindow.closed && timeWindow.maxMinutes < 1440 ? timeWindow.maxClock : undefined}
                          onChange={(e) => {
                            setSlot(e.target.value)
                            setError('')
                          }}
                          className={cn(
                            inputClass,
                            'pl-10 tabular-nums',
                            timeValidation && !timeValidation.ok && 'border-primary/70 bg-primary/[0.04]',
                          )}
                        />
                      </div>
                    </div>

                    {timeWindow ? (
                      timeWindow.closed ? (
                        <p className="mt-2 text-xs font-semibold text-[#b3160e]">
                          W wybrany dzień lokal jest nieczynny. Wybierz inną datę.
                        </p>
                      ) : timeValidation && !timeValidation.ok ? (
                        <p className="mt-2 text-xs font-semibold text-[#b3160e]">
                          {timeValidation.error}
                        </p>
                      ) : (
                        <p className="mt-2 text-[11px] text-muted-foreground">
                          Wpisz dowolną godzinę od <strong className="font-bold text-foreground">{timeWindow.minClock}</strong> do{' '}
                          <strong className="font-bold text-foreground">{timeWindow.maxClock}</strong> (lokal czynny{' '}
                          {timeWindow.openClock} - {timeWindow.closeClock}, bufor +/-15 min).
                        </p>
                      )
                    ) : (
                      <p className="mt-2 text-[11px] text-muted-foreground">
                        Wybierz datę, aby sprawdzić dopuszczalne godziny (min. 15 min po otwarciu i 15 min przed zamknięciem).
                      </p>
                    )}

                    <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl bg-muted/60 p-1">
                      {(
                        [
                          ['pickup', 'Odbiór w lokalu', Store],
                          ['delivery', 'Dostawa', Truck],
                        ] as const
                      ).map(([id, label, Icon]) => (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={fulfillment === id}
                          onClick={() => setFulfillment(id)}
                          className={cn(
                            'flex h-9 touch-manipulation items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors',
                            fulfillment === id ? 'bg-white text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                          )}
                        >
                          <Icon className={cn('size-3.5', fulfillment === id && 'text-primary')} aria-hidden="true" />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>

                    {fulfillment === 'pickup' ? (
                      <p className="mt-2.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <MapPin className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                        Odbiór pod adresem: {CATERING_ADDRESS}
                      </p>
                    ) : (
                      <div className="mt-2.5">
                        <input
                          required
                          aria-label="Adres dostawy"
                          placeholder="Ulica, numer budynku/mieszkania, miejscowość"
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          className={inputClass}
                          autoComplete="street-address"
                        />
                        <p className="mt-1 text-[11px] text-muted-foreground">Koszt dostawy potwierdzimy przy rozmowie telefonicznej.</p>
                      </div>
                    )}
                  </section>

                  <section aria-label="Dane kontaktowe" className="rounded-2xl bg-card p-4 ring-1 ring-border/80">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Twoje dane</h3>
                    <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-1 block text-xs font-bold">Imię i nazwisko</span>
                        <input
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          className={inputClass}
                          autoComplete="name"
                          placeholder="Jan Kowalski"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-xs font-bold">Telefon</span>
                        <input
                          required
                          type="tel"
                          inputMode="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          className={inputClass}
                          autoComplete="tel"
                          placeholder="500 100 200"
                        />
                      </label>
                    </div>
                    <div className="mt-2.5 grid grid-cols-1 gap-2.5">
                      <label className="block">
                        <span className="mb-1 block text-xs font-bold">E-mail (opcjonalnie)</span>
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className={inputClass}
                          autoComplete="email"
                          placeholder="jan@example.com"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-xs font-bold">Uwagi (opcjonalnie)</span>
                        <textarea
                          ref={notesRef}
                          rows={1}
                          value={notes}
                          onChange={(e) => {
                            setNotes(e.target.value)
                            resizeNotes(e.currentTarget)
                          }}
                          maxLength={600}
                          className="min-h-10 w-full resize-none overflow-hidden rounded-xl border border-border bg-cream/60 px-3.5 py-2.5 text-sm leading-snug outline-none transition-colors placeholder:text-foreground/35 focus:border-primary focus:bg-white focus:ring-2 focus:ring-primary/20"
                          placeholder="Sosy, alergie, godzina, dodatkowe prośby..."
                        />
                      </label>
                    </div>

                    {!staffMode && (
                      <label className="mt-3.5 flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-foreground/80">
                        <input
                          type="checkbox"
                          required
                          checked={consent}
                          onChange={(e) => setConsent(e.target.checked)}
                          className="mt-0.5 size-4 shrink-0 accent-primary"
                        />
                        <span>
                          Zgadzam się na kontakt w sprawie rezerwacji. Rezerwacja staje się wiążąca po potwierdzeniu telefonicznym przez Yummy.
                        </span>
                      </label>
                    )}
                  </section>

                  {error && (
                    <p role="alert" className="rounded-xl bg-primary/10 px-4 py-3 text-sm font-semibold text-[#b3160e]">
                      {error}
                    </p>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-border bg-card px-4 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4">
              {step === 'box' ? (
                <>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Razem</p>
                    <p className="text-xl font-black leading-none tracking-tight text-primary sm:text-2xl">{formatPln(total)}</p>
                  </div>
                  <button
                    type="button"
                    disabled={!allPicked}
                    onClick={() => setStep('details')}
                    className="inline-flex h-11 touch-manipulation items-center gap-2 rounded-full bg-primary px-5 text-xs font-bold text-primary-foreground shadow-md shadow-primary/25 transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none sm:px-6 sm:text-sm"
                  >
                    <span>{allPicked ? 'Dalej: termin i dane' : `Wybierz jeszcze ${need - pickedTotal}`}</span>
                    {allPicked && <ArrowRight className="size-4" aria-hidden="true" />}
                  </button>
                </>
              ) : (
                <>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Razem</p>
                    <p className="text-xl font-black leading-none tracking-tight text-primary sm:text-2xl">{formatPln(total)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={`tel:${CATERING_PHONE_TEL}`}
                      aria-label={`Zadzwoń ${CATERING_PHONE_DISPLAY}`}
                      className="hidden size-11 place-items-center rounded-full ring-1 ring-border hover:bg-muted sm:grid"
                    >
                      <Phone className="size-4" aria-hidden="true" />
                    </a>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex h-11 touch-manipulation items-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground shadow-md shadow-primary/25 transition-colors hover:bg-primary/90 disabled:opacity-60 sm:px-6"
                    >
                      {submitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                      <span>{staffMode ? 'Dodaj katering' : 'Wyślij rezerwację'}</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
