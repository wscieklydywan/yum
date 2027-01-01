import { after, NextResponse } from 'next/server'
import { ensureBusinessDay } from "@/lib/business-day-server"
import { newOrderPush, sendStationPush } from '@/lib/push'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { sanitizeUtm } from '@/lib/utm'
import { loadCatalog } from '@/lib/menu-catalog'
import { vatOf } from '@/lib/workshop-order-lines'
import type { VatLetter } from '@/lib/vat'
import { autoPackaging, packagingItems, packagingTotal, type PackagingKind } from '@/lib/packaging'
import { loadStationResolver } from '@/lib/order-stations'
import { checkDeliveryZone } from '@/lib/delivery-zone'
import { loadRestaurantStatus } from '@/lib/restaurant-state'
import { applyFreeDelivery } from '@/lib/order-settings'
import { isWithinHours, paymentMethodEnabled, stationLabel, stationOpen } from '@/lib/restaurant-status'
import { hasConfigurator, parseSelection, resolveSelection } from '@/lib/menu-config'
import { buildMenuProductOrderItems, expandBoxOrderItems, resolveBoxPackage } from '@/lib/box-items'
import { isNextOrder, onlineChannel, promotionDiscount, promotionNote, promotionsFor, type PromotionLine } from '@/lib/promotions'
import { recordOrderCouponGrants } from '@/lib/order-coupons-server'
import { loadActivePromotions } from '@/lib/promotions-server'
import { GUEST_CHECKOUT_CODE, GUEST_PROMO_CODE, checkoutCodeError, describeCodeBenefit, freeCouponItems, type CheckoutCode } from '@/lib/checkout-codes'
import { EmployeeDiscountError, assertOnlineUse, findEmployeeDiscount, markEmployeeDiscountUsed } from '@/lib/employee-discounts-server'
import { clubPricing } from '@/lib/club-pricing'
import { freeChoiceOptions } from '@/lib/coupon-choices'
import { getTier } from '@/lib/loyalty'
import { loadTiers } from '@/lib/club-tiers-server'
import { loadPointsPayment } from '@/lib/points-payment-server'
import { MAX_POINTS_PER_ORDER, maxUsablePoints, pointsDiscountValue, starsLabel } from '@/lib/points-payment'
import { normalizeOrderType } from '@/lib/order-type'
import { createGuestOrderToken } from '@/lib/guest-order-token'
import { isValidPolishNip, normalizeNip } from '@/lib/ksef-types'

const MAX_QUANTITY = 20
const formatPrice = (value: number) => `${value.toFixed(2).replace('.', ',')} zł`
const ORDER_TYPES = ['Dostawa', 'Odbiór osobisty', 'Na miejscu'] as const

type SubmittedLine = { productId: string; quantity: number; details: string[]; selection?: unknown }
type ProductOption = { id: string; label: string; price: number }

const normalizeName = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pl-PL')
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function findByRequestId(admin: ReturnType<typeof createAdminClient>, clientRequestId: string) {
  const { data, error } = await admin.from('orders').select('number').eq('client_request_id', clientRequestId).maybeSingle<{ number: number }>()
  return error ? null : data
}

