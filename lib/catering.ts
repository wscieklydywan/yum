import { FOOD_VAT, isVatLetter, type VatLetter } from './vat'
import { DEFAULT_HOURS, formatClock, type DayHours } from './restaurant-status'

export const CATERING_PHONE_DISPLAY = '+48 537 776 907'
export const CATERING_PHONE_TEL = '+48537776907'
export const CATERING_ADDRESS = 'ul. Gen. W. Andersa 7, Rybnik'

/** Product ID / category in the live Supabase menu that maps to Party Box "today" orders. */
export const PARTY_BOX_MENU_PRODUCT_ID = 'party-box-8a4fdf'
export const PARTY_BOX_MENU_IMAGE = 'https://gjgalsvzfrywlkkqogjn.supabase.co/storage/v1/object/public/menu-images/products/7c7276c1-7a4f-4495-aa3a-089d0e91862c.webp'

export type Flavor = {
  id: string
  name: string
  description: string
  sauces: string
  image: string
}

/** Siedem mini burgerów dostępnych w zestawach cateringowych. */
export const flavors: Flavor[] = [
  {
    id: 'yumtastic',
    name: 'Yumtastic',
    description: '100% wołowiny, klasyczny bekon, ser cheddar, sałata, pomidor i pikle.',
    sauces: 'BBQ i burgerowy',
    image: 'https://gjgalsvzfrywlkkqogjn.supabase.co/storage/v1/object/public/menu-images/products/f981aed5-9cb1-43c7-ba01-ab8aae320aae.webp',
  },
  {
    id: 'baconation',
    name: 'Baconation',
    description: '100% wołowiny, duża ilość bekonu, ser cheddar, sałata i relish bekonowy.',
    sauces: 'Bekonowy i BBQ',
    image: 'https://gjgalsvzfrywlkkqogjn.supabase.co/storage/v1/object/public/menu-images/products/11d4a69a-2430-4909-ae08-c6a74c6e56a2.webp',
  },
  {
    id: 'farmer-boy',
    name: 'Farmer Boy',
    description: 'Wołowina, ser cheddar, dwa placki typu hash brown, pomidor, sałata, pikle i cebula.',
    sauces: 'Czosnkowy i BBQ',
    image: 'https://gjgalsvzfrywlkkqogjn.supabase.co/storage/v1/object/public/menu-images/products/01b745ef-c226-44ea-b564-14115691a091.webp',
  },
  {
    id: 'sertastic',
    name: 'Sertastic',
    description: 'Cheeseburger z dwoma rodzajami sera, sałatą i ogórkami piklowymi.',
    sauces: 'Hot mayo i burgerowy',
    image: 'https://gjgalsvzfrywlkkqogjn.supabase.co/storage/v1/object/public/menu-images/products/a9f67db2-6e64-430d-80f5-5a5d65e51407.webp',
  },
  {
    id: 'o-yummy',
    name: 'O Yummy',
    description: '100% wołowiny, krążki cebulowe, ser cheddar i relish z karmelizowaną cebulką.',
    sauces: 'Cebulowy i hot mayo',
    image: 'https://gjgalsvzfrywlkkqogjn.supabase.co/storage/v1/object/public/menu-images/products/4af0c1cf-7d3e-4c8c-be8e-14db108eb636.webp',
  },
  {
    id: 'chicko',
    name: 'Chicko',
    description: 'Ręcznie panierowane polędwiczki, sałata i pomidor.',
    sauces: 'Majo i musztarda-miód',
    image: 'https://gjgalsvzfrywlkkqogjn.supabase.co/storage/v1/object/public/menu-images/products/92f6bd0f-aac6-4347-bab5-89159c60c53b.webp',
  },
  {
    id: 'bosski',
    name: 'Bosski',
    description: 'Smażone na maśle pieczarki, 100% wołowiny i rukola.',
    sauces: 'Miodowy',
    image: 'https://gjgalsvzfrywlkkqogjn.supabase.co/storage/v1/object/public/menu-images/products/2b53dc22-1492-401b-904f-5215b7893fb2.webp',
  },
]

export type CateringPackageStatus = 'active' | 'coming_soon' | 'hidden'
export type CateringVatMode = 'single' | 'items'

export type CateringBoxItemBreakdown = {
  name: string
  price: number
  vat: VatLetter
  menuProductId?: string
}

export type CateringPackage = {
  slug: string
  group: 'party' | 'business'
  name: string
  audience: string
  price: number
  burgers: number
  items: string[]
  image: string
  featured?: boolean
  status?: CateringPackageStatus
  sort?: number
  addons?: CateringAddon[]
  vat?: VatLetter
  vatMode?: CateringVatMode
  itemBreakdown?: CateringBoxItemBreakdown[]
}

