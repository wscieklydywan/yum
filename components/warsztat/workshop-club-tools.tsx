'use client'

import { useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { LoaderCircle, MailPlus, Save, Send, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { describeRate, MAX_LOYALTY_POINTS, MAX_LOYALTY_SPEND, purchasePoints, type LoyaltyRate } from '@/lib/loyalty-rate'

const card = 'rounded-2xl border border-zinc-200/80 bg-white p-4 sm:p-5 shadow-xs'
const inputClass = 'h-11 min-w-0 flex-1 rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 text-base text-zinc-900 outline-none transition-colors placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white sm:text-sm'

async function fetchRate(url: string): Promise<{ rate: LoyaltyRate }> {
  const response = await fetch(url)
  const result = await response.json()
  if (!response.ok) throw new Error(result.error ?? 'Nie udało się pobrać przelicznika.')
  return result
}

export function useLoyaltyRate() {
  return useSWR('/api/workshop/loyalty', fetchRate, { revalidateOnFocus: false, dedupingInterval: 60_000 })
}

export function ClubInviteCard() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = email.trim().toLowerCase()
    if (!value) return
    setBusy(true)
    try {
      const response = await fetch('/api/workshop/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: value }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error)
      toast.success(`Zaproszenie wysłane na ${value}`)
      setEmail('')
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : 'Nie udało się wysłać zaproszenia.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      aria-labelledby="club-invite-title"
      className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/[0.06] via-white to-amber-50/60 p-4 shadow-xs sm:p-5"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-white shadow-xs">
          <MailPlus className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="club-invite-title" className="text-[15px] font-bold tracking-tight text-zinc-900">
              Zaproś do Yummy Club
            </h2>
            <span className="inline-flex h-5 items-center rounded-full bg-primary/10 px-2 text-[10px] font-bold uppercase tracking-wider text-primary">
              Nowy członek
            </span>
          </div>
          <p className="mt-0.5 text-xs leading-relaxed text-zinc-600">
            Wyślij link aktywacyjny mailem - klient uzupełni imię, telefon i od razu dołączy do programu Stars.
          </p>
        </div>
      </div>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <label className="sr-only" htmlFor="club-invite-email">Adres e-mail zapraszanej osoby</label>
        <input
          id="club-invite-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="klient@example.com"
          autoComplete="off"
          maxLength={254}
          className="h-12 w-full min-w-0 rounded-xl border border-zinc-200/90 bg-white px-3.5 text-base text-zinc-900 shadow-2xs outline-none transition-colors placeholder:text-zinc-400 focus:border-primary/50 sm:h-11 sm:flex-1 sm:text-sm"
          required
        />
        <button
          type="submit"
          disabled={busy}
          className="flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-5 text-xs font-bold text-white shadow-xs transition-opacity hover:opacity-95 disabled:opacity-60"
        >
          {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
          Wyślij zaproszenie
        </button>
      </form>
    </section>
  )
}

export function LoyaltyRateCard() {
  const { data, mutate } = useLoyaltyRate()
  const [draft, setDraft] = useState<{ points: string; spend: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const rate = data?.rate
  const points = draft?.points ?? (rate ? String(rate.points) : '')
  const spend = draft?.spend ?? (rate ? String(rate.spend).replace('.', ',') : '')
  const preview: LoyaltyRate = { points: Number(points), spend: Number(spend.replace(',', '.')) }
  const previewValid = Number.isInteger(preview.points) && preview.points >= 0 && preview.spend > 0

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!previewValid) {
      toast.error('Podaj poprawne wartości przelicznika.')
      return
    }
    setBusy(true)
    try {
      const response = await fetch('/api/workshop/loyalty', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(preview),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error)
      await mutate(result, { revalidate: false })
      setDraft(null)
      toast.success(`Zapisano: ${describeRate(result.rate)}`)
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : 'Nie udało się zapisać przelicznika.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="loyalty-rate-title" className={card}>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700">
          <Sparkles className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id="loyalty-rate-title" className="text-[15px] font-bold tracking-tight text-zinc-900">
            Przelicznik punktów
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-zinc-500">
            Ile Stars dostaje klient Yummy Club za wydane złotówki przy zamówieniu.
          </p>
        </div>
      </div>
      <form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-zinc-500">
          Punkty
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_LOYALTY_POINTS}
            step={1}
            value={points}
            onChange={(event) => setDraft({ points: event.target.value, spend })}
            className={`${inputClass} w-24 flex-none font-semibold`}
            required
          />
        </label>
        <span className="pb-3 text-xs text-zinc-500">za każde</span>
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-zinc-500">
          Złotych
          <input
            type="text"
            inputMode="decimal"
            value={spend}
            onChange={(event) => setDraft({ points, spend: event.target.value })}
            pattern="[0-9]+([,.][0-9]{1,2})?"
            maxLength={String(MAX_LOYALTY_SPEND).length + 3}
            className={`${inputClass} w-24 flex-none font-semibold`}
            required
          />
        </label>
        <button
          type="submit"
          disabled={busy || !draft}
          className="flex h-11 items-center gap-1.5 rounded-xl bg-zinc-900 px-4 text-xs font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
        >
          {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
          Zapisz
        </button>
      </form>
      <p className="mt-3 rounded-xl bg-[#faf9f7] px-3 py-2 text-xs text-zinc-600">
        {previewValid
          ? `Przykład: zamówienie za 87,50 zł = ${purchasePoints(87.5, preview)} pkt`
          : 'Wpisz wartości, aby zobaczyć przykład.'}
      </p>
    </section>
  )
}
