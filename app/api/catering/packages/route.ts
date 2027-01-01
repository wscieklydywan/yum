import { cdnCachedJson, getCachedCateringPackages, PUBLIC_CATERING_TAG } from '@/lib/public-cache'
import { packages as defaultPackages } from '@/lib/catering'

export async function GET() {
  const list = await getCachedCateringPackages().catch(() =>
    defaultPackages.filter((p) => (p.status ?? 'active') !== 'hidden'),
  )
  return cdnCachedJson({ packages: list }, [PUBLIC_CATERING_TAG])
}