export const packages: CateringPackage[] = [
  {
    slug: 'party-box',
    group: 'party',
    name: 'Party Box',
    audience: 'Dla 3-4 osób',
    price: 150,
    burgers: 4,
    items: ['4 mini burgery (4 różne smaki)', '4 panierowane polędwiczki', '15 nuggetsów', '400 g cienkich frytek'],
    image: '/images/rewards/friends-box.webp',
    status: 'active',
    sort: 10,
  },
  {
    slug: 'party-box-x2',
    group: 'party',
    name: 'Party Box ×2',
    audience: 'Dla 6-8 osób',
    price: 270,
    burgers: 8,
    items: ['8 mini burgerów (8 różnych smaków)', '8 panierowanych polędwiczek', '30 nuggetsów', '800 g cienkich frytek'],
    image: '/images/rewards/snack-party.webp',
    featured: true,
    status: 'active',
    sort: 20,
  },
  {
    slug: 'business-s',
    group: 'business',
    name: 'Business Box S',
    audience: 'Dla 8-10 osób',
    price: 349,
    burgers: 10,
    items: [
      '10 mniejszych burgerów',
      '10 panierowanych polędwiczek',
      '30 nuggetsów',
      '1 kg cienkich frytek',
      '15 paluszków mozzarella',
      '25 krążków cebulowych',
      '5 sosów do wyboru',
    ],
    image: '/images/rewards/chicken-party.webp',
    status: 'coming_soon',
    sort: 30,
  },
  {
    slug: 'business-m',
    group: 'business',
    name: 'Business Box M',
    audience: 'Dla 16-20 osób',
    price: 679,
    burgers: 20,
    items: [
      '20 mniejszych burgerów',
      '20 panierowanych polędwiczek',
      '60 nuggetsów',
      '2 kg cienkich frytek',
      '30 paluszków mozzarella',
      '50 krążków cebulowych',
      '10 sosów do wyboru',
    ],
    image: '/images/rewards/burger-duet.webp',
    featured: true,
    status: 'coming_soon',
    sort: 40,
  },
  {
    slug: 'business-l',
    group: 'business',
    name: 'Business Box L',
    audience: 'Dla 24-30 osób',
    price: 999,
    burgers: 30,
    items: [
      '30 mniejszych burgerów',
      '30 panierowanych polędwiczek',
      '90 nuggetsów',
      '3 kg cienkich frytek',
      '45 paluszków mozzarella',
      '75 krążków cebulowych',
      '15 sosów do wyboru',
    ],
    image: '/images/rewards/smash-combo.webp',
    status: 'coming_soon',
    sort: 50,
  },
]

export function isPackageAvailable(pkg: Pick<CateringPackage, 'status'>) {
  return (pkg.status ?? 'active') === 'active'
}

export function getPackage(slug: string, list: CateringPackage[] = packages) {
  return list.find((p) => p.slug === slug)
}

export function firstActivePackage(list: CateringPackage[] = packages, group?: 'party' | 'business') {
  return list.find((p) => (!group || p.group === group) && isPackageAvailable(p))
}

export function isPartyBoxMenuProduct(product: { id: string; category?: string | null; name?: string }) {
  return product.id === PARTY_BOX_MENU_PRODUCT_ID || product.category === 'party-box'
}

export type CateringAddon = {
  id: string
  name: string
  description: string
  price: number
  image: string
  menuProductId?: string
  vat?: VatLetter
}

