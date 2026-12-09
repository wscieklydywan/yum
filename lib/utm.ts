export type Utm = { source?: string; medium?: string; campaign?: string; content?: string; term?: string }

const STORAGE_KEY = 'yummy_utm'
const ATTRIBUTION_WINDOW_MS = 30 * 24 * 60 * 60 * 1000
const FIELDS = ['source', 'medium', 'campaign', 'content', 'term'] as const

export function captureUtm() {
  if (typeof window === 'undefined') return
  const params = new URLSearchParams(window.location.search)
  const utm: Utm = {}
  for (const field of FIELDS) {
    const value = params.get(`utm_${field}`)?.trim()
    if (value) utm[field] = value.slice(0, 80)
  }
  if (!utm.source && params.has('gclid')) Object.assign(utm, { source: 'google', medium: 'cpc' })
  if (!utm.source && params.has('fbclid')) Object.assign(utm, { source: 'facebook', medium: 'paid_social' })
  if (!utm.source && !utm.campaign) return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...utm, at: Date.now() }))
  } catch {}
}

export function readUtm(): Utm | undefined {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return undefined
    const stored = JSON.parse(raw) as Utm & { at?: number }
    if (!stored.at || Date.now() - stored.at > ATTRIBUTION_WINDOW_MS) {
      localStorage.removeItem(STORAGE_KEY)
      return undefined
    }
    const { at: _at, ...utm } = stored
    return utm
  } catch {
    return undefined
  }
}

export function sanitizeUtm(input: unknown) {
  const empty = { utm_source: null, utm_medium: null, utm_campaign: null, utm_content: null, utm_term: null }
  if (!input || typeof input !== 'object') return empty
  const source = input as Record<string, unknown>
  const clean = (value: unknown) => typeof value === 'string' ? value.replace(/[^\p{L}\p{N}_\-. ]/gu, '').trim().slice(0, 80) || null : null
  return {
    utm_source: clean(source.source)?.toLowerCase() ?? null,
    utm_medium: clean(source.medium)?.toLowerCase() ?? null,
    utm_campaign: clean(source.campaign)?.toLowerCase() ?? null,
    utm_content: clean(source.content),
    utm_term: clean(source.term),
  }
}