export async function POST(request: Request) {
  let body: {
    customer?: string
    phone?: string
    address?: string
    city?: string
    type?: string
    promoCode?: string
    promoChoices?: Record<string, unknown>
    scheduledFor?: string | null
    asap?: boolean
    source?: string
    paymentMethod?: string
    customerNote?: string | null
    lines?: SubmittedLine[]
    clientRequestId?: string
    usePoints?: number
    utm?: unknown
    wantInvoice?: boolean
    buyerNip?: string | null
    buyerName?: string | null
  }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Nieprawidłowe dane zamówienia.' }, { status: 400 })
  }

  // A retry after a dropped connection carries the same id, so it returns the order that was already saved.
  const clientRequestId = typeof body.clientRequestId === 'string' && UUID_PATTERN.test(body.clientRequestId) ? body.clientRequestId : null
  if (clientRequestId) {
    const existing = await findByRequestId(createAdminClient(), clientRequestId)
    if (existing) return NextResponse.json({ orderNumber: existing.number, duplicate: true }, { status: 200 })
  }

  const customer = body.customer?.trim().slice(0, 120) ?? ''
  const phone = body.phone?.trim().slice(0, 30) ?? ''
  const type = normalizeOrderType(body.type)
  const lines = body.lines
  if (customer.length < 2 || !/^[0-9 +()-]{9,20}$/.test(phone) || !ORDER_TYPES.includes(type as (typeof ORDER_TYPES)[number])) {
    return NextResponse.json({ error: 'Sprawdź imię, telefon i sposób odbioru.' }, { status: 400 })
  }
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > 30) {
    return NextResponse.json({ error: 'Koszyk jest pusty lub zawiera zbyt wiele pozycji.' }, { status: 400 })
  }
  const preferredPayment = type === 'Dostawa' ? body.paymentMethod : null
  if (type === 'Dostawa' && preferredPayment !== 'cash' && preferredPayment !== 'card') {
    return NextResponse.json({ error: 'Wybierz formę płatności.' }, { status: 400 })
  }
  if (type === 'Dostawa' && (!body.address?.trim() || !body.city?.trim())) {
    return NextResponse.json({ error: 'Podaj adres dostawy.' }, { status: 400 })
  }
  const wantInvoice = body.wantInvoice === true
  const buyerNip = wantInvoice ? normalizeNip(typeof body.buyerNip === 'string' ? body.buyerNip : '') : ''
  const buyerName = wantInvoice && typeof body.buyerName === 'string' ? body.buyerName.trim().slice(0, 200) : ''
  if (wantInvoice) {
    if (!isValidPolishNip(buyerNip)) {
      return NextResponse.json({ error: 'Podaj poprawny 10-cyfrowy NIP firmy do faktury KSeF.' }, { status: 400 })
    }
    if (buyerName.length < 2) {
      return NextResponse.json({ error: 'Podaj nazwę firmy do faktury KSeF.' }, { status: 400 })
    }
  }
  const asap = body.asap === true && !body.scheduledFor
  if (!asap && !body.scheduledFor) return NextResponse.json({ error: 'Wybierz godzinę zamówienia.' }, { status: 400 })
  const scheduled = asap ? Date.now() : typeof body.scheduledFor === 'string' ? Date.parse(body.scheduledFor) : NaN
  if (!asap && (!Number.isFinite(scheduled) || scheduled < Date.now() + 10 * 60_000 || scheduled > Date.now() + 3 * 86_400_000)) {
    return NextResponse.json({ error: 'Wybrana godzina jest niedostępna. Wybierz inną.' }, { status: 400 })
  }
  const scheduledFor: string | null = asap ? null : new Date(scheduled).toISOString()
  const source = body.source === 'app' ? 'app' : 'yummy'
  const scheduledLabel = scheduledFor && new Date(scheduledFor).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', ...(new Date(scheduledFor).toDateString() !== new Date().toDateString() ? { day: 'numeric', month: 'numeric' } : {}) })
  const quantities = new Map<string, number>()
  for (const line of lines) {
    if (typeof line?.productId !== 'string' || !Array.isArray(line.details) || line.details.length > 12 || !Number.isInteger(line.quantity) || line.quantity < 1) {
      return NextResponse.json({ error: 'Nieprawidłowa pozycja w koszyku.' }, { status: 400 })
    }
    const totalQuantity = (quantities.get(line.productId) ?? 0) + line.quantity
    if (totalQuantity > MAX_QUANTITY) return NextResponse.json({ error: 'Limit jednej pozycji to 20 sztuk.' }, { status: 400 })
    quantities.set(line.productId, totalQuantity)
  }

  const admin = createAdminClient()

  await ensureBusinessDay(admin)
  const status = await loadRestaurantStatus(admin)
  if (!status) return NextResponse.json({ error: 'Nie udało się sprawdzić, czy lokal przyjmuje zamówienia.' }, { status: 503 })
  if (status.preorderReason) return NextResponse.json({ error: status.preorderReason }, { status: 423 })
  if (asap && !status.acceptingOrders) return NextResponse.json({ error: status.reason ?? 'Teraz nie przyjmujemy zamówień. Wybierz godzinę.' }, { status: 423 })
  const slot = new Date(scheduled)
  const slotOpen = !status.autoHours
    || isWithinHours(status.openingHours, slot, status.closeBeforeMinutes)
    || (status.overrideActive && !!status.orderingOverrideUntil && slot.getTime() <= Date.parse(status.orderingOverrideUntil))
  if (!slotOpen) return NextResponse.json({ error: 'Wybrana godzina jest poza godzinami otwarcia. Wybierz inną.' }, { status: 400 })
  if ((preferredPayment === 'cash' || preferredPayment === 'card') && !paymentMethodEnabled(status, preferredPayment)) {
    return NextResponse.json({ error: preferredPayment === 'card' ? 'Płatność kartą i BLIK jest chwilowo niedostępna. Wybierz gotówkę.' : 'Płatność gotówką jest chwilowo niedostępna. Wybierz kartę lub BLIK.', code: 'PAYMENT_DISABLED' }, { status: 409 })
  }

  let deliveryFee = 0
  let distanceKm: number | null = null
  if (type === 'Dostawa') {
    const zone = await checkDeliveryZone(body.address!, body.city!, status.deliveryZones)
    if (!zone.ok) return NextResponse.json({ error: zone.message }, { status: zone.reason === 'unavailable' ? 503 : 422 })
    deliveryFee = zone.fee
    distanceKm = zone.distanceKm
  }

  const products = await loadCatalog(admin, [...quantities.keys()])
  if (!products || products.length !== quantities.size) {
    return NextResponse.json({ error: 'Niektóre dania są już niedostępne.' }, { status: 409 })
  }

  const stationFor = await loadStationResolver(admin)

  let subtotal = 0
  const promoLines: PromotionLine[] = []
  const items: { productId?: string; quantity: number; name: string; options?: string; unitPrice: number; station?: 'kitchen' | 'cashier'; done?: boolean; packaging?: PackagingKind; vat?: VatLetter; set?: string; setTitle?: string; label?: string }[] = []
  for (const line of lines) {
    const product = products.find((entry) => entry.id === line.productId)
    if (!product?.available) return NextResponse.json({ error: 'Niektóre dania są już niedostępne.' }, { status: 409 })

    if (hasConfigurator(product)) {
      const selection = parseSelection(line.selection)
      if (!selection) return NextResponse.json({ error: 'Nieprawidłowe opcje produktu.' }, { status: 400 })
      const resolved = resolveSelection(product, selection)
      if (!resolved.ok) return NextResponse.json({ error: resolved.error }, { status: 409 })
      subtotal += resolved.unitPrice * line.quantity
      promoLines.push({ productId: product.id, category: product.category, amount: resolved.unitPrice * line.quantity, quantity: line.quantity })
      items.push(...buildMenuProductOrderItems({ product, resolved, quantity: line.quantity, startIndex: items.length }))
      continue
    }

    const sizes: ProductOption[] = product.sizes ?? []
    const extras: ProductOption[] = product.extras ?? []
    let unitPrice = Number(product.price)
    const selected: string[] = []
    for (const [index, detail] of line.details.entries()) {
      if (typeof detail !== 'string' || detail.length > 100) return NextResponse.json({ error: 'Nieprawidłowe opcje produktu.' }, { status: 400 })
      if (index === 0 && (sizes.length > 0 || product.variantLabel)) {
        const size = sizes.find((option) => option.label === detail)
        if (size) {
          unitPrice += Number(size.price)
          selected.push(size.label)
        } else if (detail === product.variantLabel) {
          selected.push(product.variantLabel)
        } else if (sizes.length > 0) {
          return NextResponse.json({ error: 'Wybrany rozmiar nie jest dostępny.' }, { status: 409 })
        }
        continue
      }
      const label = detail.startsWith('+ ') ? detail.slice(2) : detail
      const extra = extras.find((option) => option.label.toLocaleLowerCase('pl-PL') === label.toLocaleLowerCase('pl-PL'))
      if (!extra || selected.includes(extra.label)) return NextResponse.json({ error: 'Wybrany dodatek nie jest dostępny.' }, { status: 409 })
      unitPrice += Number(extra.price)
      selected.push(extra.label)
    }
    subtotal += unitPrice * line.quantity
    promoLines.push({ productId: product.id, category: product.category, amount: unitPrice * line.quantity, quantity: line.quantity })
    const boxPkg = resolveBoxPackage({ productId: product.id, category: product.category, productName: product.name, variantName: selected[0], price: unitPrice })
    if (boxPkg) {
      items.push(...expandBoxOrderItems({
        pkg: boxPkg,
        productId: product.id,
        quantity: line.quantity,
        mainName: product.name,
        setTitle: selected[0] ?? product.name,
        ...(selected.length ? { options: selected.join(', ') } : {}),
        unitPrice: Math.round(unitPrice * 100) / 100,
        station: product.station,
        ...vatOf(product),
        setKey: `z${items.length}`,
      }))
    } else {
      items.push({ productId: product.id, quantity: line.quantity, name: product.name, unitPrice: Math.round(unitPrice * 100) / 100, station: product.station, ...vatOf(product), ...(selected.length ? { options: selected.join(', ') } : {}) })
    }
  }

  const productsValue = Math.round(subtotal * 100) / 100
  if (type === 'Dostawa' && productsValue < status.minOrderOnline) {
    return NextResponse.json({ error: `Minimalna wartość zamówienia z dostawą to ${formatPrice(status.minOrderOnline)}. Brakuje ${formatPrice(status.minOrderOnline - productsValue)} albo wybierz odbiór osobisty.` }, { status: 422 })
  }

  deliveryFee = applyFreeDelivery(deliveryFee, productsValue, status.freeDeliveryFrom)

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const submittedCode = typeof body.promoCode === 'string' ? body.promoCode.trim().toUpperCase().slice(0, 24) : ''
  let appliedCode: CheckoutCode | null = null
  let claim: unknown = null
  let employeeDiscountId: string | null = null
  if (submittedCode === GUEST_PROMO_CODE) {
    appliedCode = GUEST_CHECKOUT_CODE
  } else if (submittedCode && user) {
    try {
      const employee = await findEmployeeDiscount(admin, submittedCode)
      if (employee) {
        assertOnlineUse(employee, user.id)
        appliedCode = employee.code
        employeeDiscountId = employee.id
      }
    } catch (cause) {
      if (cause instanceof EmployeeDiscountError) return NextResponse.json({ error: cause.message }, { status: 409 })
      return NextResponse.json({ error: checkoutCodeError(undefined) }, { status: 503 })
    }
  }
  if (submittedCode && submittedCode !== GUEST_PROMO_CODE && !employeeDiscountId) {
    const { data, error: claimError } = user
      ? await supabase.rpc('checkout_claim_code', { p_code: submittedCode })
      : await admin.rpc('checkout_claim_code_guest', { p_code: submittedCode })
    if (claimError || !data) return NextResponse.json({ error: checkoutCodeError(claimError?.message) }, { status: claimError?.message === 'not_authenticated' ? 401 : 409 })
    claim = data
    appliedCode = data as CheckoutCode
    const freeItems = freeCouponItems(appliedCode.items)
    const choices = body.promoChoices && typeof body.promoChoices === 'object' ? body.promoChoices : {}
    const wantsChoice = freeItems.some((item, index) => item.choice && typeof choices[index] === 'string' && choices[index] !== item.product_id)
    const fullCatalog = wantsChoice ? (await loadCatalog(admin)) ?? [] : []
    for (const [index, item] of freeItems.entries()) {
      const quantity = Math.min(Math.max(Number(item.quantity) || 1, 1), MAX_QUANTITY)
      const picked = typeof choices[index] === 'string' ? freeChoiceOptions(item, fullCatalog).find((product) => product.id === choices[index]) : undefined
      const name = String(picked?.name ?? item.name).slice(0, 120)
      items.push({ quantity, name, options: `Gratis · kod ${appliedCode.code}`, unitPrice: 0, station: picked?.station ?? stationFor(name), ...(picked ? { productId: picked.id } : {}) })
    }
  }

  const blocked = items.find((item) => !stationOpen(status, item.station ?? 'kitchen'))
  if (blocked) {
    if (claim) await admin.rpc('checkout_release_code', { p_claim: claim })
    const station = blocked.station ?? 'kitchen'
    return NextResponse.json({ error: `${stationLabel(station)} jest chwilowo wyłączon${station === 'kitchen' ? 'a' : 'y'} – „${blocked.name}” nie jest teraz dostępne.` }, { status: 409 })
  }

  const activePromotions = promotionsFor(await loadActivePromotions(admin), Boolean(user))
  const channel = onlineChannel(type !== 'Dostawa')
  const previousOrders = activePromotions.some(isNextOrder)
    ? await admin.rpc('count_previous_site_orders', { p_customer: user?.id ?? null, p_phone: phone }).then(({ data, error }) => (error ? null : Number(data)))
    : null
  const promotion = promotionDiscount(promoLines, activePromotions, channel, new Date(), previousOrders)
  const member = user ? (await admin.from('profiles').select('role, status_points').eq('id', user.id).maybeSingle()).data : null
  const memberTier = member?.role === 'klient' ? getTier(member.status_points ?? 0, await loadTiers(admin)) : null
  const pricing = clubPricing({ productsValue: subtotal, promotionDiscount: promotion.discount, regularValue: promotion.regularValue, code: appliedCode, tierPercent: memberTier?.percent ?? 0, lines: promoLines })
  if (pricing.codeSkipped) {
    if (claim) await admin.rpc('checkout_release_code', { p_claim: claim })
    claim = null
    appliedCode = null
    employeeDiscountId = null
  }
  const discount = pricing.discount
  const codeLabel = appliedCode?.kind === 'coupon' ? 'Kupon Yummy Club' : appliedCode?.kind === 'employee' ? appliedCode.reward : 'Kod promocyjny'
  const codeNote = appliedCode && appliedCode.kind !== 'guest' ? `${codeLabel} ${appliedCode.code}: ${describeCodeBenefit(appliedCode).replace(/·/g, ',')}` : null
  const tierNote = pricing.tierAmount > 0 && memberTier ? `Rabat statusowy ${memberTier.name} -${memberTier.percent}%` : null
  // Notes are joined with ' · ' and split again by the kitchen filter, so strip that separator from customer text.
  const customerNote = typeof body.customerNote === 'string'
    ? body.customerNote.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/·/g, ',').replace(/\s+/g, ' ').trim().slice(0, 300)
    : ''
  const note = [customerNote ? `Uwagi: ${customerNote}` : null, promotion.applied.length ? promotionNote(promotion.applied) : null, codeNote, tierNote].filter(Boolean).join(' · ') || null
  const packaging = autoPackaging(lines.map((line) => ({ product: products.find((entry) => entry.id === line.productId)!, quantity: line.quantity })), type!)
  items.push(...packagingItems(packaging, status.packagingPrices, status.packagingVat))
  subtotal = Math.round((subtotal + packagingTotal(packaging, status.packagingPrices)) * 100) / 100

  // Stars are taken before the insert (row-locked in the database) and given back if the order cannot be saved.
  const requestedPoints = Number.isInteger(body.usePoints) && Number(body.usePoints) > 0 ? Math.min(Number(body.usePoints), MAX_POINTS_PER_ORDER) : 0
  let pointsUsed = 0
  let pointsDiscount = 0
  let pointsEarnRest = true
  if (requestedPoints > 0) {
    const releaseCode = async () => { if (claim) await admin.rpc('checkout_release_code', { p_claim: claim }) }
    if (!user) {
      await releaseCode()
      return NextResponse.json({ error: 'Zaloguj się do Yummy Club, aby płacić Stars.' }, { status: 401 })
    }
    const pointsSettings = await loadPointsPayment(admin)
    if (!pointsSettings?.enabled) {
      await releaseCode()
      return NextResponse.json({ error: 'Płacenie Stars jest teraz wyłączone. Usuń Stars z koszyka i spróbuj ponownie.', code: 'POINTS_DISABLED' }, { status: 409 })
    }
    pointsEarnRest = pointsSettings.earnsRest
    pointsUsed = Math.min(requestedPoints, maxUsablePoints(subtotal - discount, pointsSettings))
    if (pointsUsed > 0) {
      const { error: pointsError } = await admin.rpc('spend_order_points', { p_user: user.id, p_points: pointsUsed, p_note: 'Płatność za zamówienie online' })
      if (pointsError) {
        await releaseCode()
        const notEnough = pointsError.message?.includes('not_enough_points')
        return NextResponse.json({ error: notEnough ? 'Masz za mało Stars. Zmień liczbę Stars w koszyku.' : 'Nie udało się użyć Stars. Spróbuj ponownie.', code: 'POINTS_FAILED' }, { status: 409 })
      }
      pointsDiscount = pointsDiscountValue(pointsUsed, pointsSettings)
    }
  }
  const returnPoints = async (reason: string) => {
    if (user && pointsUsed > 0) await admin.rpc('return_order_points', { p_user: user.id, p_points: pointsUsed, p_note: reason })
  }
  const orderNote = note
  const orderDiscount = Math.round(Math.min(subtotal, discount + pointsDiscount) * 100) / 100

  const { data: order, error } = await admin.from('orders').insert({
    type,
    customer,
    phone,
    address: type === 'Dostawa' ? `${body.address!.trim().slice(0, 180)}, ${body.city!.trim().slice(0, 100)}` : null,
    items,
    note: orderNote,
    eta: scheduledLabel ? `Na ${scheduledLabel}` : type === 'Dostawa' ? '30–45 min' : type === 'Na miejscu' ? 'Na miejscu' : '15 min',
    scheduled_for: scheduledFor,
    source,
    preferred_payment: preferredPayment,
    ...(wantInvoice ? { buyer_invoice_requested: true, buyer_nip: buyerNip, buyer_name: buyerName } : {}),
    subtotal,
    discount: orderDiscount,
    delivery_fee: deliveryFee,
    distance_km: distanceKm,
    total: Math.round((subtotal - orderDiscount + deliveryFee) * 100) / 100,
    customer_id: user?.id ?? null,
    customer_tier: memberTier?.name ?? null,
    club_savings: memberTier ? discount : 0,
    points_used: pointsUsed,
    points_discount: pointsDiscount,
    points_earn_rest: pointsEarnRest,
    discount_breakdown: [
      ...promotion.applied.map((entry) => ({ kind: 'promotion', label: entry.promotion.title, amount: entry.amount, promotionId: entry.promotion.id })),
      ...(pricing.codeAmount > 0 && appliedCode ? [{ kind: appliedCode.kind === 'coupon' ? 'coupon' : appliedCode.kind === 'employee' ? 'employee' : 'code', label: appliedCode.code, amount: pricing.codeAmount }] : []),
      ...(pricing.tierAmount > 0 && memberTier ? [{ kind: 'tier', label: `${memberTier.name} -${memberTier.percent}%`, amount: pricing.tierAmount }] : []),
      ...(pointsDiscount > 0 ? [{ kind: 'points', label: `${pointsUsed} ${starsLabel(pointsUsed)}`, amount: pointsDiscount }] : []),
    ].filter((entry) => entry.amount > 0),
    ...(clientRequestId ? { client_request_id: clientRequestId } : {}),
    ...sanitizeUtm(body.utm),
  }).select('id, number').single()

  if ((error || !order) && claim) await admin.rpc('checkout_release_code', { p_claim: claim })
  if (error || !order) await returnPoints('Zwrot Stars – zamówienie nie zostało zapisane')
  // Two retries racing past the first check: the unique index lets only one insert through.
  if (error?.code === '23505' && clientRequestId) {
    const existing = await findByRequestId(admin, clientRequestId)
    if (existing) return NextResponse.json({ orderNumber: existing.number, duplicate: true }, { status: 200 })
  }
  if (error || !order) return NextResponse.json({ error: 'Nie udało się zapisać zamówienia. Spróbuj ponownie.' }, { status: 503 })
  const orderAmountNetOfDelivery = Math.max(0, Math.round((subtotal - orderDiscount) * 100) / 100)
  const earnedCoupons = await recordOrderCouponGrants({
    admin,
    orderId: order.id,
    customerId: user?.id ?? null,
    activePromotions,
    orderAmountNetOfDelivery,
    channel,
  })
  after(() => sendStationPush('cashier', newOrderPush(order.number, `${customer} · ${type}`)))
  if (employeeDiscountId) after(() => markEmployeeDiscountUsed(admin, employeeDiscountId))
  return NextResponse.json({
    orderNumber: order.number,
    ...(earnedCoupons.length ? { earnedCoupons } : {}),
    ...(user ? {} : { orderId: order.id, guestToken: createGuestOrderToken(order.id) }),
  }, { status: 201 })
}
