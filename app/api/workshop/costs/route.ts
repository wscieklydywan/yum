import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'
import { invalidateAnalytics } from '@/lib/analytics-server'

const UNITS = ['g', 'ml', 'szt'] as const
const KINDS = ['ingredient', 'packaging'] as const
const BILL_PACKAGING = ['burger', 'box', 'wrap', 'foil', 'bag'] as const
const num = (value: unknown) => (typeof value === 'number' ? value : typeof value === 'string' ? Number(value.replace(',', '.')) : NaN)
const bad = (error: string) => NextResponse.json({ error }, { status: 400 })

export async function GET() {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  const admin = createAdminClient()
  const [ingredients, recipes, products, variants, categories, costs, promotions, settings] = await Promise.all([
    admin.from('cost_ingredients').select('id, name, kind, unit, purchase_price, purchase_quantity, waste_percent, bill_packaging, active').order('kind').order('name'),
    admin.from('product_recipes').select('id, product_id, variant_id, ingredient_id, quantity'),
    admin.from('menu_products').select('id, name, price, category_id, available').order('sort'),
    admin.from('menu_product_variants').select('id, product_id, name, price').eq('active', true).order('sort'),
    admin.from('menu_categories').select('id, label'),
    admin.rpc('product_cost_table'),
    admin.from('promotions').select('id, title, kind, discount_percent, reward_price, buy_quantity, product_ids, category_ids, scope, active').eq('active', true),
    admin.from('restaurant_settings').select('food_cost_percent, target_margin_percent, ranking_hidden_products').eq('id', 1).maybeSingle(),
  ])
  const failed = [ingredients, recipes, products, variants, categories, costs, promotions].find((result) => result.error)
  if (failed) return NextResponse.json({ error: 'Nie udało się wczytać kosztów.' }, { status: 500 })

  const categoryLabel = new Map((categories.data ?? []).map((row) => [row.id, row.label]))
  const productCategory = new Map((products.data ?? []).map((row) => [row.id, row.category_id]))
  return NextResponse.json({
    ingredients: (ingredients.data ?? []).map((row) => ({ ...row, purchase_price: Number(row.purchase_price), purchase_quantity: Number(row.purchase_quantity), waste_percent: Number(row.waste_percent) })),
    recipes: (recipes.data ?? []).map((row) => ({ ...row, quantity: Number(row.quantity) })),
    products: (products.data ?? []).map((row) => ({ id: row.id, name: row.name, price: Number(row.price), category_id: row.category_id, category: categoryLabel.get(row.category_id) ?? null, active: row.available !== false })),
    variants: (variants.data ?? []).map((row) => ({ ...row, price: Number(row.price) })),
    costs: (costs.data ?? [])
      .filter((row: Record<string, unknown>) => !row.variant_id || row.active !== false)
      .map((row: Record<string, unknown>) => ({ product_id: row.product_id, variant_id: row.variant_id, variant_name: row.variant_name, cost: row.cost === null ? null : Number(row.cost), has_recipe: row.has_recipe })),
    promotions: (promotions.data ?? []).map((row) => ({
      id: row.id, title: row.title, kind: row.kind, active: row.active,
      discount_percent: row.discount_percent === null ? null : Number(row.discount_percent),
      reward_price: row.reward_price === null ? null : Number(row.reward_price),
      buy_quantity: Number(row.buy_quantity ?? 1),
      category_ids: row.scope === 'all' ? [...new Set([...productCategory.values()])] : row.category_ids ?? [],
      product_ids: row.product_ids ?? [],
    })),
    foodCostPercent: Number(settings.data?.food_cost_percent ?? 30),
    targetMarginPercent: Number(settings.data?.target_margin_percent ?? 65),
    hiddenProducts: (settings.data?.ranking_hidden_products as string[] | null) ?? [],
  })
}

export async function POST(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  const body = await request.json().catch(() => null) as Record<string, unknown> | null
  if (!body) return bad('Nieprawidłowe dane.')

  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : ''
  const kind = KINDS.find((value) => value === body.kind) ?? 'ingredient'
  const unit = UNITS.find((value) => value === body.unit)
  const price = num(body.purchase_price)
  const quantity = num(body.purchase_quantity)
  const waste = body.waste_percent === undefined || body.waste_percent === '' ? 0 : num(body.waste_percent)
  if (!name) return bad('Podaj nazwę składnika.')
  if (!unit) return bad('Wybierz jednostkę.')
  if (!(price >= 0) || !(quantity > 0)) return bad('Podaj cenę zakupu i ilość w opakowaniu.')
  if (!(waste >= 0 && waste < 100)) return bad('Odpad musi być w zakresie 0–99%.')

  const billPackaging = kind === 'packaging' ? BILL_PACKAGING.find((value) => value === body.bill_packaging) ?? null : null
  if (billPackaging && unit !== 'szt') return bad('Opakowanie z rachunku liczymy na sztuki – wybierz jednostkę „szt”.')

  const row = { name, kind, unit, purchase_price: price, purchase_quantity: quantity, waste_percent: waste, bill_packaging: billPackaging, active: body.active !== false, updated_at: new Date().toISOString() }
  const admin = createAdminClient()
  const id = typeof body.id === 'string' ? body.id : null
  const { data: saved, error } = id
    ? await admin.from('cost_ingredients').update(row).eq('id', id).select('id').single()
    : await admin.from('cost_ingredients').insert(row).select('id').single()
  if (error?.code === '23505') return bad('To opakowanie z rachunku jest już przypisane do innej pozycji. Edytuj tamtą zamiast dodawać drugą.')
  if (error) return NextResponse.json({ error: 'Nie udało się zapisać składnika.' }, { status: 500 })
  invalidateAnalytics()
  return NextResponse.json({ ok: true, id: saved.id })
}

