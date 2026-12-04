import 'server-only'
import { getCachedCatalog, getCachedRestaurantSettings } from '@/lib/public-cache'
import { computeStatus, stationOpen } from '@/lib/restaurant-status'
import { isSeasonExpired } from '@/lib/menu'

type Catalog = NonNullable<Awaited<ReturnType<typeof getCachedCatalog>>>

export async function getOrderableMenu() {
  const [catalog, settings] = await Promise.all([getCachedCatalog(), getCachedRestaurantSettings()])
  if (!catalog) return null
  // Status depends on the current time (opening hours), so it is computed per request from cached settings.
  const status = settings ? computeStatus(settings) : null
  const isOrderable = (product: Catalog[number]) =>
    product.available && !isSeasonExpired(product.availableUntil) && (!status || stationOpen(status, product.station))
  return { catalog, isOrderable }
}
