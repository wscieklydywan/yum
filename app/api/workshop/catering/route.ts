import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, BAR_ROLES, MANAGER_ROLES } from '@/lib/workshop-auth'
import { loadCateringPackages } from '@/lib/catering-server'
import { checkDeliveryZone, splitAddress } from '@/lib/delivery-zone'
import { DEFAULT_DELIVERY_ZONES, deliveryFeeFor } from '@/lib/order-settings'
import { loadRestaurantSettings } from '@/lib/restaurant-state'
import { normalizeClockInput, packages as defaultPackages, timeSlots, type CateringReservationStatus } from '@/lib/catering'

const VALID_STATUSES = new Set<CateringReservationStatus>(['new', 'confirmed', 'completed', 'cancelled'])
const TIME_SLOTS = new Set<string>(timeSlots)
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export async function GET(request: Request) {
  const auth = await authorizeRoles(BAR_ROLES)
  if ('response' in auth) return auth.response

  const admin = createAdminClient()
  const summary = new URL(request.url).searchParams.get('summary')
  if (summary === 'bar') {
    const todayKey = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })
    const [newCountRes, todayRes] = await Promise.all([
      admin
        .from('catering_reservations')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'new'),
      admin
        .from('catering_reservations')
        .select('id, reference, package_name, quantity, event_date, time_slot, fulfillment, address, customer_name, status, order_id')
        .eq('event_date', todayKey)
        .in('status', ['new', 'confirmed'])
        .order('time_slot', { ascending: true }),
    ])
    if (newCountRes.error || todayRes.error) {
      console.error('[workshop-catering:GET:summary]', newCountRes.error ?? todayRes.error)
      return NextResponse.json({ error: 'Nie udało się wczytać podsumowania cateringu.' }, { status: 500 })
    }
    const orderIds = Array.from(
      new Set((todayRes.data ?? []).map((r) => r.order_id).filter((id): id is string => typeof id === 'string' && id.length > 0)),
    )
    const activeOrderIds = new Set<string>()
    if (orderIds.length > 0) {
      const { data: linkedOrders } = await admin.from('orders').select('id, status').in('id', orderIds)
      for (const o of linkedOrders ?? []) {
        if (o.status !== 'cancelled') activeOrderIds.add(o.id)
      }
    }
    const todayPending = (todayRes.data ?? []).filter((r) => !(r.order_id && activeOrderIds.has(r.order_id)))
    return NextResponse.json({ newCount: newCountRes.count ?? 0, todayPending })
  }

  const [resResult, pkgList, menuResult, settings] = await Promise.all([
    admin
      .from('catering_reservations')
      .select('id, reference, package_slug, package_name, quantity, unit_price, delivery_fee, total_price, occasion, event_date, time_slot, fulfillment, address, distance_km, flavors, addons, customer_name, phone, email, notes, status, order_id, created_at, updated_at')
      .order('event_date', { ascending: true })
      .order('created_at', { ascending: false })
      .limit(200),
    loadCateringPackages(admin, true).catch(() => defaultPackages),
    admin
      .from('menu_products')
      .select('id, category_id, name, price, image, vat, station')
      .eq('available', true)
      .order('sort', { ascending: true }),
    loadRestaurantSettings(admin).catch(() => null),
  ])

  if (resResult.error) {
    console.error('[workshop-catering:GET]', resResult.error)
    return NextResponse.json({ error: 'Nie udało się wczytać rezerwacji cateringu.' }, { status: 500 })
  }

  const zones = settings?.deliveryZones ?? DEFAULT_DELIVERY_ZONES
  const missingDist = (resResult.data ?? []).filter((row) => row.fulfillment === 'delivery' && row.address && row.distance_km == null && row.status !== 'cancelled').slice(0, 5)
  const resolvedDistMap = new Map<number, number>()
  if (missingDist.length > 0) {
    await Promise.all(
      missingDist.map(async (row) => {
        const { street, city } = splitAddress(row.address as string)
        const zone = await checkDeliveryZone(street, city, zones).catch(() => null)
        const km = zone ? (zone.ok ? zone.distanceKm : zone.distanceKm ?? null) : null
        if (km !== null) {
          resolvedDistMap.set(row.id, km)
          await admin.from('catering_reservations').update({ distance_km: km }).eq('id', row.id)
        }
      }),
    )
  }

  const orderIds = Array.from(
    new Set((resResult.data ?? []).map((row) => row.order_id).filter((id): id is string => typeof id === 'string' && id.length > 0)),
  )
  const linkedMap = new Map<string, { id: string; number: number; status: string }>()
  if (orderIds.length > 0) {
    const { data: ordersData } = await admin.from('orders').select('id, number, status').in('id', orderIds)
    for (const o of ordersData ?? []) {
      linkedMap.set(o.id, { id: o.id, number: Number(o.number), status: o.status })
    }
  }

  const feeUpdates: Array<{ id: number; delivery_fee: number; total_price: number }> = []
  const reservations = (resResult.data ?? []).map((row) => {
    const distanceKm = row.fulfillment === 'delivery'
      ? (row.distance_km != null ? Number(row.distance_km) : resolvedDistMap.get(row.id) ?? null)
      : null
    const suggestedDeliveryFee = distanceKm !== null ? deliveryFeeFor(zones, distanceKm) : null
    let deliveryFee = Number(row.delivery_fee ?? 0)
    let totalPrice = Number(row.total_price)
    if (
      row.fulfillment === 'delivery' &&
      !row.order_id &&
      row.status !== 'cancelled' &&
      row.status !== 'completed' &&
      deliveryFee === 0 &&
      suggestedDeliveryFee !== null &&
      suggestedDeliveryFee > 0
    ) {
      totalPrice = Math.round((totalPrice + suggestedDeliveryFee) * 100) / 100
      deliveryFee = suggestedDeliveryFee
      feeUpdates.push({ id: row.id, delivery_fee: deliveryFee, total_price: totalPrice })
    }
    return {
      ...row,
      unit_price: Number(row.unit_price),
      delivery_fee: deliveryFee,
      total_price: totalPrice,
      distance_km: distanceKm,
      suggested_delivery_fee: suggestedDeliveryFee,
      linked_order: row.order_id ? linkedMap.get(row.order_id) ?? null : null,
    }
  })

  if (feeUpdates.length > 0) {
    await Promise.all(
      feeUpdates.map((u) =>
        admin
          .from('catering_reservations')
          .update({ delivery_fee: u.delivery_fee, total_price: u.total_price })
          .eq('id', u.id),
      ),
    )
  }

  return NextResponse.json({
    reservations,
    packages: pkgList,
    menuProducts: (menuResult.data ?? [])
      .filter((p) => p.category_id !== 'party-box')
      .map((p) => ({
        id: p.id,
        categoryId: p.category_id,
        name: p.name,
        price: Number(p.price),
        image: p.image || '/images/rewards/friends-box.webp',
        vat: p.vat ?? 'B',
        station: p.station === 'cashier' ? 'cashier' : 'kitchen',
      })),
    canEditPackages: (MANAGER_ROLES as readonly string[]).includes(auth.role),
  })
}

