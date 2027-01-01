import { after, NextResponse } from 'next/server'
import { formatOrderNumber } from '@/lib/order-number'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, BAR_ROLES } from '@/lib/workshop-auth'
import { ensureBusinessDay, isDayOpen } from '@/lib/business-day-server'
import { kitchenOrderPush, sendStationPush } from '@/lib/push'
import { loadCatalog } from '@/lib/menu-catalog'
import { loadCateringPackages } from '@/lib/catering-server'
import { checkDeliveryZone, splitAddress } from '@/lib/delivery-zone'
import { DEFAULT_DELIVERY_ZONES } from '@/lib/order-settings'
import { loadRestaurantSettings } from '@/lib/restaurant-state'
import { FOOD_VAT, type VatLetter } from '@/lib/vat'
import { cateringSlotToIso, findAddonForPackage, getCateringAddon, getPackage, packageCostMapping, type CateringReservationRow } from '@/lib/catering'
import { boxBurgersFromFlavorMap, expandBoxOrderItems, resolveBoxPackage } from '@/lib/box-items'

type OrderLineItem = {
  productId?: string
  quantity: number
  name: string
  options?: string
  unitPrice: number
  station: 'kitchen' | 'cashier'
  vat: VatLetter
  set?: string
  setTitle?: string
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
        { error: `Ta rezerwacja jest już w realizacji jako ${formatOrderNumber(existingOrder.number)}.`, order: existingOrder },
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

  const burgerCounts = boxBurgersFromFlavorMap(reservation.flavors)
  const boxProduct = mapping ? byId.get(mapping.productId) : undefined
  const items: OrderLineItem[] = []
  const boxSetKey = 'box0'

  if (resPkg?.vatMode === 'items' && resPkg.itemBreakdown && resPkg.itemBreakdown.length > 0) {
    const qty = Number(reservation.quantity)
    const breakdownSum = Math.round(resPkg.itemBreakdown.reduce((s, b) => s + b.price, 0) * 100) / 100
    const delta = Math.round((Number(reservation.unit_price) - breakdownSum) * 100) / 100
    resPkg.itemBreakdown.forEach((entry, index) => {
      const catalogProd = entry.menuProductId ? byId.get(entry.menuProductId) : undefined
      const unitPrice = index === 0 && Math.abs(delta) > 0.001 && entry.price + delta >= 0
        ? Math.round((entry.price + delta) * 100) / 100
        : entry.price
      const vat = entry.vat ?? catalogProd?.vat ?? resPkg.vat ?? FOOD_VAT
      const station = catalogProd?.station ?? 'kitchen'

      if (/burger/i.test(entry.name) && burgerCounts.length > 0) {
        burgerCounts.forEach((burger, burgerIdx) => {
          const burgerLabel = burger.count === 1 ? burger.name : `${burger.name} (${burger.count} szt.)`
          items.push({
            ...(burgerIdx === 0 && entry.menuProductId ? { productId: entry.menuProductId } : {}),
            quantity: qty,
            name: index === 0 && burgerIdx === 0 ? entry.name : `${reservation.package_name}: ${burgerLabel}`,
            ...(index === 0 && burgerIdx === 0 ? { setTitle: reservation.package_name } : {}),
            label: burgerLabel,
            unitPrice: burgerIdx === 0 ? unitPrice : 0,
            station,
            vat,
            set: boxSetKey,
          })
        })
        return
      }

      items.push({
        ...(entry.menuProductId ? { productId: entry.menuProductId } : {}),
        quantity: qty,
        name: index === 0 ? entry.name : `${reservation.package_name}: ${entry.name}`,
        ...(index === 0 ? { setTitle: reservation.package_name } : {}),
        label: entry.name,
        unitPrice,
        station,
        vat,
        set: boxSetKey,
      })
    })
  } else {
    const boxPkg =
      resPkg ??
      getPackage(reservation.package_slug) ??
      resolveBoxPackage({
        productId: mapping?.productId,
        productName: reservation.package_name,
        variantName: mapping?.variantName,
        price: Number(reservation.unit_price),
      })
    const boxVat = resPkg?.vat ?? boxProduct?.vat ?? FOOD_VAT
    if (boxPkg) {
      const boxTitle = mapping?.variantName ?? reservation.package_name
      items.push(
        ...expandBoxOrderItems({
          pkg: boxPkg,
          burgerCounts,
          productId: mapping?.productId,
          quantity: Number(reservation.quantity),
          mainName: boxTitle,
          setTitle: boxTitle,
          unitPrice: Number(reservation.unit_price),
          station: 'kitchen',
          vat: boxVat,
          setKey: boxSetKey,
        }).map((line) => ({ ...line, vat: line.vat ?? boxVat })),
      )
    } else {
      const boxOptions = [
        mapping?.variantName,
        burgerCounts.map((b) => `${b.name} ×${b.count}`).join(', '),
      ].filter(Boolean).join(', ')
      items.push({
        ...(mapping ? { productId: mapping.productId } : {}),
        quantity: Number(reservation.quantity),
        name: reservation.package_name,
        ...(boxOptions ? { options: boxOptions } : {}),
        unitPrice: Number(reservation.unit_price),
        station: 'kitchen',
        vat: boxVat,
      })
    }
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
  const customerNote = reservation.notes?.trim() || null

  const subtotal = Math.round(items.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0) * 100) / 100
  const totalPrice = Math.round((subtotal + deliveryFee) * 100) / 100

  let distanceKm = orderType === 'Dostawa' && reservation.distance_km != null ? Number(reservation.distance_km) : null
  if (orderType === 'Dostawa' && distanceKm === null && reservation.address) {
    const settings = await loadRestaurantSettings(admin).catch(() => null)
    const { street, city } = splitAddress(reservation.address)
    const zone = await checkDeliveryZone(street, city, settings?.deliveryZones ?? DEFAULT_DELIVERY_ZONES).catch(() => null)
    if (zone) distanceKm = zone.ok ? zone.distanceKm : zone.distanceKm ?? null
  }

  const { data: created, error: insertError } = await admin
    .from('orders')
    .insert({
      status: 'preparing',
      started_at: new Date().toISOString(),
      source: 'yummy',
      catering_reservation_id: reservation.id,
      catering_reference: reservation.reference,
      type: orderType,
      customer: reservation.customer_name,
      phone: reservation.phone,
      address: orderType === 'Dostawa' ? reservation.address : null,
      distance_km: distanceKm,
      items,
      eta,
      scheduled_for: slotInfo?.iso ?? null,
      subtotal,
      discount: 0,
      delivery_fee: deliveryFee,
      total: totalPrice,
      note: customerNote,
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
