import { NextResponse } from 'next/server'
import { createAdminClient, createClient } from '@/lib/supabase/server'
import { MAX_STAFF_POINTS } from '@/lib/loyalty'
import { loadTierSettings } from '@/lib/club-tiers-server'
import { isValidPhone, looksLikePhone, normalizePhone, phonePrefix } from '@/lib/phone'

const PAGE_SIZE = 20
const SUGGEST_LIMIT = 5
const SUGGEST_MIN_DIGITS = 3
const customerColumns = 'id, email, full_name, phone, points, status_points, created_at, address'
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type StaffRole = 'admin' | 'szef' | 'kelner'

async function authorizeStaff(allowed: StaffRole[]) {
  const supabase = await createClient()
  const { data: claimsData } = await supabase.auth.getClaims()
  const user = claimsData?.claims?.sub ? { id: claimsData.claims.sub } : null
  if (!user) return { response: NextResponse.json({ error: 'Zaloguj się ponownie.' }, { status: 401 }) }
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
  if (!allowed.includes(profile?.role as StaffRole)) {
    return { response: NextResponse.json({ error: 'Brak uprawnień.' }, { status: 403 }) }
  }
  return { user, role: profile!.role as StaffRole }
}

function encodeCursor(row: { created_at: string; id: string }) {
  return Buffer.from(`${row.created_at}|${row.id}`).toString('base64url')
}

function decodeCursor(value: string | null) {
  if (!value) return null
  const [createdAt, id] = Buffer.from(value, 'base64url').toString().split('|')
  if (!createdAt || Number.isNaN(Date.parse(createdAt)) || !uuidPattern.test(id ?? '')) return null
  return { createdAt, id }
}

