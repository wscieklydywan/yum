'use client'

import useSWR from 'swr'
import { useBroadcastRefresh } from '@/lib/use-broadcast-refresh'
import { fetchJson } from './economics-parts'

type ReviewCount = { pending: number }

export const SHARE_REVIEW_COUNT_KEY = '/api/workshop/share-reviews?summary=count'
export const GOOGLE_REVIEW_COUNT_KEY = '/api/workshop/google-reviews?summary=count'
const REVIEW_KEYS = [SHARE_REVIEW_COUNT_KEY, GOOGLE_REVIEW_COUNT_KEY, '/api/workshop/share-reviews', '/api/workshop/google-reviews'] as const
const REVIEWS_TOPIC = 'workshop:reviews'
// No polling: the DB trigger on the review tables broadcasts a refresh when a submission arrives or changes.
const options = { revalidateOnFocus: false, revalidateIfStale: false, shouldRetryOnError: false }

export function usePendingReviews(enabled = true) {
  useBroadcastRefresh(REVIEWS_TOPIC, REVIEW_KEYS, enabled)
  const { data: shares } = useSWR<ReviewCount>(enabled ? SHARE_REVIEW_COUNT_KEY : null, fetchJson, options)
  const { data: google } = useSWR<ReviewCount>(enabled ? GOOGLE_REVIEW_COUNT_KEY : null, fetchJson, options)
  const sharesPending = shares?.pending ?? 0
  const googlePending = google?.pending ?? 0
  return { sharesPending, googlePending, total: sharesPending + googlePending }
}
