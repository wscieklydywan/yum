import { cdnCachedJson, getCachedPromotions, PUBLIC_PROMOTIONS_TAG } from '@/lib/public-cache'

// Hours, weekdays and date ranges are checked on the client, so the payload itself does not depend on time.
export async function GET() {
  const promotions = await getCachedPromotions()
  return cdnCachedJson(promotions, [PUBLIC_PROMOTIONS_TAG])
}
