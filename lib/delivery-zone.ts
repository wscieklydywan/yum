import { RESTAURANT, distanceKm, formatDistance } from './restaurant'
import { deliveryFeeFor, deliveryRadius, formatKm, type DeliveryZone } from './order-settings'

export type DeliveryZoneResult =
  | { ok: true; distanceKm: number; fee: number; resolvedAddress: string }
  | { ok: false; reason: 'not_found' | 'out_of_range' | 'unavailable'; message: string; distanceKm?: number }

type NominatimResult = { lat: string; lon: string; place_rank: number; display_name: string }

// Street-level (26) or more precise; anything coarser (city, district) would measure from the town centre.
const MIN_PLACE_RANK = 26

/** Normalizes common free-form Polish street prefixes and unit suffixes for Nominatim geocoding. */
export function normalizeStreet(raw: string) {
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^(?:ulica(?:\s+|\.|\/)+|ul(?:\.|\/|\s)+)/i, '')
    .replace(/^(al|pl|os)(?:\.|\/)+(?:\s*)/i, (_, prefix: string) => `${prefix.toLowerCase()}. `)
    .replace(/(?:,\s*|\s+)(?:m\.?|mieszk\.?|mieszkanie|lok\.?|lokal)\s*[\da-z]+\s*$/i, '')
    .replace(/\b\d{2}-\d{3}\b/g, '')
    .replace(/\s*,\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function normalizeCity(raw: string) {
  return raw
    .replace(/\b\d{2}-\d{3}\b/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[,\s]+|[,\s]+$/g, '')
}

/** Splits a single-line address typed at the bar ("ul. Przykładowa 1, Rybnik") into street and city. */
export function splitAddress(address: string) {
  const withoutCountry = address.trim().replace(/,\s*polska\s*$/i, '')
  const comma = withoutCountry.lastIndexOf(',')
  if (comma === -1) return { street: normalizeStreet(withoutCountry), city: RESTAURANT.city }
  const leftRaw = withoutCountry.slice(0, comma).trim()
  const rightRaw = withoutCountry.slice(comma + 1).trim()
  // Handle "Augustyna Kwiotka, 55/11" (house number after comma, no city given)
  if (/^\d+[a-z]?(?:\s*\/\s*[\da-z]+)?$/i.test(rightRaw)) {
    return { street: normalizeStreet(`${leftRaw} ${rightRaw}`), city: RESTAURANT.city }
  }
  // Handle "Rybnik, ul. Wrębowa 8D/39" (city before comma, street with number after comma)
  if (!/\d/.test(leftRaw) && /\d/.test(rightRaw) && /^(?:ul(?:ica)?\.?\s|al\.?\s|pl\.?\s|os\.?\s)/i.test(rightRaw)) {
    return { street: normalizeStreet(rightRaw), city: normalizeCity(leftRaw) || RESTAURANT.city }
  }
  const street = normalizeStreet(leftRaw)
  const city = normalizeCity(rightRaw)
  return { street, city: city.length >= 2 ? city : RESTAURANT.city }
}

const stripApartmentNumber = (street: string) => street.replace(/(\d+[a-z]?)\s*\/\s*[\da-z]+$/i, '$1')

async function queryNominatim(street: string, city: string): Promise<NominatimResult[] | null> {
  const params = new URLSearchParams({
    format: 'jsonv2',
    countrycodes: 'pl',
    limit: '1',
    'accept-language': 'pl',
    street: street.slice(0, 180),
    city: city.slice(0, 100),
  })

  try {
    const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
      headers: { 'User-Agent': 'YummyRybnik-Orders/1.0 (zamowienia yummy rybnik)' },
      next: { revalidate: 60 * 60 * 24 },
      signal: AbortSignal.timeout(6000),
    })
    if (!response.ok) throw new Error(`Geocoding failed: ${response.status}`)
    return (await response.json()) as NominatimResult[]
  } catch (error) {
    console.error('[delivery-zone] geocoding error', error)
    return null
  }
}

export async function checkDeliveryZone(street: string, city: string, zones: DeliveryZone[]): Promise<DeliveryZoneResult> {
  const cleanStreet = normalizeStreet(street)
  const cleanCity = normalizeCity(city) || RESTAURANT.city
  if (cleanStreet.length < 2) {
    return {
      ok: false,
      reason: 'not_found',
      message: 'Nie znaleźliśmy tego adresu. Sprawdź nazwę ulicy, numer i miasto.',
    }
  }

  let results = await queryNominatim(cleanStreet, cleanCity)
  if (results === null) {
    return {
      ok: false,
      reason: 'unavailable',
      message: 'Nie udało się teraz sprawdzić adresu. Spróbuj ponownie za chwilę lub zadzwoń do nas.',
    }
  }

  let match = results[0]
  if (!match || match.place_rank < MIN_PLACE_RANK) {
    const baseStreet = stripApartmentNumber(cleanStreet)
    if (baseStreet !== cleanStreet) {
      const retry = await queryNominatim(baseStreet, cleanCity)
      if (retry && retry[0] && retry[0].place_rank >= MIN_PLACE_RANK) {
        match = retry[0]
      }
    }
  }

  if (!match || match.place_rank < MIN_PLACE_RANK) {
    return {
      ok: false,
      reason: 'not_found',
      message: 'Nie znaleźliśmy tego adresu. Sprawdź nazwę ulicy, numer i miasto.',
    }
  }

  const distance = distanceKm(RESTAURANT.coordinates, { lat: Number(match.lat), lon: Number(match.lon) })
  const rounded = Math.round(distance * 10) / 10
  const fee = deliveryFeeFor(zones, rounded)
  if (fee === null) {
    return {
      ok: false,
      reason: 'out_of_range',
      distanceKm: rounded,
      message: `Ten adres jest ${formatDistance(rounded)} od lokalu. Dowozimy w promieniu ${formatKm(deliveryRadius(zones))} km - wybierz odbiór osobisty.`,
    }
  }

  return { ok: true, distanceKm: rounded, fee, resolvedAddress: match.display_name }
}
