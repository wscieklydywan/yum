'use client'

import useSWR from 'swr'
import { useBroadcastRefresh } from '@/lib/use-broadcast-refresh'
import { fetchJson } from './economics-parts'

type Reviewable = { status: 'pending' | 'approved' | 'rejected' }

// Same keys as ShareReviews / GoogleReviews, so a decision there refreshes the badge immediately.
const SHARE_KEY = '/api/workshop/share-reviews'
const GOOGLE_KEY = '/api/workshop/google-reviews'
const REVIEW_KEYS = [SHARE_KEY, GOOGLE_KEY] as const
const REVIEWS_TOPIC = 'workshop:reviews'
// No polling: the DB trigger on the review tables broadcasts a refresh when a submission arrives or changes.
const options = { revalidateOnFocus: false, shouldRetryOnError: false }

const countPending = (rows: Reviewable[] | undefined) => (Array.isArray(rows) ? rows.filter((row) => row.status === 'pending').length : 0)

export function usePendingReviews(enabled = true) {
  useBroadcastRefresh(REVIEWS_TOPIC, REVIEW_KEYS, enabled)
  const { data: shares } = useSWR<Reviewable[]>(enabled ? SHARE_KEY : null, fetchJson, options)
  const { data: google } = useSWR<Reviewable[]>(enabled ? GOOGLE_KEY : null, fetchJson, options)
  const sharesPending = countPending(shares)
  const googlePending = countPending(google)
  return { sharesPending, googlePending, total: sharesPending + googlePending }
}
