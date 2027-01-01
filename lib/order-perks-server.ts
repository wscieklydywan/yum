import 'server-only'
import { formatOrderNumber } from './order-number'
import { randomInt } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { describeCompensation, type ComplaintDetail, type PerkKind } from '@/lib/order-complaints'

/** Compensation and gift promo codes stay valid for 30 days. */
export const PERK_CODE_VALID_DAYS = 30
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function generatePerkCode() {
  return `YUM-${Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')}`
}

export async function createOrderPerk({
  admin,
  order,
  actorId,
  resolution,
  productId,
  discountType,
  discountValue,
  points,
  reasonLabel,
}: {
  admin: SupabaseClient
  order: { id: string; number: number | string; customer_id: string | null }
  actorId: string
  resolution: PerkKind
  productId?: string
  discountType?: 'amount' | 'percent'
  discountValue?: number
  points?: number
  reasonLabel: string
}): Promise<{ detail: ComplaintDetail; summary: string | null; codeExpiresAt: string } | { error: string; status: number }> {
  const detail: ComplaintDetail = {}
  const expiresAt = new Date(Date.now() + PERK_CODE_VALID_DAYS * 24 * 60 * 60 * 1000).toISOString()
  const promoBase = { max_uses: 1, per_user_limit: 1, expires_at: expiresAt, active: true, coupon_hours: 48, members_only: false, points: 0, cost_value: 0 }

  if (resolution === 'free_item') {
    const { data: product } = await admin.from('menu_products').select('id, name').eq('id', productId ?? '').maybeSingle()
    if (!product) return { error: 'Wybierz produkt z menu.', status: 400 }
    detail.productName = product.name as string
  }

  if (resolution === 'discount') {
    const type = discountType === 'percent' ? 'percent' : 'amount'
    const value = Math.round(Number(discountValue) * 100) / 100
    const max = type === 'percent' ? 50 : 200
    if (!Number.isFinite(value) || value <= 0 || value > max) {
      return { error: type === 'percent' ? 'Rabat procentowy: od 1 do 50%.' : 'Rabat kwotowy: od 1 do 200 zł.', status: 400 }
    }
    detail.discountType = type
    detail.discountValue = value
  }

  if (resolution === 'points') {
    if (!order.customer_id) return { error: 'Stars można dodać tylko członkom Yummy Club.', status: 400 }
    const amount = Math.round(Number(points))
    if (!Number.isInteger(amount) || amount < 1 || amount > 1000) return { error: 'Liczba Stars: od 1 do 1000.', status: 400 }
    const { error } = await admin.rpc('staff_add_points', { target: order.customer_id, amount, actor: actorId, note: `${reasonLabel} · zamówienie ${formatOrderNumber(order.number)}` })
    if (error) return { error: 'Nie udało się dodać Stars.', status: 503 }
    detail.points = amount
  }

  if (resolution === 'free_item' || resolution === 'discount') {
    let created = false
    for (let attempt = 0; attempt < 4 && !created; attempt += 1) {
      const code = generatePerkCode()
      const { error } = await admin.from('promo_codes').insert({
        ...promoBase,
        code,
        description: `${reasonLabel} · zamówienie ${formatOrderNumber(order.number)}`,
        reward_type: resolution === 'free_item' ? 'free_item' : detail.discountType === 'percent' ? 'discount_percent' : 'discount_amount',
        product_id: resolution === 'free_item' ? (productId ?? null) : null,
        product_name: detail.productName ?? '',
        discount_value: detail.discountValue ?? 0,
      })
      if (!error) {
        created = true
        detail.code = code
        detail.codeExpiresAt = expiresAt
      } else if (error.code !== '23505') {
        return { error: 'Nie udało się utworzyć kodu.', status: 503 }
      }
    }
    if (!created) return { error: 'Nie udało się utworzyć kodu. Spróbuj ponownie.', status: 503 }
  }

  return { detail, summary: describeCompensation(resolution, detail), codeExpiresAt: expiresAt }
}

export function formatPerkMessageBody(summary: string | null, message: string, code: string | undefined, codeExpiresAt: string) {
  const codeLine = code
    ? `\nKod: ${code} (ważny do ${new Date(codeExpiresAt).toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw' })}, wpisz go w koszyku)`
    : ''
  return ([summary, message].filter(Boolean).join('\n') + codeLine).slice(0, 1000)
}
