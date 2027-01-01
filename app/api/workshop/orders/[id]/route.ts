import { NextResponse } from 'next/server'
import { createAdminClient, createClient } from '@/lib/supabase/server'
import { priceOrderLines } from '@/lib/workshop-order-lines'
import { packagingCount, packagingItems, parsePackaging, type PackagingKind } from '@/lib/packaging'
import { loadRestaurantSettings } from '@/lib/restaurant-state'
import { checkDeliveryZone, splitAddress } from '@/lib/delivery-zone'
import { DEFAULT_DELIVERY_ZONES } from '@/lib/order-settings'
import { resolveOrderSource } from '@/components/warsztat/order-data'
import { recomputeFinalizedReport } from '@/lib/day-report'
import { FOOD_VAT, type VatLetter } from '@/lib/vat'
import { promotionDeltaForEdit } from '@/lib/order-edit-promotions'
import { normalizeOrderType } from '@/lib/order-type'
import { clubPricing } from '@/lib/club-pricing'
import { freeCouponItems, hasDeal, type DealLine } from '@/lib/checkout-codes'
import { getTier } from '@/lib/loyalty'
import { loadTiers } from '@/lib/club-tiers-server'
import { claimWorkshopCode, normalizeWorkshopCode, WorkshopCodeError, type WorkshopCodeClaim } from '@/lib/workshop-codes'
import { markEmployeeDiscountUsed } from '@/lib/employee-discounts-server'
import { loadStationResolver } from '@/lib/order-stations'
import { isValidPhone, normalizePhone } from '@/lib/phone'
import { isValidPolishNip, normalizeNip } from '@/lib/ksef-types'
import { after } from 'next/server'

const EDIT_ROLES = ['admin', 'szef', 'kelner']
const ACTIVE = ['new', 'preparing', 'ready']
const MAX_ITEM_QUANTITY = 50

type StoredItem = {
  id?: string
  productId?: string
  quantity: number
  name: string
  options?: string
  unitPrice?: number
  station?: string
  done?: boolean
  cancelled?: boolean
  problem?: string
  receipted?: number
  refunded?: number
  added?: boolean
  packaging?: PackagingKind
  surcharge?: boolean
  vat?: VatLetter
}

const MAX_ADJUSTMENT = 1000
type Adjustment = { kind: 'discount' | 'surcharge'; amount: number; reason: string }

/** Manual price correction from the bar: a discount lowers the order total, a surcharge adds a billed line. */
function parseAdjustment(raw: unknown): Adjustment | false {
  if (!raw || typeof raw !== 'object') return false
  const { kind, amount, reason } = raw as Record<string, unknown>
  if (kind !== 'discount' && kind !== 'surcharge') return false
  const value = typeof amount === 'number' ? Math.round(amount * 100) / 100 : NaN
  if (!Number.isFinite(value) || value < 0.01 || value > MAX_ADJUSTMENT) return false
  return { kind, amount: value, reason: typeof reason === 'string' ? reason.trim().slice(0, 60) : '' }
}
type Change = { index?: unknown; quantity?: unknown; options?: unknown; cancelled?: unknown }

type Details = { type?: unknown; scheduledFor?: unknown; customer?: unknown; phone?: unknown; address?: unknown; wantInvoice?: unknown; buyerNip?: unknown; buyerName?: unknown }
type OrderRow = {
  items: StoredItem[]
  delivery_fee: number | string | null
  type: OrderType
  source: string | null
  note: string | null
  customer: string
  phone: string | null
  address: string | null
  scheduled_for: string | null
  eta: string
  paid_at: string | null
  buyer_nip?: string | null
  buyer_name?: string | null
  buyer_invoice_requested?: boolean | null
  ksef_invoice_number?: string | null
}
type OrderType = (typeof TYPES)[number]
type Result<T> = { ok: true; value: T } | { ok: false; error: string; status: number }

const TYPES = ['Dostawa', 'Odbiór osobisty', 'Na miejscu'] as const
const DEFAULT_NAMES = ['Klient', 'Klient stacjonarny', 'Klient Glovo', 'Klient Pyszne.pl', 'Klient Kiosk']

