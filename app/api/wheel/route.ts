import { NextResponse } from 'next/server'
import { cdnCachedJson, getCachedWheelPrizes, PUBLIC_WHEEL_TAG } from '@/lib/public-cache'

export async function GET() {
  try {
    return cdnCachedJson({ prizes: await getCachedWheelPrizes() }, [PUBLIC_WHEEL_TAG])
  } catch {
    return NextResponse.json({ error: 'Nie udało się pobrać nagród.' }, { status: 503 })
  }
}
