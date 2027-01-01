export type Utm = { source?: string; medium?: string; campaign?: string; content?: string; term?: string }

const STORAGE_KEY = 'yummy_utm'
const CLICK_STORAGE_KEY = 'yummy_utm_clicks'
const ATTRIBUTION_WINDOW_MS = 30 * 24 * 60 * 60 * 1000
const FIELDS = ['source', 'medium', 'campaign', 'content', 'term'] as const
const CAMPAIGN_SLUG = /^[a-z0-9_-]{1,80}$/
const recordedClicksInSession = new Set<string>()

function warsawDay() {
  try {
    return new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

export function trackCampaignClick(campaign: string | undefined) {
  if (typeof window === 'undefined') return
  const slug = campaign?.trim().toLowerCase() ?? ''
  if (!CAMPAIGN_SLUG.test(slug)) return

  const day = warsawDay()
  const sessionKey = `${day}:${slug}`
  if (recordedClicksInSession.has(sessionKey)) return

  let storedToday: Record<string, string> = {}
  try {
    const raw = localStorage.getItem(CLICK_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as unknown
      if (parsed && typeof parsed === 'object') {
        for (const [key, value] of Object.entries(parsed)) {
          if (value === day) storedToday[key] = day
        }
      }
    }
    if (storedToday[slug] === day) {
      recordedClicksInSession.add(sessionKey)
      return
    }
    recordedClicksInSession.add(sessionKey)
    storedToday[slug] = day
    localStorage.setItem(CLICK_STORAGE_KEY, JSON.stringify(storedToday))
  } catch {
    recordedClicksInSession.add(sessionKey)
  }

  void fetch('/api/campaigns/click', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ campaign: slug }),
    keepalive: true,
  }).catch(() => {})
}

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
  if (utm.campaign) trackCampaignClick(utm.campaign)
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