const json = (error: string, status: number) => NextResponse.json({ error }, { status })
const fail = (error: string, status = 400) => ({ ok: false as const, error, status })

/** Type, time and customer data changed at the bar. The delivery fee never changes once money or a receipt is involved. */
async function resolveDetails(order: OrderRow, details: Details): Promise<Result<{ fields: Record<string, unknown> }>> {
  const source = resolveOrderSource(order.source, order.note).source
  const platform = source === 'glovo' || source === 'pyszne'
  const type = normalizeOrderType(details.type ?? order.type) as OrderType
  if (!TYPES.includes(type)) return fail('Nieprawidłowy typ zamówienia.')
  if (platform && type === 'Na miejscu') return fail('Zamówienie z aplikacji dostawy nie może być na miejscu.')
  const fields: Record<string, unknown> = {}
  if (type !== order.type) fields.type = type

  let scheduledFor = order.scheduled_for
  if (details.scheduledFor !== undefined) {
    if (details.scheduledFor === null) scheduledFor = null
    else {
      const scheduled = typeof details.scheduledFor === 'string' ? Date.parse(details.scheduledFor) : NaN
      const unchanged = order.scheduled_for && scheduled === Date.parse(order.scheduled_for)
      if (!unchanged && (!Number.isFinite(scheduled) || scheduled < Date.now() - 5 * 60_000 || scheduled > Date.now() + 7 * 86_400_000)) {
        return fail('Godzina zamówienia musi być w przyszłości (maks. 7 dni).')
      }
      scheduledFor = new Date(scheduled).toISOString()
    }
  }
  const scheduleChanged = (scheduledFor ? Date.parse(scheduledFor) : null) !== (order.scheduled_for ? Date.parse(order.scheduled_for) : null)
  if (scheduleChanged) fields.scheduled_for = scheduledFor
  if (scheduleChanged || type !== order.type) {
    const clock = scheduledFor && new Date(scheduledFor).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' })
    fields.eta = clock ? `Na ${clock}` : type === 'Dostawa' ? '30–45 min' : type === 'Na miejscu' ? 'Na miejscu' : '15 min'
  }

  if (!platform || source === 'pyszne') {
    if (typeof details.customer === 'string') {
      const customer = details.customer.trim().slice(0, 120)
      const fallback = DEFAULT_NAMES.includes(order.customer) ? (source === 'kiosk' ? order.customer : 'Klient') : order.customer
      const next = customer || fallback
      if (source === 'pyszne' && !customer) return fail('Podaj imię klienta.')
      if (next !== order.customer) fields.customer = next
    }
  }
  if (!platform && typeof details.phone === 'string') {
    const phone = details.phone.trim().slice(0, 30)
    if (phone !== (order.phone ?? '')) fields.phone = phone
  }

  let address = order.address
  if (source !== 'glovo') {
    if (typeof details.address === 'string') address = details.address.trim().slice(0, 200)
    if (type === 'Dostawa' && (address ?? '').length < 3) return fail('Podaj adres dostawy.')
    if (type !== 'Dostawa') address = null
    if (address !== order.address) fields.address = address
  }

  // Delivery platforms bill the delivery themselves; own and online orders pay the zone fee.
  const currentFee = Number(order.delivery_fee ?? 0)
  let fee = currentFee
  if (type !== 'Dostawa') {
    if (!platform) fee = 0
    if (order.type === 'Dostawa') fields.distance_km = null
  } else if (source !== 'glovo' && (order.type !== 'Dostawa' || address !== order.address)) {
    const settings = await loadRestaurantSettings(createAdminClient())
    const { street, city } = splitAddress(address ?? '')
    const zone = await checkDeliveryZone(street, city, settings?.deliveryZones ?? DEFAULT_DELIVERY_ZONES)
    if (!platform) fee = zone.ok ? zone.fee : 0
    fields.distance_km = zone.ok ? zone.distanceKm : zone.distanceKm ?? null
  }
  if (Math.round(fee * 100) !== Math.round(currentFee * 100)) {
    const settled = Boolean(order.paid_at) || order.items.some((item) => (item.receipted ?? 0) > 0)
    if (settled) return fail('Zamówienie jest już rozliczone – zmiana zmieniłaby opłatę za dostawę. Zostaw typ albo zrób zwrot i nowe zamówienie.', 409)
    fields.delivery_fee = fee
  }

  if (source === 'own' && details.wantInvoice !== undefined) {
    const hasReceipt = order.items.some((item) => (item.receipted ?? 0) > 0)
    const hasInvoice = Boolean(order.ksef_invoice_number)
    if (!hasReceipt && !hasInvoice) {
      if (details.wantInvoice === true) {
        const nip = normalizeNip(typeof details.buyerNip === 'string' ? details.buyerNip : '')
        const name = typeof details.buyerName === 'string' ? details.buyerName.trim().slice(0, 200) : ''
        if (!isValidPolishNip(nip)) return fail('Podaj poprawny 10-cyfrowy NIP firmy do faktury KSeF.')
        if (name.length < 2) return fail('Podaj nazwę firmy do faktury KSeF.')
        fields.buyer_invoice_requested = true
        fields.buyer_nip = nip
        fields.buyer_name = name
      } else {
        fields.buyer_invoice_requested = false
        fields.buyer_nip = null
        fields.buyer_name = null
      }
    }
  }

  return { ok: true, value: { fields } }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return json('Zaloguj się ponownie.', 401)
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
  if (!EDIT_ROLES.includes(profile?.role ?? '')) return json('Pozycje zmienia bar.', 403)

  const body = (await request.json().catch(() => null)) as { changes?: Change[]; lines?: unknown[]; packaging?: unknown; details?: Details; adjustment?: unknown; code?: unknown; clubPhone?: unknown } | null
  const newCode = normalizeWorkshopCode(body?.code)
  const clubPhone = typeof body?.clubPhone === 'string' && body.clubPhone.trim() ? normalizePhone(body.clubPhone) : null
  if (clubPhone && !isValidPhone(clubPhone)) return json('Numer Yummy Club musi mieć 9 cyfr.', 400)
  const changes = Array.isArray(body?.changes) ? body.changes : []
  const lines = Array.isArray(body?.lines) ? body.lines : []
  const addedPackaging = parsePackaging(body?.packaging ?? {})
  if (!addedPackaging) return json('Nieprawidłowe opakowania.', 400)
  if (changes.length > 100) return json('Za dużo zmian naraz.', 400)
  const adjustment = body?.adjustment === undefined ? null : parseAdjustment(body.adjustment)
  if (adjustment === false) return json(`Kwota korekty musi wynosić od 0,01 do ${MAX_ADJUSTMENT} zł.`, 400)
  const details = body?.details && typeof body.details === 'object' ? body.details : null
  const pricingAdded = Boolean(newCode || clubPhone)
  const itemsChanged = changes.length > 0 || lines.length > 0 || packagingCount(addedPackaging) > 0 || Boolean(adjustment) || pricingAdded
  if (!itemsChanged && !details) return json('Brak zmian do zapisania.', 400)

  const admin = createAdminClient()
  const { data: order, error } = await admin.from('orders').select('id, status, items, discount, delivery_fee, total, type, source, note, customer, phone, address, scheduled_for, eta, paid_at, customer_id, buyer_nip, buyer_name, buyer_invoice_requested, ksef_invoice_number').eq('id', id).maybeSingle()
  if (error || !order) return json('Zamówienie nie istnieje.', 404)
  if (!ACTIVE.includes(order.status)) return json('Wydanego zamówienia nie można już zmieniać – możesz zrobić zwrot.', 409)

  // A code or Yummy Club account can still be added to an own order, as long as nothing was paid or receipted yet.
  let clubMember: { id: string; full_name: string | null; status_points: number | null } | null = null
  if (pricingAdded) {
    if (resolveOrderSource(order.source, order.note).source !== 'own') return json('Kody i Yummy Club działają tylko dla zamówień własnych.', 400)
    const alreadySettled = Boolean(order.paid_at) || (order.items as StoredItem[]).some((item) => (item.receipted ?? 0) > 0)
    if (alreadySettled) return json('Zamówienie jest już rozliczone – kodu ani Yummy Club nie można dodać. Zrób zwrot i nowe zamówienie.', 409)
    if (newCode && /(?:^| · )Kod [^:]+:/.test(order.note ?? '')) return json('Do tego zamówienia dodano już kod rabatowy.', 409)
    if (clubPhone) {
      if (order.customer_id) return json('Zamówienie ma już przypięte konto Yummy Club.', 409)
      const { data } = await admin.from('profiles').select('id, full_name, status_points').eq('phone', clubPhone).eq('role', 'klient').maybeSingle()
      if (!data) return json('Nie znaleziono konta Yummy Club z tym numerem.', 404)
      clubMember = data
    }
  }

  const detailsUpdate = details ? await resolveDetails(order as OrderRow, details) : null
  if (detailsUpdate && !detailsUpdate.ok) return json(detailsUpdate.error, detailsUpdate.status)
  if (!itemsChanged) {
    const { fields } = detailsUpdate!.value
    if ('delivery_fee' in fields) fields.total = Math.round((Number(order.total ?? 0) - Number(order.delivery_fee ?? 0) + Number(fields.delivery_fee)) * 100) / 100
    const { data: saved, error: saveError } = await admin.from('orders').update(fields).eq('id', id).in('status', ACTIVE).select('id')
    if (saveError || !saved?.length) return json('Nie udało się zapisać zmian.', 409)
    return NextResponse.json({ ok: true })
  }

  const items: StoredItem[] = (order.items as StoredItem[]).map((item) => ({ ...item }))
  const seen = new Set<number>()
  for (const change of changes) {
    const index = change.index
    if (!Number.isInteger(index) || seen.has(index as number)) return json('Nieprawidłowa zmiana pozycji.', 400)
    seen.add(index as number)
    const item = items[index as number]
    if (!item || item.cancelled) return json('Pozycja nie istnieje lub została już anulowana.', 409)
    const receipted = item.receipted ?? 0

    if (change.cancelled === true) {
      if (receipted > 0) return json(`„${item.name}” jest już na paragonie – zamiast usuwać zrób zwrot.`, 409)
      delete item.problem
      item.cancelled = true
      continue
    }

    const quantity = change.quantity
    if (!Number.isInteger(quantity) || (quantity as number) < 1 || (quantity as number) > MAX_ITEM_QUANTITY) return json(`Ilość musi wynosić od 1 do ${MAX_ITEM_QUANTITY}.`, 400)
    if ((quantity as number) < receipted) return json(`„${item.name}”: na paragonie jest już ${receipted} szt.`, 409)
    const options = typeof change.options === 'string' ? change.options.trim().slice(0, 200) : (item.options ?? '')
    if (receipted > 0 && options !== (item.options ?? '')) return json(`„${item.name}” jest już na paragonie – opisu nie można zmienić.`, 409)

    // Packaging and surcharges are never prepared by a station – they stay ready whatever the quantity.
    if (item.packaging || item.surcharge) item.done = true
    else if ((quantity as number) > item.quantity) item.done = false
    item.quantity = quantity as number
    if (options) item.options = options
    else delete item.options
  }

  const priced = await priceOrderLines(admin, lines)
  if (!priced.ok) return json(priced.error, priced.status)
  for (const entry of priced.value.items) items.push({ id: crypto.randomUUID(), ...entry, done: false, added: true })
  const settings = packagingCount(addedPackaging) ? await loadRestaurantSettings(admin) : null
  for (const entry of packagingItems(addedPackaging, settings?.packagingPrices, settings?.packagingVat)) {
    const existing = items.find((item) => item.packaging === entry.packaging && !item.cancelled)
    if (existing) {
      existing.quantity = Math.min(existing.quantity + entry.quantity, MAX_ITEM_QUANTITY)
      existing.done = true
    } else items.push({ id: crypto.randomUUID(), ...entry })
  }
  if (adjustment?.kind === 'surcharge') {
    items.push({ id: crypto.randomUUID(), quantity: 1, name: adjustment.reason ? `Dopłata: ${adjustment.reason}` : 'Dopłata', unitPrice: adjustment.amount, station: 'cashier', done: true, added: true, surcharge: true, vat: FOOD_VAT })
  }

  let claim: WorkshopCodeClaim | null = null
  if (newCode) {
    try {
      claim = await claimWorkshopCode(admin, newCode, Boolean(clubMember || order.customer_id), { allowEmployee: true })
    } catch (claimError) {
      return json(claimError instanceof WorkshopCodeError ? claimError.message : 'Nie udało się sprawdzić kodu.', 409)
    }
    const priceCode = Boolean(claim.code.discountType && claim.code.discountValue) || hasDeal(claim.code)
    if (priceCode && order.customer_id && (order.note ?? '').includes('Rabat statusowy')) {
      await claim.release()
      return json('Rabat statusowy Yummy Club nie łączy się z kodem procentowym ani kwotowym.', 409)
    }
    const gifts = freeCouponItems(claim.code.items)
    if (gifts.length) {
      const stationFor = await loadStationResolver(admin)
      for (const gift of gifts) items.push({ id: crypto.randomUUID(), quantity: gift.quantity, name: gift.name, unitPrice: 0, station: stationFor(gift.name), done: false, added: true })
    }
  }
  const fail409 = async (message: string, status = 409) => {
    await claim?.release()
    return json(message, status)
  }

  const live = items.filter((item) => !item.cancelled)
  if (!live.length) return fail409('Zamówienie musi mieć przynajmniej jedną pozycję – anuluj całe zamówienie.', 400)
  const priceable = live.every((item) => typeof item.unitPrice === 'number')
  const subtotal = priceable ? Math.round(live.reduce((sum, item) => sum + item.unitPrice! * (item.quantity - (item.refunded ?? 0)), 0) * 100) / 100 : null
  const detailFields = detailsUpdate?.ok ? detailsUpdate.value.fields : {}
  const deliveryFee = 'delivery_fee' in detailFields ? Number(detailFields.delivery_fee) : Number(order.delivery_fee ?? 0)
  const update: Record<string, unknown> = { ...detailFields, items }
  let discount = Number(order.discount ?? 0)
  const orderSource = resolveOrderSource(order.source, order.note).source
  const settled = Boolean(order.paid_at) || (order.items as StoredItem[]).some((item) => (item.receipted ?? 0) > 0)
  if (subtotal !== null && !settled && (orderSource === 'own' || orderSource === 'kiosk')) {
    const nextType = (detailFields.type as OrderType | undefined) ?? order.type
    const promotion = await promotionDeltaForEdit(admin, { before: order.items as StoredItem[], after: items, delivery: nextType === 'Dostawa', member: Boolean(order.customer_id), note: order.note })
    if (promotion.delta !== 0) {
      discount = Math.min(subtotal, Math.max(0, Math.round((discount + promotion.delta) * 100) / 100))
      update.discount = discount
      update.note = promotion.note
    }
  }
  let codeSkipped = false
  let employeeDiscountId: string | undefined
  if (pricingAdded) {
    if (subtotal === null) return fail409('Część pozycji nie ma ceny – kodu ani Yummy Club nie można przeliczyć.')
    const food = live.filter((item) => !item.packaging && !item.surcharge)
    const productsValue = Math.round(food.reduce((sum, item) => sum + item.unitPrice! * (item.quantity - (item.refunded ?? 0)), 0) * 100) / 100
    const productIds = [...new Set(food.flatMap((item) => item.productId ? [item.productId] : []))]
    const { data: categories } = productIds.length ? await admin.from('products').select('id, category').in('id', productIds) : { data: [] }
    const categoryOf = new Map((categories ?? []).map((row) => [row.id as string, row.category as string | null]))
    const dealLines: DealLine[] = food.filter((item) => item.productId && item.unitPrice! > 0).map((item) => ({ productId: item.productId, category: categoryOf.get(item.productId!) ?? null, amount: item.unitPrice! * (item.quantity - (item.refunded ?? 0)), quantity: item.quantity - (item.refunded ?? 0) }))
    const memberTier = clubMember ? getTier(clubMember.status_points ?? 0, await loadTiers(admin)) : null
    const pricing = clubPricing({ productsValue, promotionDiscount: Math.min(discount, productsValue), code: claim?.code ?? null, tierPercent: memberTier?.percent ?? 0, lines: dealLines })
    if (pricing.codeSkipped) {
      await claim?.release()
      claim = null
      codeSkipped = true
    }
    discount = Math.min(subtotal, pricing.discount)
    update.discount = discount
    const applied = claim?.code ?? null
    const baseNote = (update.note as string | null | undefined) ?? order.note
    const tierNote = pricing.tierAmount > 0 && memberTier ? `Rabat statusowy ${memberTier.name} -${memberTier.percent}%` : null
    update.note = [baseNote, applied && `Kod ${applied.code}: ${applied.reward.replaceAll(' · ', ', ')}`, tierNote].filter(Boolean).join(' · ') || null
    const customerId = clubMember?.id ?? applied?.customerId ?? null
    if (customerId && !order.customer_id) {
      update.customer_id = customerId
      if (memberTier) update.customer_tier = memberTier.name
      update.club_savings = discount
      const name = applied?.customer || clubMember?.full_name
      if (name && DEFAULT_NAMES.includes(order.customer) && !('customer' in update)) update.customer = name
    }
    employeeDiscountId = claim?.employeeDiscountId
  }
  if (adjustment?.kind === 'discount') {
    if (subtotal === null) return fail409('Nie można obniżyć ceny – część pozycji nie ma ceny.')
    if (order.items.some((item: StoredItem) => (item.receipted ?? 0) > 0)) return fail409('Paragon jest już wydrukowany – obniżki nie można dodać. Zrób zwrot części pozycji.')
    if (Math.round((discount + adjustment.amount) * 100) > Math.round(subtotal * 100)) return fail409('Obniżka nie może być większa niż wartość pozycji.', 400)
    discount = Math.round((discount + adjustment.amount) * 100) / 100
    update.discount = discount
  }
  if (subtotal !== null) {
    update.subtotal = subtotal
    update.total = Math.round((Math.max(subtotal - discount, 0) + deliveryFee) * 100) / 100
  } else if ('delivery_fee' in detailFields) {
    update.total = Math.round((Number(order.total ?? 0) - Number(order.delivery_fee ?? 0) + deliveryFee) * 100) / 100
  }

  // Only write if nobody changed the items meanwhile (e.g. kitchen ticking items or a receipt being printed).
  const { data: saved, error: saveError } = await admin.from('orders').update(update).eq('id', id).in('status', ACTIVE).eq('items', JSON.stringify(order.items)).select('id')
  if (saveError) return fail409(saveError.message.includes('paragon') ? saveError.message : 'Nie udało się zapisać zmian.')
  if (!saved?.length) return fail409('Zamówienie zmieniło się w międzyczasie – otwórz edycję ponownie.')
  if (employeeDiscountId) after(() => markEmployeeDiscountUsed(admin, employeeDiscountId))
  return NextResponse.json({ ok: true, codeSkipped })
}

const DELETE_ROLES = ['admin', 'szef']
const FINISHED = ['handed_off', 'cancelled']

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json('Nieprawidłowe zamówienie.', 400)
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return json('Zaloguj się ponownie.', 401)
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
  if (!DELETE_ROLES.includes(profile?.role ?? '')) return json('Tylko szef lub administrator może usuwać zamówienia.', 403)

  const admin = createAdminClient()
  const { data: order } = await admin.from('orders').select('status, created_at').eq('id', id).maybeSingle()
  if (!order) return json('Nie znaleziono zamówienia.', 404)
  if (!FINISHED.includes(order.status)) return json('Usunąć można tylko zakończone zamówienie z historii.', 409)

  const { error } = await admin.from('orders').delete().eq('id', id)
  if (error) return json('Nie udało się usunąć zamówienia.', 503)
  const reportUpdated = await recomputeFinalizedReport(admin, order.created_at)
  return NextResponse.json({ deleted: true, reportUpdated })
}
