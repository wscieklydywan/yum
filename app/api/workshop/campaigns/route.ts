import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'
import { invalidateAnalytics } from '@/lib/analytics-server'
import { slugifyUtm } from '@/lib/analytics'

const PLATFORMS = ['meta', 'google', 'tiktok', 'other'] as const
const STATUSES = ['planned', 'active', 'paused', 'ended'] as const
const DATE = /^\d{4}-\d{2}-\d{2}$/
const bad = (error: string) => NextResponse.json({ error }, { status: 400 })
const num = (value: unknown) => (value === '' || value === null || value === undefined ? null : Number(String(value).replace(',', '.')))
const int = (value: unknown) => {
  const parsed = num(value)
  return parsed === null ? null : Number.isInteger(parsed) && parsed >= 0 ? parsed : NaN
}

export async function GET() {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  const admin = createAdminClient()
  const cutoff = new Date(Date.now() - 370 * 86_400_000).toISOString().slice(0, 10)
  const [campaigns, spend, dailyClicks] = await Promise.all([
    admin.from('ad_campaigns').select('id, platform, name, utm_campaign, status, budget, starts_on, ends_on, notes').order('created_at', { ascending: false }),
    admin.from('ad_spend').select('id, campaign_id, spent_on, amount, impressions, clicks, platform_conversions').order('spent_on', { ascending: false }).limit(300),
    admin.from('ad_campaign_daily_clicks').select('campaign_id, clicked_on, clicks').gte('clicked_on', cutoff).order('clicked_on', { ascending: false }),
  ])
  if (campaigns.error || spend.error || dailyClicks.error) return NextResponse.json({ error: 'Nie udało się wczytać kampanii.' }, { status: 500 })
  return NextResponse.json({
    campaigns: (campaigns.data ?? []).map((row) => ({ ...row, budget: row.budget === null ? null : Number(row.budget) })),
    spend: (spend.data ?? []).map((row) => ({ ...row, amount: Number(row.amount) })),
    dailyClicks: (dailyClicks.data ?? []).map((row) => ({ ...row, clicks: Number(row.clicks) })),
  })
}

export async function POST(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  const body = await request.json().catch(() => null) as Record<string, unknown> | null
  if (!body) return bad('Nieprawidłowe dane.')
  const admin = createAdminClient()

  if (body.action === 'spend') {
    const amount = num(body.amount)
    const impressions = int(body.impressions)
    const clicks = int(body.clicks)
    const conversions = int(body.conversions)
    if (typeof body.campaignId !== 'string') return bad('Wybierz kampanię.')
    if (typeof body.spentOn !== 'string' || !DATE.test(body.spentOn)) return bad('Podaj datę wydatku.')
    if (amount === null || !(amount >= 0) || amount > 1_000_000) return bad('Podaj kwotę wydatku.')
    if ([impressions, clicks, conversions].some((value) => Number.isNaN(value))) return bad('Wyświetlenia, kliknięcia i konwersje muszą być liczbami całkowitymi.')
    const { error } = await admin.from('ad_spend').upsert(
      { campaign_id: body.campaignId, spent_on: body.spentOn, amount, impressions, clicks, platform_conversions: conversions },
      { onConflict: 'campaign_id,spent_on' },
    )
    if (error) return NextResponse.json({ error: 'Nie udało się zapisać wydatku.' }, { status: 500 })
    invalidateAnalytics()
    return NextResponse.json({ ok: true })
  }

  const platform = PLATFORMS.find((value) => value === body.platform)
  const status = STATUSES.find((value) => value === body.status) ?? 'active'
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : ''
  const utm = slugifyUtm(typeof body.utm_campaign === 'string' && body.utm_campaign.trim() ? body.utm_campaign : name)
  const budget = num(body.budget)
  const startsOn = typeof body.starts_on === 'string' && DATE.test(body.starts_on) ? body.starts_on : null
  const endsOn = typeof body.ends_on === 'string' && DATE.test(body.ends_on) ? body.ends_on : null
  if (!platform) return bad('Wybierz platformę.')
  if (!name || !utm) return bad('Podaj nazwę kampanii.')
  if (budget !== null && !(budget >= 0)) return bad('Budżet musi być liczbą dodatnią.')
  if (startsOn && endsOn && endsOn < startsOn) return bad('Data końca musi być po dacie startu.')

  const row = {
    platform, name, utm_campaign: utm, status, budget, starts_on: startsOn, ends_on: endsOn,
    notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 500) || null : null,
    updated_at: new Date().toISOString(),
  }
  const id = typeof body.id === 'string' ? body.id : null
  const { error } = id ? await admin.from('ad_campaigns').update(row).eq('id', id) : await admin.from('ad_campaigns').insert(row)
  if (error?.code === '23505') return bad('Kampania z takim utm_campaign już istnieje.')
  if (error) return NextResponse.json({ error: 'Nie udało się zapisać kampanii.' }, { status: 500 })
  invalidateAnalytics()
  return NextResponse.json({ ok: true })
}

export async function DELETE(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  const { searchParams } = new URL(request.url)
  const campaignId = searchParams.get('campaign')
  const spendId = searchParams.get('spend')

  if (campaignId) {
    const { error } = await createAdminClient().from('ad_campaigns').delete().eq('id', campaignId)
    if (error) return NextResponse.json({ error: 'Nie udało się usunąć kampanii.' }, { status: 500 })
    invalidateAnalytics()
    return NextResponse.json({ ok: true })
  }

  if (!spendId) return bad('Brak wpisu.')
  const { error } = await createAdminClient().from('ad_spend').delete().eq('id', spendId)
  if (error) return NextResponse.json({ error: 'Nie udało się usunąć wpisu.' }, { status: 500 })
  invalidateAnalytics()
  return NextResponse.json({ ok: true })
}
