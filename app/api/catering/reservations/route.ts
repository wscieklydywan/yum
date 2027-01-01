import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import {
  CATERING_PHONE_DISPLAY,
  findAddonForPackage,
  flavors,
  getCateringAddon,
  getPackage,
  isPackageAvailable,
  makeCateringReference,
  nextNewYearsEve,
  occasions,
  validateCateringTimeForDate,
} from '@/lib/catering'
import { loadCateringPackages } from '@/lib/catering-server'
import { getCachedRestaurantSettings } from '@/lib/public-cache'
import { checkDeliveryZone, splitAddress } from '@/lib/delivery-zone'
import { DEFAULT_DELIVERY_ZONES } from '@/lib/order-settings'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const OCCASION_IDS = new Set<string>(occasions.map((o) => o.id))
const VALID_FLAVORS = new Set<string>(flavors.map((f) => f.id))

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status })
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return fail('Nieprawidłowe dane formularza.')

  const admin = createAdminClient()
  const [livePackages, settings] = await Promise.all([
    loadCateringPackages(admin, true).catch(() => undefined),
    getCachedRestaurantSettings().catch(() => null),
  ])
  const packageSlug = typeof body.packageSlug === 'string' ? body.packageSlug.trim() : ''
  const pkg = getPackage(packageSlug, livePackages)
  if (!pkg) return fail('Nie znaleziono wybranego zestawu.')
  if (!isPackageAvailable(pkg)) return fail('Ten zestaw jest obecnie niedostępny w rezerwacji online.')

  const quantity = typeof body.quantity === 'number' ? body.quantity : Number(body.quantity)
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
    return fail('Podaj poprawną liczbę zestawów (od 1 do 10).')
  }

  const occasion = typeof body.occasion === 'string' ? body.occasion.trim() : ''
  if (!OCCASION_IDS.has(occasion)) return fail('Wybierz okazję.')

  const eventDate = typeof body.eventDate === 'string' ? body.eventDate.trim() : ''
  if (!DATE_RE.test(eventDate)) return fail('Wybierz poprawną datę.')

  const sylwester = nextNewYearsEve()
  if (occasion === 'sylwester' && eventDate !== sylwester.iso) {
    return fail('Zestawy sylwestrowe odbieramy 31 grudnia.')
  }
  const warsawToday = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })
  if (eventDate < warsawToday) {
    return fail('Wybierz datę z przyszłości.')
  }

  const rawTimeSlot = typeof body.timeSlot === 'string' ? body.timeSlot.trim() : ''
  const timeCheck = validateCateringTimeForDate(eventDate, rawTimeSlot, settings?.openingHours ?? null)
  if (!timeCheck.ok) return fail(timeCheck.error)
  const timeSlot = timeCheck.clock

  const fulfillment = body.fulfillment === 'delivery' ? 'delivery' : body.fulfillment === 'pickup' ? 'pickup' : null
  if (!fulfillment) return fail('Wybierz sposób odbioru.')

  const address = typeof body.address === 'string' ? body.address.trim().slice(0, 200) : ''
  if (fulfillment === 'delivery' && address.length < 5) {
    return fail('Podaj adres dostawy.')
  }

  const customerName = typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 100) : ''
  if (customerName.length < 2) return fail('Podaj imię i nazwisko.')

  const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 20) : ''
  if (!/^[0-9 +()-]{9,20}$/.test(phone)) return fail('Podaj poprawny numer telefonu.')

  const email = typeof body.email === 'string' ? body.email.trim().slice(0, 120) : ''
  if (email && !EMAIL_RE.test(email)) return fail('Niepoprawny adres e-mail.')

  const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 600) : ''
  if (body.consent !== true) return fail('Potwierdź zgodę na kontakt w sprawie rezerwacji.')

  const chosen: Record<string, number> = {}
  let totalFlavors = 0
  if (body.flavors && typeof body.flavors === 'object' && !Array.isArray(body.flavors)) {
    for (const [id, rawCount] of Object.entries(body.flavors as Record<string, unknown>)) {
      const count = typeof rawCount === 'number' ? rawCount : Number(rawCount)
      if (!Number.isInteger(count) || count < 0 || count > 100) return fail('Nieprawidłowa liczba wybranych smaków.')
      if (count === 0) continue
      if (!VALID_FLAVORS.has(id)) return fail('Wybrano nieznany smak burgera.')
      chosen[id] = count
      totalFlavors += count
    }
  }
  if (totalFlavors !== pkg.burgers * quantity) {
    return fail(`Wybierz dokładnie ${pkg.burgers * quantity} mini burgerów.`)
  }

  const chosenAddons: Record<string, number> = {}
  let addonsTotal = 0
  if (body.addons && typeof body.addons === 'object' && !Array.isArray(body.addons)) {
    for (const [id, rawCount] of Object.entries(body.addons as Record<string, unknown>)) {
      const count = typeof rawCount === 'number' ? rawCount : Number(rawCount)
      if (!Number.isInteger(count) || count < 0 || count > 20) return fail('Nieprawidłowa liczba dodatków.')
      if (count === 0) continue
      const addon = findAddonForPackage(id, pkg) ?? getCateringAddon(id)
      if (!addon) return fail('Wybrano nieznany dodatek.')
      chosenAddons[id] = count
      addonsTotal += addon.price * count
    }
  }

  const totalPrice = Math.round((pkg.price * quantity + addonsTotal) * 100) / 100

  let distanceKm: number | null = null
  if (fulfillment === 'delivery' && address) {
    const { street, city } = splitAddress(address)
    const zone = await checkDeliveryZone(street, city, settings?.deliveryZones ?? DEFAULT_DELIVERY_ZONES).catch(() => null)
    if (zone) distanceKm = zone.ok ? zone.distanceKm : zone.distanceKm ?? null
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: nextRef, error: seqError } = await admin.rpc('next_catering_reference')
    const reference = !seqError && typeof nextRef === 'string' && nextRef.trim() ? nextRef.trim() : makeCateringReference()
    const { error } = await admin.from('catering_reservations').insert({
      reference,
      package_slug: pkg.slug,
      package_name: pkg.name,
      quantity,
      unit_price: pkg.price,
      total_price: totalPrice,
      occasion,
      event_date: eventDate,
      time_slot: timeSlot,
      fulfillment,
      address: fulfillment === 'delivery' ? address : null,
      distance_km: distanceKm,
      flavors: chosen,
      addons: chosenAddons,
      customer_name: customerName,
      phone,
      email: email || null,
      notes: notes || null,
    })

    if (!error) {
      return NextResponse.json({ reference, totalPrice }, { status: 201 })
    }
    if (error.code === '23505') continue
    console.error('[catering-reservation]', error)
    return fail(`Nie udało się zapisać rezerwacji. Spróbuj ponownie lub zadzwoń: ${CATERING_PHONE_DISPLAY}.`, 500)
  }

  return fail('Nie udało się zapisać rezerwacji. Spróbuj ponownie.', 500)
}
