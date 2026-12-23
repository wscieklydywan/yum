import 'server-only'
import { revalidateTag, unstable_cache } from 'next/cache'
import { dangerouslyDeleteByTag } from '@vercel/functions'
import { createAdminClient } from '@/lib/supabase/server'
import { loadCatalog } from '@/lib/menu-catalog'
import { loadRestaurantSettings } from '@/lib/restaurant-state'
import { loadActivePromotions } from '@/lib/promotions-server'
import { WHEEL_PUBLIC_FIELDS, type WheelPrize } from '@/lib/wheel'
import { DEFAULT_WHEEL_CONFIG, type WheelConfig } from '@/lib/marketing'
import { DEFAULT_LOYALTY_RATE } from '@/lib/loyalty-rate'
import type { PublicLoyalty, PublicRewardItem } from '@/lib/loyalty-public'
import { TIER_SETTINGS_COLUMNS, tierSettingsFromRow } from '@/lib/club-tiers-server'
import type { HomeSlidesSettings } from '@/lib/home-slides'
import { loadHomeSlides } from '@/lib/home-slides-server'
import type { AboutContent } from '@/lib/about'
import { loadAbout } from '@/lib/about-server'
import type { CateringPackage } from '@/lib/catering'
import { loadCateringPackages } from '@/lib/catering-server'

/**
 * Server-side cache for data shown to customers on the public site.
 * Every visit hits these instead of Supabase; the workshop invalidates the matching tag after each change.
 * Entries never expire on a timer; edits made directly in Supabase show up after the next deploy or workshop save.
 * Ordering never reads from here – /api/orders always validates against fresh data.
 */
export const PUBLIC_MENU_TAG = 'public-menu'
export const PUBLIC_SETTINGS_TAG = 'public-restaurant-settings'
export const PUBLIC_PROMOTIONS_TAG = 'public-promotions'
export const PUBLIC_WHEEL_TAG = 'public-wheel'
export const PUBLIC_WHEEL_CONFIG_TAG = 'public-wheel-config'
export const PUBLIC_LOYALTY_TAG = 'public-loyalty'
export const PUBLIC_HOME_SLIDES_TAG = 'public-home-slides'
export const PUBLIC_CATERING_TAG = 'public-catering'


export const getCachedCatalog = unstable_cache(
  () => loadCatalog(createAdminClient()),
  ['public-catalog-v6'],
  { tags: [PUBLIC_MENU_TAG], revalidate: false },
)

const cachedRestaurantSettings = unstable_cache(
  async () => {
    const settings = await loadRestaurantSettings(createAdminClient())
    if (!settings) throw new Error('restaurant_settings unavailable')
    return settings
  },
  ['public-restaurant-settings'],
  { tags: [PUBLIC_SETTINGS_TAG], revalidate: false },
)

/** Null on a read error; the error is thrown inside the cache so a failed read is never stored. */
export const getCachedRestaurantSettings = () => cachedRestaurantSettings().catch(() => null)

export const getCachedPromotions = unstable_cache(
  () => loadActivePromotions(createAdminClient()),
  ['public-promotions-v2'],
  { tags: [PUBLIC_PROMOTIONS_TAG], revalidate: false },
)

export const getCachedWheelPrizes = unstable_cache(
  async (): Promise<WheelPrize[]> => {
    const { data, error } = await createAdminClient()
      .from('wheel_prizes')
      .select(WHEEL_PUBLIC_FIELDS)
      .eq('active', true)
      .order('sort')
      .order('id')
    if (error) throw error
    return (data ?? []).map((row) => ({ ...row, discount_value: Number(row.discount_value) })) as WheelPrize[]
  },
  ['public-wheel-prizes'],
  { tags: [PUBLIC_WHEEL_TAG], revalidate: false },
)

/** Throws on a read error so a failed read is never cached; the route falls back to defaults uncached. */
export const getCachedWheelConfig = unstable_cache(
  async (): Promise<WheelConfig> => {
    const { data, error } = await createAdminClient()
      .from('restaurant_settings')
      .select('wheel_enabled, extra_spin_enabled, extra_spin_cost')
      .eq('id', 1)
      .maybeSingle()
    if (error) throw error
    return data
      ? { enabled: data.wheel_enabled, extraSpinEnabled: data.extra_spin_enabled, extraSpinCost: data.extra_spin_cost }
      : DEFAULT_WHEEL_CONFIG
  },
  ['public-wheel-config'],
  { tags: [PUBLIC_WHEEL_CONFIG_TAG], revalidate: false },
)

