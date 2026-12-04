import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'
import { invalidateAnalytics } from '@/lib/analytics-server'
import { PUBLIC_MENU_TAG, invalidatesPublic } from '@/lib/public-cache'

const bad = (error: string) => NextResponse.json({ error }, { status: 400 })
const percent = (value: unknown) => {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.replace(',', '.')) : NaN
  return Math.round(n * 100) / 100
}

/** Saves the target margin and/or the food-cost estimate used for products without a recipe. */
export async function PUT(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  const body = await request.json().catch(() => null) as { targetMarginPercent?: unknown; foodCostPercent?: unknown; hiddenProducts?: unknown } | null
  if (!body) return bad('Nieprawidłowe dane.')

  const update: Record<string, number | string[]> = {}
  if (body.hiddenProducts !== undefined) {
    const list = body.hiddenProducts
    if (!Array.isArray(list) || list.length > 500 || !list.every((k) => typeof k === 'string' && k.length > 0 && k.length <= 200)) return bad('Nieprawidłowa lista ukrytych pozycji.')
    update.ranking_hidden_products = [...new Set(list as string[])]
  }
  if (body.targetMarginPercent !== undefined) {
    const target = percent(body.targetMarginPercent)
    if (!(target >= 0 && target <= 95)) return bad('Docelowa marża: 0–95%.')
    update.target_margin_percent = target
  }
  if (body.foodCostPercent !== undefined) {
    const food = percent(body.foodCostPercent)
    if (!(food >= 0 && food <= 100)) return bad('Szacowany koszt surowca: 0–100%.')
    update.food_cost_percent = food
  }
  if (!Object.keys(update).length) return bad('Brak zmian.')

  const { error } = await createAdminClient().from('restaurant_settings').update(update).eq('id', 1)
  if (error) return NextResponse.json({ error: 'Nie udało się zapisać ustawień marży.' }, { status: 500 })
  // Hiding products is applied in the browser; only margin/food-cost changes affect computed reports.
  if ('target_margin_percent' in update || 'food_cost_percent' in update) invalidateAnalytics()
  return NextResponse.json({ ok: true })
}

/** Applies new menu prices chosen in the margin view. */
async function handlePOST(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  const body = await request.json().catch(() => null) as { prices?: unknown } | null
  const prices = Array.isArray(body?.prices) ? body.prices as Array<Record<string, unknown>> : []
  if (!prices.length || prices.length > 500) return bad('Wybierz produkty do zmiany ceny.')

  const productPrices = new Map<string, number>()
  const variantPrices = new Map<string, number>()
  for (const row of prices) {
    const price = Math.round(Number(row?.price) * 100) / 100
    if (typeof row?.productId !== 'string' || !(price > 0 && price <= 10000)) return bad('Nieprawidłowa cena.')
    if (typeof row.variantId === 'string' && row.variantId) variantPrices.set(row.variantId, price)
    else productPrices.set(row.productId, price)
  }

  const admin = createAdminClient()
  for (const [id, price] of variantPrices) {
    const { error } = await admin.from('menu_product_variants').update({ price }).eq('id', id)
    if (error) return NextResponse.json({ error: 'Nie udało się zmienić ceny wariantu.' }, { status: 500 })
  }
  for (const [id, price] of productPrices) {
    const { error } = await admin.from('menu_products').update({ price }).eq('id', id)
    if (error) return NextResponse.json({ error: 'Nie udało się zmienić ceny produktu.' }, { status: 500 })
  }

  // Products with variants show the first active variant's price as their own (same rule as the menu editor).
  if (variantPrices.size) {
    const { data: changed } = await admin.from('menu_product_variants').select('product_id').in('id', [...variantPrices.keys()])
    const productIds = [...new Set((changed ?? []).map((row) => row.product_id as string))]
    if (productIds.length) {
      const { data: variants } = await admin.from('menu_product_variants').select('product_id, price, sort').in('product_id', productIds).eq('active', true).order('sort')
      const first = new Map<string, number>()
      for (const v of variants ?? []) if (!first.has(v.product_id)) first.set(v.product_id, Number(v.price))
      for (const [id, price] of first) await admin.from('menu_products').update({ price }).eq('id', id)
    }
  }

  invalidateAnalytics()
  return NextResponse.json({ ok: true, updated: productPrices.size + variantPrices.size })
}

export const POST = invalidatesPublic([PUBLIC_MENU_TAG], handlePOST)
