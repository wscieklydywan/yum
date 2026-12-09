import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'
import { EMPLOYEE_DISCOUNT_FIELDS, type EmployeeDiscountRow } from '@/lib/employee-discounts-server'
import { normalizeWorkshopCode } from '@/lib/workshop-codes'
import { GUEST_PROMO_CODE } from '@/lib/checkout-codes'

const STAFF_ROLES = '(admin,szef,kuchnia,kelner,kierowca)'

type Body = { id?: unknown; code?: unknown; userId?: unknown; percent?: unknown; online?: unknown; active?: unknown; note?: unknown }

async function listAll(hideAdmins: boolean) {
  const admin = createAdminClient()
  let staffQuery = admin.from('profiles').select('id, email, full_name, role').filter('role', 'in', STAFF_ROLES).order('full_name')
  if (hideAdmins) staffQuery = staffQuery.neq('role', 'admin')
  const [discounts, staff] = await Promise.all([
    admin.from('employee_discounts').select(EMPLOYEE_DISCOUNT_FIELDS).order('created_at', { ascending: false }),
    staffQuery,
  ])
  if (discounts.error || staff.error) return null
  return {
    discounts: (discounts.data as EmployeeDiscountRow[]).map((row) => ({ ...row, percent: Number(row.percent) })),
    staff: staff.data ?? [],
  }
}

async function respond(hideAdmins: boolean, status = 200) {
  const data = await listAll(hideAdmins)
  if (!data) return NextResponse.json({ error: 'Nie udało się pobrać zniżek pracowniczych.' }, { status: 503 })
  return NextResponse.json(data, { status })
}

/** Codes share one namespace with promo codes and Yummy Club coupons, so the bar always knows which one was meant. */
async function codeTaken(code: string, exceptId?: string) {
  if (code === GUEST_PROMO_CODE) return true
  const admin = createAdminClient()
  const [promo, coupon, employee] = await Promise.all([
    admin.from('promo_codes').select('id', { count: 'exact', head: true }).eq('code', code),
    admin.from('reward_redemptions').select('id', { count: 'exact', head: true }).eq('code', code),
    admin.from('employee_discounts').select('id').eq('code', code).maybeSingle(),
  ])
  return Boolean(promo.count) || Boolean(coupon.count) || Boolean(employee.data && employee.data.id !== exceptId)
}

async function validate(body: Body, hideAdmins: boolean) {
  const code = normalizeWorkshopCode(body.code)
  if (!/^[A-Z0-9-]{3,24}$/.test(code)) return { error: 'Kod: 3–24 znaki (litery, cyfry, myślnik).' }
  const percent = Math.round(Number(String(body.percent ?? '').replace(',', '.')) * 100) / 100
  if (!(percent > 0 && percent <= 100)) return { error: 'Zniżka: od 0,01 do 100%.' }
  const online = body.online === true
  const userId = typeof body.userId === 'string' && body.userId ? body.userId : null
  if (online && !userId) return { error: 'Zniżka online wymaga przypisania konta pracownika.' }
  if (userId) {
    const { data: profile } = await createAdminClient().from('profiles').select('role').eq('id', userId).maybeSingle()
    const allowed = ['szef', 'kuchnia', 'kelner', 'kierowca', ...(hideAdmins ? [] : ['admin'])]
    if (!profile || !allowed.includes(profile.role)) return { error: 'Wybierz konto pracownika z listy.' }
  }
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 120) : ''
  return { row: { code, percent, online, user_id: userId, note, active: body.active !== false } }
}

export async function GET() {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  return respond(auth.role === 'szef')
}

export async function POST(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  const body = (await request.json().catch(() => null)) as Body | null
  if (!body) return NextResponse.json({ error: 'Nieprawidłowe dane.' }, { status: 400 })
  const result = await validate(body, auth.role === 'szef')
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 })
  if (await codeTaken(result.row.code)) return NextResponse.json({ error: 'Taki kod już istnieje (kod promocyjny, kupon albo inna zniżka).' }, { status: 409 })
  const { error } = await createAdminClient().from('employee_discounts').insert({ ...result.row, created_by: auth.user.id })
  if (error) return NextResponse.json({ error: error.code === '23505' ? 'Taki kod już istnieje.' : 'Nie udało się dodać zniżki.' }, { status: error.code === '23505' ? 409 : 503 })
  return respond(auth.role === 'szef', 201)
}

export async function PATCH(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  const body = (await request.json().catch(() => null)) as Body | null
  const id = typeof body?.id === 'string' ? body.id : ''
  if (!body || !id) return NextResponse.json({ error: 'Nieprawidłowe dane.' }, { status: 400 })
  const result = await validate(body, auth.role === 'szef')
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 })
  if (await codeTaken(result.row.code, id)) return NextResponse.json({ error: 'Taki kod już istnieje (kod promocyjny, kupon albo inna zniżka).' }, { status: 409 })
  const { error } = await createAdminClient().from('employee_discounts').update({ ...result.row, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) return NextResponse.json({ error: error.code === '23505' ? 'Taki kod już istnieje.' : 'Nie udało się zapisać zniżki.' }, { status: error.code === '23505' ? 409 : 503 })
  return respond(auth.role === 'szef')
}

export async function DELETE(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  const id = new URL(request.url).searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'Brak zniżki.' }, { status: 400 })
  const { error } = await createAdminClient().from('employee_discounts').delete().eq('id', id)
  if (error) return NextResponse.json({ error: 'Nie udało się usunąć zniżki.' }, { status: 503 })
  return respond(auth.role === 'szef')
}
