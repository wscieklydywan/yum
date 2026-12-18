import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { packages as defaultPackages, parsePackageAddons, parsePackageBreakdown, type CateringPackage, type CateringPackageStatus, type CateringVatMode } from './catering'
import { FOOD_VAT, parseVat } from './vat'

type CateringPackageRow = {
  slug: string
  group_id: string
  name: string
  audience: string
  price: number | string
  burgers: number
  items: unknown
  image: string | null
  featured: boolean
  status: string
  sort: number
  addons?: unknown
  vat?: string | null
  vat_mode?: string | null
  item_breakdown?: unknown
}

function toStatus(raw: unknown): CateringPackageStatus {
  if (raw === 'coming_soon' || raw === 'hidden') return raw
  return 'active'
}

export function rowToCateringPackage(row: CateringPackageRow): CateringPackage {
  const parsedAddons = parsePackageAddons(row.addons)
  const vatMode: CateringVatMode = row.vat_mode === 'items' ? 'items' : 'single'
  const itemBreakdown = parsePackageBreakdown(row.item_breakdown)
  return {
    slug: row.slug,
    group: row.group_id === 'business' ? 'business' : 'party',
    name: row.name,
    audience: row.audience,
    price: Number(row.price),
    burgers: Number(row.burgers),
    items: Array.isArray(row.items) ? row.items.map((x) => String(x)).filter(Boolean) : [],
    image: row.image || '/images/rewards/friends-box.webp',
    featured: Boolean(row.featured),
    status: toStatus(row.status),
    sort: Number(row.sort ?? 0),
    vat: parseVat(row.vat) ?? FOOD_VAT,
    vatMode,
    itemBreakdown,
    ...(parsedAddons !== undefined ? { addons: parsedAddons } : {}),
  }
}

export async function loadCateringPackages(supabase: SupabaseClient, includeHidden = false): Promise<CateringPackage[]> {
  let query = supabase
    .from('catering_packages')
    .select('slug, group_id, name, audience, price, burgers, items, image, featured, status, sort, addons, vat, vat_mode, item_breakdown')
    .order('sort', { ascending: true })
    .order('slug', { ascending: true })
  if (!includeHidden) {
    query = query.neq('status', 'hidden')
  }
  const { data, error } = await query
  if (error) throw error
  if (!data || data.length === 0) {
    return includeHidden ? defaultPackages : defaultPackages.filter((p) => (p.status ?? 'active') !== 'hidden')
  }
  return (data as CateringPackageRow[]).map(rowToCateringPackage)
}
