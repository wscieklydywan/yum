import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, BAR_ROLES, MANAGER_ROLES } from '@/lib/workshop-auth'
import { loadCateringPackages } from '@/lib/catering-server'
import { normalizeClockInput, packages as defaultPackages, timeSlots, type CateringReservationStatus } from '@/lib/catering'

const VALID_STATUSES = new Set<CateringReservationStatus>(['new', 'confirmed', 'completed', 'cancelled'])
const TIME_SLOTS = new Set<string>(timeSlots)
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export async function GET() {
  const auth = await authorizeRoles(BAR_ROLES)
  if ('response' in auth) return auth.response

  const admin = createAdminClient()
  const [resResult, pkgList, menuResult] = await Promise.all([
    admin
      .from('catering_reservations')
      .select('id, reference, package_slug, package_name, quantity, unit_price, delivery_fee, total_price, occasion, event_date, time_slot, fulfillment, address, flavors, addons, customer_name, phone, email, notes, status, order_id, created_at, updated_at')
      .order('event_date', { ascending: true })
      .order('created_at', { ascending: false })
      .limit(200),
    loadCateringPackages(admin, true).catch(() => defaultPackages),
    admin
      .from('menu_products')
      .select('id, category_id, name, price, image, vat, station')
      .eq('available', true)
      .order('sort', { ascending: true }),
  ])

  if (resResult.error) {
    console.error('[workshop-catering:GET]', resResult.error)
    return NextResponse.json({ error: 'Nie udało się wczytać rezerwacji cateringu.' }, { status: 500 })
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

  return NextResponse.json({
    reservations: (resResult.data ?? []).map((row) => ({
      ...row,
      unit_price: Number(row.unit_price),
      delivery_fee: Number(row.delivery_fee ?? 0),
      total_price: Number(row.total_price),
      linked_order: row.order_id ? linkedMap.get(row.order_id) ?? null : null,
    })),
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
    if (fulfillment === 'pickup') updates.address = null
  }

  if (body?.address !== undefined) {
    const addr = typeof body.address === 'string' ? body.address.trim().slice(0, 200) : ''
    updates.address = addr || null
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