export const cateringAddons: CateringAddon[] = [
  {
    id: 'pepsi',
    name: 'Pepsi',
    description: 'Napój 0,33 l',
    price: 8.5,
    image: 'https://gjgalsvzfrywlkkqogjn.supabase.co/storage/v1/object/public/menu-images/products/91b6e895-6e43-438d-8a1d-e8840451ff2d.webp',
    menuProductId: 'ecd9ece3-6bd0-11eb-bdef-525400080521',
    vat: 'A',
  },
  {
    id: 'pepsi-max',
    name: 'Pepsi Max',
    description: 'Napój 0,33 l bez cukru',
    price: 8.5,
    image: 'https://gjgalsvzfrywlkkqogjn.supabase.co/storage/v1/object/public/menu-images/products/b2aa303f-d6c4-4fa3-97a7-3ea908e4a57b.webp',
    menuProductId: 'fa1a093f-6bd0-11eb-bdef-525400080521',
    vat: 'A',
  },
  {
    id: 'mirinda',
    name: 'Mirinda',
    description: 'Napój 0,33 l pomarańczowy',
    price: 8.5,
    image: 'https://gjgalsvzfrywlkkqogjn.supabase.co/storage/v1/object/public/menu-images/products/c5b41fee-3bd6-48bf-b823-dc927bb175d7.webp',
    menuProductId: 'fd7305d6-6bd0-11eb-bdef-525400080521',
    vat: 'A',
  },
  {
    id: 'krazki-cebulowe',
    name: 'Krążki cebulowe',
    description: 'Dodatkowa porcja chrupiących krążków',
    price: 14.99,
    image: 'https://gjgalsvzfrywlkkqogjn.supabase.co/storage/v1/object/public/menu-images/products/f06c6629-1a3b-4ef9-99cc-64c3d3ffe2ec.webp',
    menuProductId: 'aa6195d2-6bd0-11eb-bdef-525400080521',
    vat: 'B',
  },
  {
    id: 'serki-mozzarella',
    name: 'Serki mozzarella',
    description: 'Dodatkowa porcja w panierce',
    price: 15.99,
    image: 'https://gjgalsvzfrywlkkqogjn.supabase.co/storage/v1/object/public/menu-images/products/9114d2c4-e61a-4fc1-8688-1aaffe6f7394.webp',
    menuProductId: 'cc546aea-6bd0-11eb-bdef-525400080521',
    vat: 'B',
  },
  {
    id: 'nuggetsy',
    name: 'Nuggetsy',
    description: 'Dodatkowa porcja z kurczaka',
    price: 14.99,
    image: 'https://gjgalsvzfrywlkkqogjn.supabase.co/storage/v1/object/public/menu-images/products/ac9d59bd-5f4c-4de0-a1d6-e8198be81840.webp',
    menuProductId: '70297c89-6bd0-11eb-bdef-525400080521',
    vat: 'B',
  },
  {
    id: 'sos-czosnkowy',
    name: 'Sos czosnkowy',
    description: 'Dodatkowy dip do boxa',
    price: 2,
    image: 'https://gjgalsvzfrywlkkqogjn.supabase.co/storage/v1/object/public/menu-images/products/66043cf6-77b0-4696-9b22-f4b7f0302223.webp',
    menuProductId: '4ef45cfe-6132-11ed-8bca-525400080621',
    vat: 'B',
  },
  {
    id: 'sos-bbq',
    name: 'Sos BBQ',
    description: 'Dodatkowy dip do boxa',
    price: 2,
    image: 'https://gjgalsvzfrywlkkqogjn.supabase.co/storage/v1/object/public/menu-images/products/b65edc7a-1b71-414f-a26e-4d5415ce805a.webp',
    menuProductId: '75805489-6132-11ed-8bca-525400080621',
    vat: 'B',
  },
]

export function packageCostMapping(pkgSlug: string): { productId: string; variantName?: string } | null {
  if (pkgSlug === 'party-box') return { productId: PARTY_BOX_MENU_PRODUCT_ID, variantName: 'PARTY BOX 150' }
  if (pkgSlug === 'party-box-x2') return { productId: PARTY_BOX_MENU_PRODUCT_ID, variantName: 'PARTY BOX 270' }
  return null
}

/** Converts YYYY-MM-DD and e.g. "14:00 - 16:00" in Europe/Warsaw to UTC ISO timestamp. */
export function cateringSlotToIso(dateIso: string, timeSlot: string): { iso: string; clock: string } | null {
  const clockMatch = timeSlot.match(/\b(\d{1,2}):(\d{2})\b/)
  const [y, m, d] = dateIso.split('-').map(Number)
  if (!clockMatch || !y || !m || !d) return null
  const hh = Number(clockMatch[1])
  const mm = Number(clockMatch[2])
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh > 23 || mm > 59) return null
  const utcGuess = Date.UTC(y, m - 1, d, hh, mm, 0)
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Warsaw',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
  const parts = Object.fromEntries(fmt.formatToParts(new Date(utcGuess)).map((p) => [p.type, p.value]))
  const shownUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour) % 24,
    Number(parts.minute),
    Number(parts.second),
  )
  return {
    iso: new Date(utcGuess - (shownUtc - utcGuess)).toISOString(),
    clock: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
  }
}

export function getCateringAddon(id: string) {
  return cateringAddons.find((a) => a.id === id)
}

export function addonsForPackage(pkg?: Pick<CateringPackage, 'addons'> | null): CateringAddon[] {
  return pkg?.addons !== undefined ? pkg.addons : cateringAddons
}