// GET ?email=  -> dokładne wyszukanie klienta (admin, kelner)
// GET ?list=1&q=&cursor= -> paginowana lista klientów (tylko admin), q = początek e-maila lub numeru
// GET ?suggest=600 -> max 5 podpowiedzi po początku numeru (od 3 cyfr)
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams

  if (params.get('list') === '1') {
    const auth = await authorizeStaff(['admin', 'szef'])
    if ('response' in auth) return auth.response

    const rawQuery = params.get('q') ?? ''
    const byPhone = looksLikePhone(rawQuery)
    const prefix = byPhone ? phonePrefix(rawQuery) : rawQuery.trim().toLowerCase().replace(/[^a-z0-9@._+-]/g, '').slice(0, 80)
    const cursor = decodeCursor(params.get('cursor'))

    let query = createAdminClient()
      .from('profiles')
      .select(customerColumns)
      .eq('role', 'klient')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(PAGE_SIZE + 1)

    if (byPhone && prefix.length >= 3) query = query.not('phone', 'is', null).like('phone', `${prefix}%`)
    else if (!byPhone && prefix.length >= 2) query = query.like('email_lower', `${prefix.replace(/[_%\\]/g, '\\$&')}%`)
    const tier = params.get('tier')
    if (tier === 'fan' || tier === 'silver' || tier === 'gold') {
      const thresholds = await loadTierSettings(createAdminClient()).catch(() => null)
      if (!thresholds) return NextResponse.json({ error: 'Nie udało się pobrać progów poziomów.' }, { status: 503 })
      if (tier === 'fan') query = query.lt('status_points', thresholds.silverMin)
      if (tier === 'silver') query = query.gte('status_points', thresholds.silverMin).lt('status_points', thresholds.goldMin)
      if (tier === 'gold') query = query.gte('status_points', thresholds.goldMin)
    }
    if (cursor) query = query.or(`created_at.lt."${cursor.createdAt}",and(created_at.eq."${cursor.createdAt}",id.lt.${cursor.id})`)

    const { data, error } = await query
    if (error) return NextResponse.json({ error: 'Nie udało się pobrać listy klientów.' }, { status: 503 })

    const items = data.slice(0, PAGE_SIZE)
    const nextCursor = data.length > PAGE_SIZE ? encodeCursor(items[items.length - 1]) : null
    return NextResponse.json({ items, nextCursor }, { headers: { 'Cache-Control': 'private, max-age=15' } })
  }

  const auth = await authorizeStaff(['admin', 'szef', 'kelner'])
  if ('response' in auth) return auth.response

  if (params.has('activity')) {
    const userId = params.get('activity') ?? ''
    if (!uuidPattern.test(userId)) return NextResponse.json({ error: 'Niepoprawny klient.' }, { status: 400 })
    const admin = createAdminClient()
    const [transactions, orders, rewards] = await Promise.all([
      admin.from('point_transactions').select('id, amount, kind, note, created_at, created_by').eq('user_id', userId).order('created_at', { ascending: false }).limit(30),
      admin.from('orders').select('id, number, status, type, source, total, items, created_at').eq('customer_id', userId).order('created_at', { ascending: false }).limit(10),
      admin.from('reward_redemptions').select('id, reward, cost, status, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(10),
    ])
    if (transactions.error || orders.error || rewards.error) return NextResponse.json({ error: 'Nie udało się pobrać historii konta.' }, { status: 503 })

    const staffIds = [...new Set((transactions.data ?? []).map((row) => row.created_by).filter((id): id is string => Boolean(id)))]
    const { data: staff } = staffIds.length
      ? await admin.from('profiles').select('id, full_name, email').in('id', staffIds)
      : { data: [] as { id: string; full_name: string | null; email: string }[] }
    const staffNames = new Map((staff ?? []).map((person) => [person.id, person.full_name || person.email.split('@')[0]]))

    type ActivityItem = { name?: string; quantity?: number; cancelled?: boolean }
    return NextResponse.json({
      transactions: (transactions.data ?? []).map(({ created_by, ...row }) => ({ ...row, staff: created_by ? staffNames.get(created_by) ?? null : null })),
      orders: (orders.data ?? []).map(({ items, ...order }) => ({
        ...order,
        total: Number(order.total ?? 0),
        summary: ((items ?? []) as ActivityItem[]).filter((item) => !item.cancelled && item.name).map((item) => `${Number(item.quantity ?? 1)}× ${item.name}`).join(', '),
      })),
      rewards: rewards.data ?? [],
    }, { headers: { 'Cache-Control': 'private, no-store' } })
  }

  if (params.has('suggest')) {
    const prefix = phonePrefix(params.get('suggest'))
    if (prefix.length < SUGGEST_MIN_DIGITS) return NextResponse.json({ items: [], complete: true })
    const { data, error } = await createAdminClient()
      .from('profiles')
      .select('id, email, full_name, phone, points, status_points')
      .eq('role', 'klient')
      .not('phone', 'is', null)
      .like('phone', `${prefix}%`)
      .order('phone')
      .limit(SUGGEST_LIMIT + 1)
    if (error) return NextResponse.json({ error: 'Nie udało się wyszukać klienta.' }, { status: 503 })
    return NextResponse.json(
      { items: data.slice(0, SUGGEST_LIMIT), complete: data.length <= SUGGEST_LIMIT },
      { headers: { 'Cache-Control': 'private, max-age=30' } },
    )
  }

  if (params.has('phone')) {
    const phone = normalizePhone(params.get('phone'))
    if (!isValidPhone(phone)) return NextResponse.json({ error: 'Numer telefonu musi mieć 9 cyfr.' }, { status: 400 })
    const { data, error } = await createAdminClient()
      .from('profiles')
      .select(customerColumns)
      .eq('phone', phone)
      .eq('role', 'klient')
      .maybeSingle()
    if (error) return NextResponse.json({ error: 'Nie udało się wyszukać klienta.' }, { status: 503 })
    return NextResponse.json({ customer: data })
  }

  if (params.has('id')) {
    const id = params.get('id') ?? ''
    if (!uuidPattern.test(id)) return NextResponse.json({ error: 'Niepoprawny klient.' }, { status: 400 })
    const { data, error } = await createAdminClient()
      .from('profiles')
      .select(customerColumns)
      .eq('id', id)
      .eq('role', 'klient')
      .maybeSingle()
    if (error) return NextResponse.json({ error: 'Nie udało się pobrać klienta.' }, { status: 503 })
    return NextResponse.json({ customer: data }, { headers: { 'Cache-Control': 'private, no-store' } })
  }

  const email = (params.get('email') ?? '').trim().toLowerCase()
  if (!emailPattern.test(email) || email.length > 254) {
    return NextResponse.json({ error: 'Podaj pełny, poprawny adres e-mail.' }, { status: 400 })
  }

  const { data, error } = await createAdminClient()
    .from('profiles')
    .select(customerColumns)
    .eq('email_lower', email)
    .eq('role', 'klient')
    .maybeSingle()
  if (error) return NextResponse.json({ error: 'Nie udało się wyszukać klienta.' }, { status: 503 })
  return NextResponse.json({ customer: data })
}

export async function POST(request: Request) {
  const auth = await authorizeStaff(['admin', 'szef', 'kelner'])
  if ('response' in auth) return auth.response

  const body = (await request.json().catch(() => null)) as { userId?: string; amount?: number; note?: string } | null
  const amount = Number(body?.amount)
  if (!uuidPattern.test(body?.userId ?? '') || !Number.isInteger(amount) || amount === 0 || Math.abs(amount) > MAX_STAFF_POINTS) {
    return NextResponse.json({ error: `Podaj liczbę punktów od 1 do ${MAX_STAFF_POINTS}.` }, { status: 400 })
  }

  const { data, error } = await createAdminClient().rpc('staff_adjust_points', {
    target: body!.userId,
    amount,
    actor: auth.user.id,
    note: typeof body?.note === 'string' ? body.note.slice(0, 120) : null,
  })
  if (error) {
    if (error.message.includes('customer_not_found')) {
      return NextResponse.json({ error: 'Nie znaleziono klienta.' }, { status: 404 })
    }
    if (error.message.includes('insufficient_points')) {
      return NextResponse.json({ error: 'Klient nie ma tylu punktów na koncie.' }, { status: 409 })
    }
    return NextResponse.json({ error: 'Nie udało się zmienić punktów.' }, { status: 503 })
  }
  return NextResponse.json({ points: data as number })
}
