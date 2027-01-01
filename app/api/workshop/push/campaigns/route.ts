import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'
import { sendCustomerCampaignPush, type CustomerPushAudience } from '@/lib/push'

const CATEGORIES = ['promo', 'news', 'wheel', 'club', 'custom'] as const
const AUDIENCES: CustomerPushAudience[] = ['all', 'club', 'test']

type Category = (typeof CATEGORIES)[number]

type PushStats = {
  totalDevices: number
  clubMemberDevices: number
  guestDevices: number
  androidDevices: number
  appleDevices: number
}

type CampaignRow = {
  id: string
  category: Category
  title: string
  body: string
  url: string
  audience: CustomerPushAudience
  test_email: string | null
  targeted_count: number
  delivered_count: number
  expired_count: number
  failed_count: number
  clicked_count: number
  sent_by_name: string | null
  created_at: string
}

async function loadSubscriptionStats(): Promise<PushStats> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('public_push_subscriptions')
    .select('endpoint, user_id')
  if (error) throw new Error(error.message)

  let clubMemberDevices = 0
  let guestDevices = 0
  let androidDevices = 0
  let appleDevices = 0

  for (const row of data ?? []) {
    if (row.user_id) clubMemberDevices += 1
    else guestDevices += 1

    const endpoint = String(row.endpoint ?? '')
    if (endpoint.includes('web.push.apple.com')) appleDevices += 1
    else if (endpoint.includes('fcm.googleapis.com')) androidDevices += 1
  }

  return {
    totalDevices: (data ?? []).length,
    clubMemberDevices,
    guestDevices,
    androidDevices,
    appleDevices,
  }
}

async function loadHistory() {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('customer_push_campaigns')
    .select('id, category, title, body, url, audience, test_email, targeted_count, delivered_count, expired_count, failed_count, clicked_count, sent_by_name, created_at')
    .order('created_at', { ascending: false })
    .limit(5)

  if (error) {
    // Graceful fallback before the optional history table or click column migration is applied.
    const missingColumn = error.code === '42703' || error.message.includes('clicked_count')
    if (missingColumn) {
      const fallback = await admin
        .from('customer_push_campaigns')
        .select('id, category, title, body, url, audience, test_email, targeted_count, delivered_count, expired_count, failed_count, sent_by_name, created_at')
        .order('created_at', { ascending: false })
        .limit(5)
      if (!fallback.error) {
        return {
          campaigns: (fallback.data ?? []).map((row) => ({ ...row, clicked_count: 0 })) as CampaignRow[],
          historyTableReady: true,
        }
      }
    }
    const missingTable = error.code === '42P01' || error.code === 'PGRST205' || error.message.includes('customer_push_campaigns')
    if (missingTable) return { campaigns: [] as CampaignRow[], historyTableReady: false }
    throw new Error(error.message)
  }

  return { campaigns: (data ?? []) as CampaignRow[], historyTableReady: true }
}

async function pruneOldCampaigns(keep = 5) {
  const admin = createAdminClient()
  const { data: extra } = await admin
    .from('customer_push_campaigns')
    .select('id')
    .order('created_at', { ascending: false })
    .range(keep, keep + 100)
  const ids = (extra ?? []).map((row) => String(row.id))
  if (ids.length > 0) {
    await admin.from('customer_push_campaigns').delete().in('id', ids)
  }
}

async function loadActiveMarketingSuggestions() {
  const admin = createAdminClient()
  const today = new Date().toISOString().slice(0, 10)
  const [{ data: promos }, { data: codes }] = await Promise.all([
    admin.from('promotions').select('id, title, discount_percent, valid_from, valid_to').eq('active', true).limit(6),
    admin.from('promo_codes').select('id, code, reward_type, discount_percent, expires_at').eq('active', true).limit(6),
  ])

  const activePromos = (promos ?? [])
    .filter((p) => (!p.valid_from || p.valid_from <= today) && (!p.valid_to || p.valid_to >= today))
    .map((p) => ({
      id: String(p.id),
      title: String(p.title),
      discountPercent: p.discount_percent ? Number(p.discount_percent) : null,
    }))

  const activeCodes = (codes ?? [])
    .filter((c) => !c.expires_at || c.expires_at > new Date().toISOString())
    .map((c) => ({
      id: String(c.id),
      code: String(c.code),
      discountPercent: c.discount_percent ? Number(c.discount_percent) : null,
    }))

  return { activePromos, activeCodes }
}

export async function GET() {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response

  try {
    const [stats, history, suggestions] = await Promise.all([
      loadSubscriptionStats(),
      loadHistory(),
      loadActiveMarketingSuggestions(),
    ])
    return NextResponse.json({
      stats,
      campaigns: history.campaigns,
      historyTableReady: history.historyTableReady,
      defaultTestEmail: '',
      ...suggestions,
    })
  } catch (error) {
    console.error('Push campaigns GET failed', error)
    return NextResponse.json({ error: 'Nie udało się wczytać danych powiadomień push.' }, { status: 503 })
  }
}

type PostBody = {
  category?: unknown
  title?: unknown
  body?: unknown
  url?: unknown
  audience?: unknown
  testEmail?: unknown
}

