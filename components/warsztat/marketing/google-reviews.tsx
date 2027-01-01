'use client'

import { useState } from 'react'
import useSWR, { mutate as mutateCache } from 'swr'
import { GOOGLE_REVIEW_COUNT_KEY } from './use-pending-reviews'
import { toast } from 'sonner'
import { Check, ExternalLink, Loader2, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { RESTAURANT } from '@/lib/restaurant'
import { fetchJson } from './economics-parts'

type GoogleReview = {
  user_id: string
  status: 'pending' | 'approved' | 'rejected'
  submitted_at: string
  reviewed_at: string | null
  google_name: string
  full_name: string | null
  email: string | null
}

const KEY = '/api/workshop/google-reviews'
const when = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const statusLabel = { pending: 'Do sprawdzenia', approved: 'Zaakceptowane', rejected: 'Odrzucone' } as const

export function GoogleReviews() {
  const { data, error, isLoading, mutate } = useSWR<GoogleReview[]>(KEY, fetchJson)
  const [busy, setBusy] = useState<string | null>(null)

  async function decide(review: GoogleReview, approve: boolean) {
    setBusy(review.user_id)
    try {
      const response = await fetch(KEY, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: review.user_id, approve }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error ?? 'Nie udało się zapisać decyzji.')
      toast.success(approve ? 'Stars dopisane klientowi.' : 'Opinia odrzucona.')
      await mutate()
      void mutateCache(GOOGLE_REVIEW_COUNT_KEY)
    } catch (cause) {
      toast.error((cause as Error).message)
    } finally {
      setBusy(null)
    }
  }

  if (error) return <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error.message}</p>
  if (isLoading || !data) return <div className="flex justify-center p-6"><Loader2 className="size-5 animate-spin text-primary" aria-label="Wczytywanie" /></div>

  const pending = data.filter((r) => r.status === 'pending').length

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-zinc-600">
          {pending > 0 ? `${pending} czeka na decyzję.` : 'Nic nie czeka na decyzję.'} Sprawdź na wizytówce, czy jest opinia od podanej osoby.
        </p>
        <a
          href={RESTAURANT.mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-zinc-700"
        >
          Otwórz wizytówkę <ExternalLink className="size-3" aria-hidden="true" />
        </a>
      </div>
      {data.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 p-4 text-sm text-zinc-500">Nikt jeszcze nie zgłosił opinii.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-white">
          {data.map((review) => (
            <li key={review.user_id} className="flex flex-wrap items-center gap-3 p-3">
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-bold text-zinc-900">
                  W Google jako: <span className="text-primary">{review.google_name}</span>
                </span>
                <span className="truncate text-xs text-zinc-500">
                  {review.full_name || 'Klient'} · {review.email} · zgłosił {when.format(new Date(review.submitted_at))}
                </span>
              </div>
              {review.status === 'pending' ? (
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy === review.user_id}
                    onClick={() => decide(review, false)}
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-zinc-300 px-3 text-xs font-bold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                  >
                    <X className="size-3.5" aria-hidden="true" /> Nie ma
                  </button>
                  <button
                    type="button"
                    disabled={busy === review.user_id}
                    onClick={() => decide(review, true)}
                    className="inline-flex h-8 items-center gap-1 rounded-full bg-[#1f7a4a] px-3 text-xs font-bold text-white hover:bg-[#1a6a40] disabled:opacity-50"
                  >
                    {busy === review.user_id ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Check className="size-3.5" aria-hidden="true" />}
                    Jest, przyznaj
                  </button>
                </div>
              ) : (
                <span
                  className={cn(
                    'rounded-full px-2.5 py-1 text-xs font-bold',
                    review.status === 'approved' ? 'bg-emerald-50 text-emerald-700' : 'bg-zinc-100 text-zinc-600',
                  )}
                >
                  {statusLabel[review.status]}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
