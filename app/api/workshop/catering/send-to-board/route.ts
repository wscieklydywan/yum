import { after, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, BAR_ROLES } from '@/lib/workshop-auth'
import { ensureBusinessDay, isDayOpen } from '@/lib/business-day-server'
import { kitchenOrderPush, sendStationPush } from '@/lib/push'
import { loadCatalog } from '@/lib/menu-catalog'
import { loadCateringPackages } from '@/lib/catering-server'
import { FOOD_VAT, type VatLetter } from '@/lib/vat'
import { cateringSlotToIso, findAddonForPackage, flavors, getCateringAddon, getPackage, occasionLabels, packageCostMapping, type CateringReservationRow } from '@/lib/catering'

const flavorName = (id: string) => flavors.find((f) => f.id === id)?.name ?? id

type OrderLineItem = {
  productId?: string
  quantity: number
  name: string
  options?: string
  unitPrice: number
  station: 'kitchen' | 'cashier'
  vat: VatLetter
  set?: string
  label?: string
}

export async function POST(request: Request) {
  const auth = await authorizeRoles(BAR_ROLES)
  if ('response' in auth) return auth.response

  const body = (await request.json().catch(() => null)) as { id?: unknown; deliveryFee?: unknown } | null
  const id = typeof body?.id === 'number' ? body.id : Number(body?.id)
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: 'Nieprawidłowe ID rezerwacji.' }, { status: 400 })
  }

  const admin = createAdminClient()
  await ensureBusinessDay(admin)
  if (!(await isDayOpen(admin))) {
    return NextResponse.json({ error: 'Najpierw otwórz dzień na stanowisku baru.', dayClosed: true }, { status: 409 })
  }

  const { data: reservation, error: resError } = await admin
    .from('catering_reservations')
    .select('id, reference, package_slug, package_name, quantity, unit_price, delivery_fee, total_price, occasion, event_date, time_slot, fulfillment, address, flavors, addons, customer_name, phone, email, notes, status, order_id, created_at, updated_at')
    .eq('id', id)
    .maybeSingle<CateringReservationRow>()

  if (resError || !reservation) {
    return NextResponse.json({ error: 'Nie znaleziono rezerwacji.' }, { status: 404 })
  }
  if (reservation.status !== 'confirmed') {
    return NextResponse.json({ error: 'Najpierw potwierdź rezerwację, zanim wrzucisz ją na bar i kuchnię.' }, { status: 409 })
  }

  if (reservation.order_id) {
    const { data: existingOrder } = await admin
      .from('orders')
      .select('id, number, status')
      .eq('id', reservation.order_id)
      .maybeSingle<{ id: string; number: number; status: string }>()
    if (existingOrder && existingOrder.status !== 'cancelled') {
      return NextResponse.json(
        { error: `Ta rezerwacja jest już w realizacji jako #${existingOrder.number}.`, order: existingOrder },
        { status: 409 },
      )
    }
  }

  const livePackages = await loadCateringPackages(admin, true).catch(() => undefined)
  const resPkg = getPackage(reservation.package_slug, livePackages)
  const addonEntries = Object.entries(reservation.addons ?? {}).filter(([, count]) => Number(count) > 0)
  const resolvedAddon = (addonId: string) => findAddonForPackage(addonId, resPkg) ?? getCateringAddon(addonId)
  const addonProductIds = addonEntries
    .map(([addonId]) => resolvedAddon(addonId)?.menuProductId)
    .filter((pid): pid is string => Boolean(pid))
  const breakdownProductIds = (resPkg?.vatMode === 'items' ? resPkg.itemBreakdown ?? [] : [])
    .map((b) => b.menuProductId)
    .filter((pid): pid is string => Boolean(pid))
  const mapping = packageCostMapping(reservation.package_slug)
  const productIds = Array.from(new Set([...(mapping ? [mapping.productId] : []), ...addonProductIds, ...breakdownProductIds]))
  const catalog = productIds.length > 0 ? (await loadCatalog(admin, productIds).catch(() => null)) ?? [] : []
  const byId = new Map(catalog.map((p) => [p.id, p]))

  const flavorSummary = Object.entries(reservation.flavors ?? {})
    .filter(([, count]) => Number(count) > 0)
    .map(([fid, count]) => `${flavorName(fid)} ×${count}`)
    .join(', ')

  const boxProduct = mapping ? byId.get(mapping.productId) : undefined
  const boxOptions = [mapping?.variantName, flavorSummary].filter(Boolean).join(', ')
  const items: OrderLineItem[] = []

  if (resPkg?.vatMode === 'items' && resPkg.itemBreakdown && resPkg.itemBreakdown.length > 0) {
    const qty = Number(reservation.quantity)
    const breakdownSum = Math.round(resPkg.itemBreakdown.reduce((s, b) => s + b.price, 0) * 100) / 100
    const delta = Math.round((Number(reservation.unit_price) - breakdownSum) * 100) / 100
    resPkg.itemBreakdown.forEach((entry, index) => {
      const catalogProd = entry.menuProductId ? byId.get(entry.menuProductId) : undefined
      const unitPrice = index === 0 && Math.abs(delta) > 0.001 && entry.price + delta >= 0
        ? Math.round((entry.price + delta) * 100) / 100
        : entry.price
      items.push({
        ...(entry.menuProductId ? { productId: entry.menuProductId } : {}),
        quantity: qty,
        name: index === 0 ? entry.name : `${reservation.package_name}: ${entry.name}`,
        ...(index === 0 ? { ...(flavorSummary ? { options: flavorSummary } : {}) } : { label: entry.name }),
        unitPrice,
        station: catalogProd?.station ?? 'kitchen',
        vat: entry.vat ?? catalogProd?.vat ?? resPkg.vat ?? FOOD_VAT,
        set: 'catering-box',
      })
    })
  } else {
    items.push({
      ...(mapping ? { productId: mapping.productId } : {}),
      quantity: Number(reservation.quantity),
      name: reservation.package_name,
      ...(boxOptions ? { options: boxOptions } : {}),
      unitPrice: Number(reservation.unit_price),
      station: 'kitchen',
      vat: resPkg?.vat ?? boxProduct?.vat ?? FOOD_VAT,
    })
  }

  for (const [addonId, rawCount] of addonEntries) {
    const count = Number(rawCount)
    const addon = resolvedAddon(addonId)
    if (!addon || count <= 0) continue
    const catalogProd = addon.menuProductId ? byId.get(addon.menuProductId) : undefined
    items.push({
      ...(addon.menuProductId ? { productId: addon.menuProductId } : {}),
      quantity: count,
      name: catalogProd?.name ?? addon.name,
      unitPrice: addon.price,
      station: catalogProd?.station ?? 'kitchen',
      vat: addon.vat ?? catalogProd?.vat ?? FOOD_VAT,
    })
  }

  let deliveryFee = reservation.fulfillment === 'delivery' ? Number(reservation.delivery_fee ?? 0) : 0
  if (body?.deliveryFee !== undefined && reservation.fulfillment === 'delivery') {
    const parsedFee = typeof body.deliveryFee === 'number' ? body.deliveryFee : Number(body.deliveryFee)
    if (!Number.isFinite(parsedFee) || parsedFee < 0 || parsedFee > 5000) {
      return NextResponse.json({ error: 'Podaj poprawną cenę dostawy.' }, { status: 400 })
    }
    deliveryFee = Math.round(parsedFee * 100) / 100
  }

  const slotInfo = cateringSlotToIso(reservation.event_date, reservation.time_slot)
  const shortDate = reservation.event_date.slice(8, 10) + '.' + reservation.event_date.slice(5, 7)
  const eta = slotInfo ? `Na ${shortDate} ${slotInfo.clock}` : `Na ${shortDate}`
  const orderType = reservation.fulfillment === 'delivery' ? 'Dostawa' : 'Odbiór osobisty'
  const occasionLabel = occasionLabels[reservation.occasion] ?? reservation.occasion
  const noteParts = [
    `Katering ${reservation.reference}`,
    occasionLabel,
    reservation.notes?.trim(),
  ].filter(Boolean)

  const subtotal = Math.round(items.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0) * 100) / 100
  const totalPrice = Math.round((subtotal + deliveryFee) * 100) / 100
  const { data: created, error: insertError } = await admin
    .from('orders')
    .insert({
      status: 'preparing',
      started_at: new Date().toISOString(),
      source: 'yummy',
      catering_reservation_id: reservation.id,
      type: orderType,
      customer: reservation.customer_name,
      phone: reservation.phone,
      address: orderType === 'Dostawa' ? reservation.address : null,
      items,
      eta,
      scheduled_for: slotInfo?.iso ?? null,
      subtotal,
      discount: 0,
      delivery_fee: deliveryFee,
      total: totalPrice,
      note: noteParts.join(' · '),
    })
    .select('id, number, status')
    .single<{ id: string; number: number; status: string }>()

  if (insertError || !created) {
    if (insertError?.code === '42501') {
      return NextResponse.json({ error: 'Najpierw otwórz dzień na stanowisku baru.', dayClosed: true }, { status: 409 })
    }
    console.error('[catering-send-to-board]', insertError)
    return NextResponse.json({ error: 'Nie udało się wrzucić cateringu na bar i kuchnię.' }, { status: 500 })
  }

  await admin
    .from('catering_reservations')
    .update({
      order_id: created.id,
      delivery_fee: deliveryFee,
      total_price: totalPrice,
      updated_at: new Date().toISOString(),
    })
    .eq('id', reservation.id)

  after(() => sendStationPush('kitchen', kitchenOrderPush(created.number, orderType)))

  return NextResponse.json({ ok: true, order: created }, { status: 201 })
}