/** Earn rate and active rewards edited in Warsztat → Klienci / Marketing. Throws on a read error so it is never cached. */
export const getCachedLoyalty = unstable_cache(
  async (): Promise<PublicLoyalty> => {
    const admin = createAdminClient()
    const [settings, rewards] = await Promise.all([
      admin.from('restaurant_settings').select(`loyalty_points, loyalty_spend, ${TIER_SETTINGS_COLUMNS}`).eq('id', 1).maybeSingle(),
      admin.from('loyalty_rewards').select('key, name, note, description, cost, menu_value, image, items').eq('active', true).order('sort').order('key'),
    ])
    if (settings.error) throw settings.error
    if (rewards.error) throw rewards.error
    return {
      rate: settings.data ? { points: Number(settings.data.loyalty_points), spend: Number(settings.data.loyalty_spend) } : DEFAULT_LOYALTY_RATE,
      tiers: tierSettingsFromRow(settings.data),
      rewards: (rewards.data ?? []).map((reward) => ({
        key: reward.key,
        name: reward.name,
        note: reward.note ?? '',
        cost: Number(reward.cost),
        value: Number(reward.menu_value),
        image: reward.image || '/placeholder.svg',
        description: reward.description ?? '',
        items: Array.isArray(reward.items)
          ? (reward.items as PublicRewardItem[]).map((item) => ({
              name: String(item.name),
              quantity: Number(item.quantity) || 1,
              ...(item.product_id ? { product_id: String(item.product_id) } : {}),
              ...(item.choice ? { choice: true } : {}),
            }))
          : [],
      })),
    }
  },
  ['public-loyalty-v3'],
  { tags: [PUBLIC_LOYALTY_TAG], revalidate: false },
)

/** Raw slider settings; the route joins the burger of the week with the (separately cached) catalog. Throws on a read error. */
export const getCachedHomeSlides = unstable_cache(
  async (): Promise<HomeSlidesSettings> => loadHomeSlides(createAdminClient()),
  ['public-home-slides'],
  { tags: [PUBLIC_HOME_SLIDES_TAG], revalidate: false },
)

export const PUBLIC_ABOUT_TAG = 'public-about'

/** "O nas" content. Cached indefinitely; refreshed only when the workshop saves and invalidates the tag. */
export const getCachedAbout = unstable_cache(
  async (): Promise<AboutContent> => loadAbout(createAdminClient()),
  ['public-about'],
  { tags: [PUBLIC_ABOUT_TAG], revalidate: false },
)

/** Catering boxes and availability edited in Warsztat -> Katering. Throws on read error so failed reads are never cached. */
export const getCachedCateringPackages = unstable_cache(
  async (): Promise<CateringPackage[]> => loadCateringPackages(createAdminClient(), false),
  ['public-catering-packages'],
  { tags: [PUBLIC_CATERING_TAG], revalidate: false },
)

/**
 * JSON for public data that does not depend on the current time or the visitor.
 * The Vercel CDN keeps it until a workshop save purges the tag, so repeat visits never start a function.
 * Browsers always revalidate against the CDN, so a purge reaches customers immediately.
 */
export function cdnCachedJson(body: unknown, tags: string[], init?: ResponseInit) {
  const headers = new Headers(init?.headers)
  headers.set('Cache-Control', 'public, max-age=0, must-revalidate')
  headers.set('Vercel-CDN-Cache-Control', 'max-age=31536000')
  headers.set('Vercel-Cache-Tag', tags.join(','))
  return Response.json(body, { ...init, headers })
}

/** Clears both the server data cache and the CDN copies for the given tags. */
export async function refreshPublicTags(tags: string[]) {
  for (const tag of tags) revalidateTag(tag, { expire: 0 })
  await dangerouslyDeleteByTag(tags).catch((error) => console.error('[cache] CDN purge failed', tags, error))
}

/** Wraps a workshop mutation so the public cache is refreshed only after a successful write. */
export function invalidatesPublic<R extends Response | undefined>(tags: string[], handler: (request: Request) => Promise<R>) {
  return async (request: Request): Promise<R> => {
    const response = await handler(request)
    if (response?.ok) await refreshPublicTags(tags)
    return response
  }
}
