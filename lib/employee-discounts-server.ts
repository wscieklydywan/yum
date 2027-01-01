import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { CheckoutCode } from './checkout-codes'

export const EMPLOYEE_DISCOUNT_FIELDS = 'id, code, user_id, percent, online, active, note, uses_count, last_used_at, created_at'

/** Roles that count as staff; a code assigned to someone who lost this role stops working. */
const STAFF_ROLES = ['admin', 'szef', 'kuchnia', 'kelner', 'kierowca']

export type EmployeeDiscountRow = {
  id: string
  code: string
  user_id: string | null
  percent: number | string
  online: boolean
  active: boolean
  note: string
  uses_count: number
  last_used_at: string | null
  created_at: string
}

export class EmployeeDiscountError extends Error {}

export type EmployeeDiscountMatch = { id: string; code: CheckoutCode; userId: string | null; employeeName: string | null; online: boolean }

/**
 * Looks up an employee discount by code. Returns null when the code is not an employee code,
 * so callers fall through to coupons and promo codes. Throws when the code exists but cannot be used.
 */
export async function findEmployeeDiscount(admin: SupabaseClient, code: string): Promise<EmployeeDiscountMatch | null> {
  const { data: row, error } = await admin.from('employee_discounts').select(EMPLOYEE_DISCOUNT_FIELDS).eq('code', code).maybeSingle<EmployeeDiscountRow>()
  if (error) throw error
  if (!row) return null
  if (!row.active) throw new EmployeeDiscountError('Ta zniżka pracownicza jest wyłączona.')

  let employeeName: string | null = null
  if (row.user_id) {
    const { data: profile } = await admin.from('profiles').select('full_name, email, role').eq('id', row.user_id).maybeSingle()
    if (!profile || !STAFF_ROLES.includes(profile.role)) throw new EmployeeDiscountError('Ta zniżka pracownicza należy do konta, które nie ma już dostępu pracownika.')
    employeeName = profile.full_name || profile.email?.split('@')[0] || null
  }

  const percent = Number(row.percent)
  return {
    id: row.id,
    userId: row.user_id,
    employeeName,
    online: row.online,
    code: {
      kind: 'employee',
      code: row.code,
      reward: `Zniżka pracownicza${employeeName ? ` · ${employeeName}` : ''}`,
      items: [],
      discountType: 'percent',
      discountValue: percent,
    },
  }
}

/** Online use: only for codes allowed online and only on the account of the assigned employee. */
export function assertOnlineUse(match: EmployeeDiscountMatch, userId: string | null) {
  if (!match.online) throw new EmployeeDiscountError('Ta zniżka pracownicza działa tylko przy barze w lokalu.')
  if (!userId) throw new EmployeeDiscountError('Zaloguj się na swoje konto pracownika, aby użyć zniżki.')
  if (match.userId !== userId) throw new EmployeeDiscountError('Ta zniżka pracownicza należy do innego konta.')
}

export async function markEmployeeDiscountUsed(admin: SupabaseClient, id: string) {
  const { error } = await admin.rpc('employee_discount_used', { p_id: id })
  if (error) console.error('[employee-discount] usage counter failed', id, error)
}