export async function PUT(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  const body = await request.json().catch(() => null) as { productId?: unknown; variantId?: unknown; lines?: unknown } | null
  if (!body || typeof body.productId !== 'string') return bad('Wybierz produkt.')
  const variantId = typeof body.variantId === 'string' && body.variantId ? body.variantId : null
  const lines = Array.isArray(body.lines) ? body.lines : []
  const clean = new Map<string, number>()
  for (const line of lines as Array<Record<string, unknown>>) {
    const quantity = num(line?.quantity)
    if (typeof line?.ingredientId !== 'string' || !(quantity > 0) || quantity > 100000) return bad('Każdy składnik musi mieć dodatnią ilość.')
    clean.set(line.ingredientId, quantity)
  }
  if (clean.size > 60) return bad('Za dużo składników w recepturze.')

  const admin = createAdminClient()
  const remove = admin.from('product_recipes').delete().eq('product_id', body.productId)
  const { error: deleteError } = variantId ? await remove.eq('variant_id', variantId) : await remove.is('variant_id', null)
  if (deleteError) return NextResponse.json({ error: 'Nie udało się zapisać receptury.' }, { status: 500 })
  if (clean.size) {
    const { error } = await admin.from('product_recipes').insert(
      [...clean].map(([ingredientId, quantity]) => ({ product_id: body.productId, variant_id: variantId, ingredient_id: ingredientId, quantity })),
    )
    if (error) return NextResponse.json({ error: 'Nie udało się zapisać receptury.' }, { status: 500 })
  }
  invalidateAnalytics()
  return NextResponse.json({ ok: true })
}

export async function PATCH(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  const body = await request.json().catch(() => null) as { ingredientId?: unknown; targets?: unknown } | null
  if (!body || typeof body.ingredientId !== 'string') return bad('Wybierz składnik.')
  const targets = Array.isArray(body.targets) ? body.targets as Array<Record<string, unknown>> : []
  if (!targets.length || targets.length > 500) return bad('Wybierz produkty.')

  const key = (productId: string, variantId: string | null) => `${productId}|${variantId ?? ''}`
  const wanted = new Map<string, { product_id: string; variant_id: string | null; quantity: number }>()
  for (const target of targets) {
    if (typeof target?.productId !== 'string') return bad('Nieprawidłowy produkt.')
    const variantId = typeof target.variantId === 'string' && target.variantId ? target.variantId : null
    const quantity = target.quantity === '' || target.quantity === null || target.quantity === undefined ? 0 : num(target.quantity)
    if (!(quantity >= 0) || quantity > 100000) return bad('Ilość musi być liczbą dodatnią.')
    wanted.set(key(target.productId, variantId), { product_id: target.productId, variant_id: variantId, quantity })
  }

  const admin = createAdminClient()
  const productIds = [...new Set([...wanted.values()].map((t) => t.product_id))]
  const existing = await admin.from('product_recipes').select('product_id, variant_id, quantity').eq('ingredient_id', body.ingredientId).in('product_id', productIds)
  if (existing.error) return NextResponse.json({ error: 'Nie udało się zapisać przypisań.' }, { status: 500 })

  const kept = (existing.data ?? []).filter((row) => !wanted.has(key(row.product_id, row.variant_id)))
  const rows = [
    ...kept.map((row) => ({ product_id: row.product_id, variant_id: row.variant_id, quantity: Number(row.quantity) })),
    ...[...wanted.values()].filter((t) => t.quantity > 0),
  ].map((row) => ({ ...row, ingredient_id: body.ingredientId as string }))

  const { error: deleteError } = await admin.from('product_recipes').delete().eq('ingredient_id', body.ingredientId).in('product_id', productIds)
  if (deleteError) return NextResponse.json({ error: 'Nie udało się zapisać przypisań.' }, { status: 500 })
  if (rows.length) {
    const { error } = await admin.from('product_recipes').insert(rows)
    if (error) return NextResponse.json({ error: 'Nie udało się zapisać przypisań.' }, { status: 500 })
  }
  invalidateAnalytics()
  return NextResponse.json({ ok: true })
}

export async function DELETE(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  const id = new URL(request.url).searchParams.get('ingredient')
  if (!id) return bad('Brak składnika.')
  const { error } = await createAdminClient().from('cost_ingredients').delete().eq('id', id)
  if (error?.code === '23503') return bad('Składnik jest używany w recepturach – usuń go najpierw z receptur lub oznacz jako nieaktywny.')
  if (error) return NextResponse.json({ error: 'Nie udało się usunąć składnika.' }, { status: 500 })
  invalidateAnalytics()
  return NextResponse.json({ ok: true })
}
