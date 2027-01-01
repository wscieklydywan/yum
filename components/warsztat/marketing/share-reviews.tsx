'use client'

import { useState } from 'react'
import useSWR, { mutate as mutateCache } from 'swr'
import { SHARE_REVIEW_COUNT_KEY } from './use-pending-reviews'
import { toast } from 'sonner'
import { Check, ExternalLink, Link2, Loader2, Search, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { fetchJson } from './economics-parts'

type ShareReview = {
  user_id: string
  status: 'pending' | 'approved' | 'rejected'
  submitted_at: string
  reviewed_at: string | null
  full_name: string | null
  email: string | null
  code: string | null
  visits: number
  visits_since: number
  post_url: string | null
}

const KEY = '/api/workshop/share-reviews'
const when = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

const statusLabel = { pending: 'Do sprawdzenia', approved: 'Zaakceptowane', rejected: 'Odrzucone' } as const

export function ShareReviews() {
  const { data, error, isLoading, mutate } = useSWR<ShareReview[]>(KEY, fetchJson)
  const [busy, setBusy] = useState<string | null>(null)

  async function decide(review: ShareReview, approve: boolean) {
    setBusy(review.user_id)
    try {
      const response = await fetch(KEY, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: review.user_id, approve }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error ?? 'Nie udało się zapisać decyzji.')
      toast.success(approve ? 'Stars dopisane klientowi.' : 'Udostępnienie odrzucone.')
      await mutate()
      void mutateCache(SHARE_REVIEW_COUNT_KEY)
    } catch (cause) {
      toast.error((cause as Error).message)
    } finally {
      setBusy(null)
    }
  }

  if (error) return <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error.message}</p>
  if (isLoading || !data) return <div className="flex justify-center p-6"><Loader2 className="size-5 animate-spin text-primary" aria-label="Wczytywanie" /></div>

  const pending = data.filter((r) => r.status === 'pending')
  const approved = data.filter((r) => r.status === 'approved')
  const withVisits = approved.filter((r) => r.visits > 0).length

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-zinc-600">
        {pending.length > 0 ? `${pending.length} czeka na decyzję.` : 'Nic nie czeka na decyzję.'}
        {approved.length > 0 && ` Z zaakceptowanych (14 dni) ${withVisits} z ${approved.length} przyniosło choć jedno wejście.`}
      </p>
      {data.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 p-4 text-sm text-zinc-500">Nikt jeszcze nie zgłosił udostępnienia.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-white">
          {data.map((review) => (
            <li key={review.user_id} className="flex flex-wrap items-center gap-3 p-3">
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-bold text-zinc-900">{review.full_name || review.email || 'Klient'}</span>
                <span className="truncate text-xs text-zinc-500">
                  {review.email} · zgłosił {when.format(new Date(review.submitted_at))}
                </span>
                {review.post_url && (
                  <a
                    href={review.post_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1.5 inline-flex w-fit max-w-full items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 ring-1 ring-blue-200 hover:bg-blue-100"
                  >
                    <Link2 className="size-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">Post klienta: {review.post_url.replace(/^https:\/\/(www\.)?/, '')}</span>
                  </a>
                )}
                {review.code && (
                  <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                    <a
                      href={`/s/${review.code}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-primary underline-offset-2 hover:underline"
                    >
                      <ExternalLink className="size-3" aria-hidden="true" />
                      Link klienta /s/{review.code}
                    </a>
                    <a
                      href={`https://www.facebook.com/search/posts/?q=${encodeURIComponent(`${typeof window === 'undefined' ? '' : window.location.origin}/s/${review.code}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-zinc-600 underline-offset-2 hover:underline"
                    >
                      <Search className="size-3" aria-hidden="true" />
                      Szukaj posta na Facebooku
                    </a>
                  </span>
                )}
              </div>
              <div className="flex flex-col items-end">
                <span className={cn('text-sm font-bold tabular-nums', review.visits > 0 ? 'text-emerald-700' : 'text-zinc-400')}>
                  {review.visits} {review.visits === 1 ? 'wejście' : 'wejść'}
                </span>
                <span className="text-[11px] text-zinc-500">{review.visits_since} od zgłoszenia</span>
              </div>
              {review.status === 'pending' ? (
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy === review.user_id}
                    onClick={() => decide(review, false)}
                    className="inline-flex h-9 items-center gap-1 rounded-full border border-zinc-300 px-3 text-xs font-bold text-zinc-700 hover:bg-zinc-50 disabled:opacity-60"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                    Odrzuć
                  </button>
                  <button
                    type="button"
                    disabled={busy === review.user_id || !review.post_url}
                    title={review.post_url ? undefined : 'Klient nie wkleił linku do posta'}
                    onClick={() => decide(review, true)}
                    className="inline-flex h-9 items-center gap-1 rounded-full bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {busy === review.user_id ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Check className="size-3.5" aria-hidden="true" />}
                    Akceptuj
                  </button>
                </div>
              ) : (
                <span className={cn('rounded-full px-2.5 py-1 text-xs font-bold', review.status === 'approved' ? 'bg-emerald-50 text-emerald-700' : 'bg-zinc-100 text-zinc-600')}>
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
