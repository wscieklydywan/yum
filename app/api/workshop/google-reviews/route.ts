import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(request: NextRequest) {
  const admin = createAdminClient()
  if (request.nextUrl.searchParams.get('summary') === 'count') {
    const auth = await authorizeRoles(MANAGER_ROLES)
    if ('response' in auth) return auth.response
    const { count, error } = await admin
      .from('christmas_google_reviews')
      .select('user_id', { count: 'exact', head: true })
      .eq('status', 'pending')
    if (error) {
      console.error('Google review count failed', error)
      return NextResponse.json({ error: 'Nie udało się policzyć opinii.' }, { status: 503 })
    }
    return NextResponse.json({ pending: count ?? 0 })
  }

  const [auth, { data, error }] = await Promise.all([authorizeRoles(MANAGER_ROLES), admin.rpc('christmas_google_review_list')])
  if ('response' in auth) return auth.response
  if (error) {
    console.error('Google review list failed', error)
    return NextResponse.json({ error: 'Nie udało się wczytać opinii.' }, { status: 503 })
  }
  return NextResponse.json(data ?? [])
}

export async function POST(request: NextRequest) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response

  const body = (await request.json().catch(() => null)) as { userId?: unknown; approve?: unknown } | null
  if (!body || typeof body.userId !== 'string' || !UUID.test(body.userId) || typeof body.approve !== 'boolean') {
    return NextResponse.json({ error: 'Nieprawidłowe dane.' }, { status: 400 })
  }

  const { data, error } = await createAdminClient().rpc('christmas_google_review_decide', {
    p_user: body.userId,
    p_approve: body.approve,
    p_reviewer: auth.user.id,
  })
  if (error) {
    console.error('Google review decision failed', error)
    return NextResponse.json({ error: 'Nie udało się zapisać decyzji.' }, { status: 500 })
  }
  return NextResponse.json({ status: data })
}