export async function POST(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response

  const raw = (await request.json().catch(() => null)) as PostBody | null
  if (!raw) return NextResponse.json({ error: 'Nieprawidłowe dane.' }, { status: 400 })

  const category = CATEGORIES.includes(raw.category as Category) ? (raw.category as Category) : 'custom'
  const audience = AUDIENCES.includes(raw.audience as CustomerPushAudience) ? (raw.audience as CustomerPushAudience) : 'test'
  const title = typeof raw.title === 'string' ? raw.title.trim() : ''
  const body = typeof raw.body === 'string' ? raw.body.trim() : ''
  const url = typeof raw.url === 'string' && raw.url.trim().startsWith('/') ? raw.url.trim().slice(0, 200) : '/yummy-club'
  const testEmail = typeof raw.testEmail === 'string' ? raw.testEmail.trim().toLowerCase() : ''

  if (title.length < 2 || title.length > 80) {
    return NextResponse.json({ error: 'Tytuł musi mieć od 2 do 80 znaków.' }, { status: 400 })
  }
  if (body.length < 2 || body.length > 220) {
    return NextResponse.json({ error: 'Treść musi mieć od 2 do 220 znaków.' }, { status: 400 })
  }

  const admin = createAdminClient()
  let targetUserId: string | null = null

  if (audience === 'test') {
    if (!testEmail || !testEmail.includes('@')) {
      return NextResponse.json({ error: 'Podaj poprawny adres e-mail konta testowego.' }, { status: 400 })
    }
    const { data: profile } = await admin
      .from('profiles')
      .select('id, email')
      .ilike('email', testEmail)
      .maybeSingle()

    targetUserId = profile?.id ? String(profile.id) : null
    if (!targetUserId) {
      return NextResponse.json({ error: `Nie znaleziono konta dla adresu ${testEmail}.` }, { status: 404 })
    }

    const { count } = await admin
      .from('public_push_subscriptions')
      .select('endpoint', { count: 'exact', head: true })
      .eq('user_id', targetUserId)
    if (!count) {
      return NextResponse.json(
        { error: `Konto ${testEmail} nie ma jeszcze aktywnej subskrypcji w Yummy Club. Wejdź na yummyrybnik.pl/yummy-club na tym koncie i włącz powiadomienia.` },
        { status: 400 },
      )
    }
  }

  try {
    const campaignId = crypto.randomUUID()
    const tag = `club-${category}-${Date.now().toString(36)}`
    const report = await sendCustomerCampaignPush({
      title,
      body,
      url,
      tag,
      campaignId,
      target: audience === 'test' ? { audience: 'test', userId: targetUserId! } : { audience },
    })

    if (report.targeted === 0) {
      return NextResponse.json({ error: 'Brak zapisanych urządzeń dla wybranej grupy odbiorców.' }, { status: 400 })
    }

    const { data: sender } = await admin.from('profiles').select('full_name').eq('id', auth.user.id).maybeSingle()
    const sentByName = sender?.full_name ? String(sender.full_name) : (auth.user.email ?? null)

    const record = {
      id: campaignId,
      category,
      title,
      body,
      url,
      audience,
      test_email: audience === 'test' ? testEmail : null,
      targeted_count: report.targeted,
      delivered_count: report.delivered,
      expired_count: report.expired,
      failed_count: report.failed,
      sent_by: auth.user.id,
      sent_by_name: sentByName,
    }

    const { data: saved, error: insertError } = await admin
      .from('customer_push_campaigns')
      .insert(record)
      .select('id, category, title, body, url, audience, test_email, targeted_count, delivered_count, expired_count, failed_count, clicked_count, sent_by_name, created_at')
      .single()

    if (!insertError) {
      await pruneOldCampaigns(5)
    }

    const campaign: CampaignRow = saved && !insertError
      ? (saved as CampaignRow)
      : {
          id: campaignId,
          category,
          title,
          body,
          url,
          audience,
          test_email: audience === 'test' ? testEmail : null,
          targeted_count: report.targeted,
          delivered_count: report.delivered,
          expired_count: report.expired,
          failed_count: report.failed,
          clicked_count: 0,
          sent_by_name: sentByName,
          created_at: new Date().toISOString(),
        }

    const stats = await loadSubscriptionStats()

    return NextResponse.json({
      campaign,
      report,
      stats,
      historySaved: !insertError,
    })
  } catch (error) {
    console.error('Push campaign send failed', error)
    return NextResponse.json({ error: 'Nie udało się wysłać powiadomień.' }, { status: 503 })
  }
}

export async function DELETE(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id')?.trim()
  const clearAll = searchParams.get('all') === '1'

  if (!clearAll && !id) {
    return NextResponse.json({ error: 'Podaj identyfikator wpisu lub all=1.' }, { status: 400 })
  }

  const admin = createAdminClient()
  try {
    if (clearAll) {
      const { error } = await admin.from('customer_push_campaigns').delete().not('id', 'is', null)
      if (error) throw new Error(error.message)
      return NextResponse.json({ campaigns: [] as CampaignRow[] })
    }

    const { error } = await admin.from('customer_push_campaigns').delete().eq('id', id!)
    if (error) throw new Error(error.message)
    const { campaigns } = await loadHistory()
    return NextResponse.json({ campaigns })
  } catch (error) {
    console.error('Push campaigns DELETE failed', error)
    return NextResponse.json({ error: 'Nie udało się usunąć historii powiadomień.' }, { status: 503 })
  }
}