export async function PATCH(request: Request) {
  const auth = await authorizeRoles(BAR_ROLES)
  if ('response' in auth) return auth.response

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const id = typeof body?.id === 'number' ? body.id : Number(body?.id)
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: 'Nieprawidłowe ID rezerwacji.' }, { status: 400 })
  }

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() }

  if (body?.status !== undefined) {
    const status = typeof body.status === 'string' ? (body.status as CateringReservationStatus) : null
    if (!status || !VALID_STATUSES.has(status)) {
      return NextResponse.json({ error: 'Nieprawidłowy status.' }, { status: 400 })
    }
    updates.status = status
  }

  if (body?.event_date !== undefined) {
    const eventDate = typeof body.event_date === 'string' ? body.event_date.trim() : ''
    if (!DATE_RE.test(eventDate)) return NextResponse.json({ error: 'Nieprawidłowa data.' }, { status: 400 })
    updates.event_date = eventDate
  }

  if (body?.time_slot !== undefined) {
    const rawSlot = typeof body.time_slot === 'string' ? body.time_slot.trim() : ''
    const clock = normalizeClockInput(rawSlot)
    if (!clock && !TIME_SLOTS.has(rawSlot)) {
      return NextResponse.json({ error: 'Wpisz godzinę w formacie GG:MM.' }, { status: 400 })
    }
    updates.time_slot = clock ?? rawSlot
  }

  if (body?.fulfillment !== undefined) {
    const fulfillment = body.fulfillment === 'delivery' ? 'delivery' : body.fulfillment === 'pickup' ? 'pickup' : null
    if (!fulfillment) return NextResponse.json({ error: 'Nieprawidłowy sposób odbioru.' }, { status: 400 })
    updates.fulfillment = fulfillment
    if (fulfillment === 'pickup') {
      updates.address = null
      updates.distance_km = null
    }
  }

  if (body?.address !== undefined) {
    const addr = typeof body.address === 'string' ? body.address.trim().slice(0, 200) : ''
    updates.address = addr || null
    if (!addr) {
      updates.distance_km = null
    } else if (updates.fulfillment !== 'pickup') {
      const settings = await loadRestaurantSettings(createAdminClient()).catch(() => null)
      const { street, city } = splitAddress(addr)
      const zone = await checkDeliveryZone(street, city, settings?.deliveryZones ?? DEFAULT_DELIVERY_ZONES).catch(() => null)
      updates.distance_km = zone ? (zone.ok ? zone.distanceKm : zone.distanceKm ?? null) : null
    }
  }

  if (body?.customer_name !== undefined) {
    const name = typeof body.customer_name === 'string' ? body.customer_name.trim().slice(0, 100) : ''
    if (name.length < 2) return NextResponse.json({ error: 'Podaj imię i nazwisko.' }, { status: 400 })
    updates.customer_name = name
  }

  if (body?.phone !== undefined) {
    const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 20) : ''
    if (!/^[0-9 +()-]{9,20}$/.test(phone)) return NextResponse.json({ error: 'Niepoprawny telefon.' }, { status: 400 })
    updates.phone = phone
  }

  if (body?.notes !== undefined) {
    const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 600) : ''
    updates.notes = notes || null
  }

  const admin = createAdminClient()

  if (body?.quantity !== undefined || body?.delivery_fee !== undefined || body?.fulfillment !== undefined) {
    const { data: existing } = await admin
      .from('catering_reservations')
      .select('quantity, unit_price, delivery_fee, total_price, fulfillment')
      .eq('id', id)
      .maybeSingle()
    if (!existing) return NextResponse.json({ error: 'Nie znaleziono rezerwacji.' }, { status: 404 })

    const nextQty = body?.quantity !== undefined
      ? (typeof body.quantity === 'number' ? body.quantity : Number(body.quantity))
      : Number(existing.quantity)
    if (!Number.isInteger(nextQty) || nextQty < 1 || nextQty > 20) {
      return NextResponse.json({ error: 'Nieprawidłowa liczba zestawów.' }, { status: 400 })
    }

    const nextFulfillment = (updates.fulfillment as 'pickup' | 'delivery' | undefined) ?? (existing.fulfillment as 'pickup' | 'delivery')
    let nextDeliveryFee = Number(existing.delivery_fee ?? 0)
    if (body?.delivery_fee !== undefined) {
      const fee = typeof body.delivery_fee === 'number' ? body.delivery_fee : Number(body.delivery_fee)
      if (!Number.isFinite(fee) || fee < 0 || fee > 5000) {
        return NextResponse.json({ error: 'Nieprawidłowa cena dostawy.' }, { status: 400 })
      }
      nextDeliveryFee = nextFulfillment === 'pickup' ? 0 : Math.round(fee * 100) / 100
    } else if (nextFulfillment === 'pickup') {
      nextDeliveryFee = 0
    }

    const unitPrice = Number(existing.unit_price)
    const oldDeliveryFee = Number(existing.delivery_fee ?? 0)
    const addonsPart = Math.max(0, Number(existing.total_price) - unitPrice * Number(existing.quantity) - oldDeliveryFee)
    updates.quantity = nextQty
    updates.delivery_fee = nextDeliveryFee
    updates.total_price = Math.round((unitPrice * nextQty + addonsPart + nextDeliveryFee) * 100) / 100
  }

  if (Object.keys(updates).length <= 1) {
    return NextResponse.json({ error: 'Brak zmian do zapisania.' }, { status: 400 })
  }

  const { error } = await admin.from('catering_reservations').update(updates).eq('id', id)
  if (error) {
    console.error('[workshop-catering:PATCH]', error)
    return NextResponse.json({ error: 'Nie udało się zapisać zmian rezerwacji.' }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}
