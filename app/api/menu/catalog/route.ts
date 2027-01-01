import { NextResponse } from 'next/server'
import { getOrderableMenu } from '@/lib/orderable-menu'

export async function GET(request: Request) {
  const includeUnavailable = new URL(request.url).searchParams.get('include') === 'unavailable'
  const menu = await getOrderableMenu()
  if (!menu) return NextResponse.json({ error: 'Menu jest chwilowo niedostępne.' }, { status: 503 })
  const { catalog, isOrderable } = menu
  const body = includeUnavailable
    ? catalog.map((product) => ({ ...product, disabled: !isOrderable(product) }))
    : catalog.filter(isOrderable)
  return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } })
}