export function findAddonForPackage(id: string, pkg?: Pick<CateringPackage, 'addons'> | null): CateringAddon | undefined {
  return addonsForPackage(pkg).find((a) => a.id === id)
}

export function parsePackageAddons(raw: unknown): CateringAddon[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const seen = new Set<string>()
  const result: CateringAddon[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const obj = entry as Record<string, unknown>
    const rawName = typeof obj.name === 'string' ? obj.name.trim().slice(0, 80) : ''
    if (!rawName) continue
    const rawId = typeof obj.id === 'string' ? obj.id.trim().slice(0, 64) : ''
    const fallbackId = rawName
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 48)
    let id = rawId || fallbackId || `addon-${result.length + 1}`
    if (seen.has(id)) id = `${id}-${result.length + 1}`
    seen.add(id)
    const price = Number(obj.price)
    if (!Number.isFinite(price) || price < 0 || price > 5000) continue
    const description = typeof obj.description === 'string' ? obj.description.trim().slice(0, 120) : ''
    const image = typeof obj.image === 'string' && obj.image.trim() ? obj.image.trim().slice(0, 500) : '/images/rewards/friends-box.webp'
    const menuProductId = typeof obj.menuProductId === 'string' && obj.menuProductId.trim() ? obj.menuProductId.trim().slice(0, 80) : undefined
    const vat = isVatLetter(obj.vat) ? obj.vat : undefined
    result.push({
      id,
      name: rawName,
      description,
      price: Math.round(price * 100) / 100,
      image,
      ...(menuProductId ? { menuProductId } : {}),
      ...(vat ? { vat } : {}),
    })
  }
  return result.slice(0, 30)
}

export function parsePackageBreakdown(raw: unknown): CateringBoxItemBreakdown[] {
  if (!Array.isArray(raw)) return []
  const result: CateringBoxItemBreakdown[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const obj = entry as Record<string, unknown>
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 60) : ''
    const price = Number(obj.price)
    if (!name || !Number.isFinite(price) || price < 0 || price > 50000) continue
    const vat = isVatLetter(obj.vat) ? obj.vat : FOOD_VAT
    const menuProductId = typeof obj.menuProductId === 'string' && obj.menuProductId.trim() ? obj.menuProductId.trim().slice(0, 80) : undefined
    result.push({
      name,
      price: Math.round(price * 100) / 100,
      vat,
      ...(menuProductId ? { menuProductId } : {}),
    })
  }
  return result.slice(0, 20)
}

export const occasions = [
  { id: 'sylwester', label: 'Sylwester' },
  { id: 'urodziny', label: 'Urodziny' },
  { id: 'firma', label: 'Firma / integracja' },
  { id: 'inne', label: 'Inna okazja' },
] as const

export type OccasionId = (typeof occasions)[number]['id']

export const occasionLabels: Record<string, string> = Object.fromEntries(occasions.map((o) => [o.id, o.label]))

export const timeSlots = ['12:00 - 14:00', '14:00 - 16:00', '16:00 - 18:00', '18:00 - 20:00'] as const

export const CATERING_HOURS_BUFFER_MINUTES = 15

