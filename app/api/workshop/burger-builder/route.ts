import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const bad = (error: string) => NextResponse.json({ error }, { status: 400 })
const num = (value: unknown) => (typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value.replace(',', '.')) : NaN)
const money = (value: unknown) => Math.round(num(value) * 100) / 100
const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '')

async function load() {
  const admin = createAdminClient()
  const [settings, groups, options] = await Promise.all([
    admin.from('burger_builder_settings').select('enabled, title, description, base_price, base_ingredient_cost').eq('id', 1).maybeSingle(),
    admin.from('burger_builder_groups').select('id, name, min_select, max_select, sort').order('sort'),
    admin.from('burger_builder_options').select('id, group_id, name, price, ingredient_id, quantity, custom_cost, active, sort').order('sort'),
  ])
  if (settings.error || groups.error || options.error) return null
  const s = settings.data
  return {
    settings: {
      enabled: s?.enabled ?? false, title: s?.title ?? 'Stwórz własnego burgera', description: s?.description ?? '',
      base_price: Number(s?.base_price ?? 0), base_ingredient_cost: Number(s?.base_ingredient_cost ?? 0),
    },
    groups: groups.data ?? [],
    options: (options.data ?? []).map((o) => ({
      ...o, price: Number(o.price), quantity: o.quantity === null ? null : Number(o.quantity), custom_cost: o.custom_cost === null ? null : Number(o.custom_cost),
    })),
  }
}

export async function GET() {
  const [auth, data] = await Promise.all([authorizeRoles(MANAGER_ROLES), load().catch(() => null)])
  if ('response' in auth) return auth.response
  if (!data) return NextResponse.json({ error: 'Nie udało się wczytać konfiguratora.' }, { status: 500 })
  return NextResponse.json(data)
}

type GroupIn = { id?: unknown; name?: unknown; min_select?: unknown; max_select?: unknown; options?: unknown }
type OptionIn = { id?: unknown; name?: unknown; price?: unknown; ingredient_id?: unknown; quantity?: unknown; custom_cost?: unknown; active?: unknown }

/** Replaces the whole configurator: settings, groups and their options, in the order given. */
export async function PUT(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  const body = await request.json().catch(() => null) as { settings?: Record<string, unknown>; groups?: unknown } | null
  if (!body?.settings || !Array.isArray(body.groups)) return bad('Nieprawidłowe dane.')
  if (body.groups.length > 20) return bad('Za dużo grup.')

  const s = body.settings
  const basePrice = money(s.base_price ?? 0)
  const baseCost = money(s.base_ingredient_cost ?? 0)
  if (!(basePrice >= 0 && basePrice <= 1000) || !(baseCost >= 0 && baseCost <= 1000)) return bad('Cena bazowa i koszt bazowy: 0–1000 zł.')
  const settings = {
    enabled: s.enabled === true,
    title: text(s.title, 80) || 'Stwórz własnego burgera',
    description: text(s.description, 300),
    base_price: basePrice, base_ingredient_cost: baseCost,
    updated_at: new Date().toISOString(),
  }

  const groups: Array<{ id: string; name: string; min_select: number; max_select: number | null; sort: number }> = []
  const options: Array<{ id: string; group_id: string; name: string; price: number; ingredient_id: string | null; quantity: number | null; custom_cost: number | null; active: boolean; sort: number }> = []
  for (const [gi, g] of (body.groups as GroupIn[]).entries()) {
    const name = text(g?.name, 60)
    const min = Math.trunc(num(g?.min_select ?? 0))
    const max = g?.max_select === null || g?.max_select === '' || g?.max_select === undefined ? null : Math.trunc(num(g.max_select))
    if (!name) return bad('Każda grupa musi mieć nazwę.')
    if (!(min >= 0 && min <= 20) || (max !== null && !(max >= 1 && max <= 20)) || (max !== null && max < min)) return bad(`Grupa „${name}”: sprawdź minimum i maksimum.`)
    const groupId = typeof g.id === 'string' && UUID.test(g.id) ? g.id : crypto.randomUUID()
    groups.push({ id: groupId, name, min_select: min, max_select: max, sort: gi })

    const list = Array.isArray(g.options) ? g.options as OptionIn[] : []
    if (list.length > 60) return bad(`Grupa „${name}” ma za dużo opcji.`)
    for (const [oi, o] of list.entries()) {
      const optionName = text(o?.name, 80)
      const price = money(o?.price ?? 0)
      const ingredientId = typeof o?.ingredient_id === 'string' && UUID.test(o.ingredient_id) ? o.ingredient_id : null
      const quantity = ingredientId ? num(o?.quantity) : NaN
      const customCost = !ingredientId && o?.custom_cost !== '' && o?.custom_cost !== null && o?.custom_cost !== undefined ? money(o.custom_cost) : null
      if (!optionName) return bad(`Grupa „${name}”: każda opcja musi mieć nazwę.`)
      if (!(price >= 0 && price <= 1000)) return bad(`„${optionName}”: cena 0–1000 zł.`)
      if (ingredientId && !(quantity > 0 && quantity <= 100000)) return bad(`„${optionName}”: podaj ilość składnika.`)
      if (customCost !== null && !(customCost >= 0 && customCost <= 1000)) return bad(`„${optionName}”: koszt 0–1000 zł.`)
      options.push({
        id: typeof o.id === 'string' && UUID.test(o.id) ? o.id : crypto.randomUUID(),
        group_id: groupId, name: optionName, price, ingredient_id: ingredientId,
        quantity: ingredientId ? quantity : null, custom_cost: customCost, active: o.active !== false, sort: oi,
      })
    }
  }
  if (settings.enabled && !options.some((o) => o.active)) return bad('Dodaj przynajmniej jedną aktywną opcję, zanim włączysz konfigurator.')

  const admin = createAdminClient()
  const saveSettings = await admin.from('burger_builder_settings').upsert({ id: 1, ...settings })
  if (saveSettings.error) return NextResponse.json({ error: 'Nie udało się zapisać ustawień.' }, { status: 500 })

  const keepGroups = groups.map((g) => g.id)
  const removeGroups = keepGroups.length
    ? await admin.from('burger_builder_groups').delete().not('id', 'in', `(${keepGroups.join(',')})`)
    : await admin.from('burger_builder_groups').delete().not('id', 'is', null)
  if (removeGroups.error) return NextResponse.json({ error: 'Nie udało się zapisać grup.' }, { status: 500 })
  if (groups.length) {
    const { error } = await admin.from('burger_builder_groups').upsert(groups)
    if (error) return NextResponse.json({ error: 'Nie udało się zapisać grup.' }, { status: 500 })
  }

  const keepOptions = options.map((o) => o.id)
  const removeOptions = keepOptions.length
    ? await admin.from('burger_builder_options').delete().not('id', 'in', `(${keepOptions.join(',')})`)
    : await admin.from('burger_builder_options').delete().not('id', 'is', null)
  if (removeOptions.error) return NextResponse.json({ error: 'Nie udało się zapisać opcji.' }, { status: 500 })
  if (options.length) {
    const { error } = await admin.from('burger_builder_options').upsert(options)
    if (error) return NextResponse.json({ error: 'Nie udało się zapisać opcji.' }, { status: 500 })
  }

  const data = await load()
  return NextResponse.json(data ?? { ok: true })
}
