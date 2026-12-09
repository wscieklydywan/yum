import { NextResponse } from 'next/server'
import { createAdminClient, createClient } from '@/lib/supabase/server'
import { EmployeeDiscountError, assertOnlineUse, findEmployeeDiscount } from '@/lib/employee-discounts-server'
import { GUEST_CHECKOUT_CODE, GUEST_PROMO_CODE, checkoutCodeError, type CheckoutCode } from '@/lib/checkout-codes'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { code?: unknown } | null
  const code = typeof body?.code === 'string' ? body.code.trim().toUpperCase().replace(/\s+/g, '').slice(0, 24) : ''
  if (!code) return NextResponse.json({ error: 'Wpisz kod rabatowy.' }, { status: 400, headers: NO_STORE })
  if (code === GUEST_PROMO_CODE) return NextResponse.json(GUEST_CHECKOUT_CODE, { headers: NO_STORE })

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    const { data, error } = await createAdminClient().rpc('checkout_code_preview_guest', { p_code: code })
    if (error || !data) return NextResponse.json({ error: checkoutCodeError(error?.message ?? error?.code) }, { status: error?.message === 'not_authenticated' ? 401 : 409, headers: NO_STORE })
    return NextResponse.json(data as CheckoutCode, { headers: NO_STORE })
  }

  try {
    const employee = await findEmployeeDiscount(createAdminClient(), code)
    if (employee) {
      assertOnlineUse(employee, user.id)
      return NextResponse.json(employee.code, { headers: NO_STORE })
    }
  } catch (cause) {
    if (cause instanceof EmployeeDiscountError) return NextResponse.json({ error: cause.message }, { status: 409, headers: NO_STORE })
    console.error('[checkout-code] employee lookup failed', cause)
    return NextResponse.json({ error: checkoutCodeError(undefined) }, { status: 503, headers: NO_STORE })
  }

  const { data, error } = await supabase.rpc('checkout_code_preview', { p_code: code })
  if (error || !data) {
    if (!error || !(error.message in { promo_invalid: 1, promo_expired: 1, promo_exhausted: 1, promo_already_used: 1, promo_points_only: 1, not_authenticated: 1 })) {
      console.error('[checkout-code] preview failed', error)
    }
    return NextResponse.json({ error: checkoutCodeError(error?.message ?? error?.code) }, { status: 409, headers: NO_STORE })
  }
  return NextResponse.json(data as CheckoutCode, { headers: NO_STORE })
}