function clockToMinutes(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/** Parses YYYY-MM-DD and returns weekday index matching `openingHours` (0 = Monday .. 6 = Sunday). */
export function weekdayFromIsoDate(dateIso: string): number | null {
  const match = dateIso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return null
  const y = Number(match[1])
  const m = Number(match[2])
  const d = Number(match[3])
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null
  return (dt.getUTCDay() + 6) % 7
}

/** Normalizes "H:MM" or "HH:MM" to zero-padded "HH:MM", or null when invalid. */
export function normalizeClockInput(raw: string): string | null {
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return null
  const hh = Number(match[1])
  const mm = Number(match[2])
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return null
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

export type CateringTimeWindow =
  | { closed: true; openClock: string; closeClock: string }
  | {
      closed: false
      openClock: string
      closeClock: string
      minClock: string
      maxClock: string
      openMinutes: number
      minMinutes: number
      maxMinutes: number
    }

/** Computes the allowed catering time window for a given YYYY-MM-DD (+/- 15 min from restaurant opening hours). */
export function cateringTimeWindowForDate(dateIso: string, openingHours?: DayHours[] | null): CateringTimeWindow | null {
  const weekday = weekdayFromIsoDate(dateIso)
  if (weekday === null) return null
  const hours = openingHours && openingHours.length === 7 ? openingHours : DEFAULT_HOURS
  const day = hours[weekday]
  if (!day || day.closed) {
    return {
      closed: true,
      openClock: day?.open ?? '12:00',
      closeClock: day?.close === '00:00' ? '24:00' : (day?.close ?? '22:00'),
    }
  }
  const openMinutes = clockToMinutes(day.open)
  const rawClose = clockToMinutes(day.close)
  const closeMinutes = rawClose <= openMinutes ? rawClose + 24 * 60 : rawClose
  const minMinutes = openMinutes + CATERING_HOURS_BUFFER_MINUTES
  const maxMinutes = closeMinutes - CATERING_HOURS_BUFFER_MINUTES
  if (maxMinutes < minMinutes) {
    return {
      closed: true,
      openClock: day.open,
      closeClock: day.close === '00:00' ? '24:00' : day.close,
    }
  }
  return {
    closed: false,
    openClock: day.open,
    closeClock: day.close === '00:00' ? '24:00' : day.close,
    minClock: formatClock(minMinutes),
    maxClock: formatClock(maxMinutes),
    openMinutes,
    minMinutes,
    maxMinutes,
  }
}

export function validateCateringTimeForDate(
  dateIso: string,
  rawTime: string,
  openingHours?: DayHours[] | null,
): { ok: true; clock: string; window: Exclude<CateringTimeWindow, { closed: true }> } | { ok: false; error: string } {
  const clock = normalizeClockInput(rawTime)
  if (!clock) {
    return { ok: false, error: 'Wpisz godzinę w formacie GG:MM (np. 14:30).' }
  }
  const window = cateringTimeWindowForDate(dateIso, openingHours)
  if (!window) {
    return { ok: false, error: 'Wybierz najpierw poprawną datę odbioru lub dostawy.' }
  }
  if (window.closed) {
    return { ok: false, error: 'W wybrany dzień lokal jest nieczynny. Wybierz inną datę.' }
  }
  let enteredMinutes = clockToMinutes(clock)
  if (window.maxMinutes >= 1440 && enteredMinutes < window.openMinutes) {
    enteredMinutes += 1440
  }
  if (enteredMinutes < window.minMinutes || enteredMinutes > window.maxMinutes) {
    return {
      ok: false,
      error: `Wybierz godzinę między ${window.minClock} a ${window.maxClock} (min. 15 min po otwarciu i najpóźniej 15 min przed zamknięciem).`,
    }
  }
  return { ok: true, clock, window }
}

export type CateringReservationStatus = 'new' | 'confirmed' | 'completed' | 'cancelled'

export type CateringReservationRow = {
  id: number
  reference: string
  package_slug: string
  package_name: string
  quantity: number
  unit_price: number
  delivery_fee?: number
  total_price: number
  occasion: string
  event_date: string
  time_slot: string
  fulfillment: 'pickup' | 'delivery'
  address: string | null
  distance_km?: number | null
  suggested_delivery_fee?: number | null
  flavors: Record<string, number>
  addons?: Record<string, number> | null
  customer_name: string
  phone: string
  email: string | null
  notes: string | null
  status: CateringReservationStatus
  order_id?: string | null
  linked_order?: { id: string; number: number; status: string } | null
  created_at: string
  updated_at: string
}

/** Najbliższy Sylwester (31 grudnia). Po północy 1 stycznia przeskakuje na kolejny rok. */
export function nextNewYearsEve(now: Date = new Date()) {
  let year = now.getFullYear()
  if (now.getTime() >= new Date(year + 1, 0, 1).getTime()) year += 1
  return {
    year,
    iso: `${year}-12-31`,
    midnight: new Date(year + 1, 0, 1, 0, 0, 0),
  }
}

/** Oferta sylwestrowa jest widoczna sezonowo (listopad - 31 grudnia czasu warszawskiego). */
export function isSylwesterSeason(now: Date = new Date()) {
  const month = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', month: '2-digit' }).format(now))
  return month === 11 || month === 12
}

export function formatPln(value: number) {
  const rounded = Math.round(Number(value) * 100) / 100
  const hasCents = Math.abs(rounded - Math.round(rounded)) > 0.001
  return `${rounded.toLocaleString('pl-PL', {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  })} zł`
}

export function makeCateringReference() {
  // Short 5-char printable code (e.g. K4821) that fits every POSNET large/wide {orderNumber} line safely.
  const code = String(Math.floor(1000 + Math.random() * 9000))
  return `K${code}`
}

/** Returns the 5-char catering reference when safe for POSNET {orderNumber}; older longer codes fall back to #orderNumber. */
export function printableCateringReference(reference?: string | null): string | undefined {
  const clean = reference?.trim().toUpperCase()
  return clean && /^K\d{4}$/.test(clean) ? clean : undefined
}
