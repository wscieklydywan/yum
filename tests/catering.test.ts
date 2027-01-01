import { describe, expect, it } from 'vitest'
import {
  PARTY_BOX_MENU_PRODUCT_ID,
  addonsForPackage,
  cateringAddons,
  cateringSlotToIso,
  cateringTimeWindowForDate,
  findAddonForPackage,
  firstActivePackage,
  formatPln,
  getCateringAddon,
  getPackage,
  isPackageAvailable,
  isPartyBoxMenuProduct,
  isSylwesterSeason,
  makeCateringReference,
  nextNewYearsEve,
  normalizeClockInput,
  occasions,
  packageCostMapping,
  packages,
  parsePackageAddons,
  parsePackageBreakdown,
  printableCateringReference,
  validateCateringTimeForDate,
  weekdayFromIsoDate,
} from '../lib/catering'

describe('catering helpers', () => {
  it('detects Party Box menu products accurately', () => {
    expect(isPartyBoxMenuProduct({ id: PARTY_BOX_MENU_PRODUCT_ID, category: 'burgery' })).toBe(true)
    expect(isPartyBoxMenuProduct({ id: 'custom-id', category: 'party-box' })).toBe(true)
    expect(isPartyBoxMenuProduct({ id: 'bbq-bacon', category: 'burgery' })).toBe(false)
  })

  it('resolves known packages and returns undefined for unknown slugs', () => {
    expect(getPackage('party-box')).toMatchObject({ price: 150, group: 'party', burgers: 4 })
    expect(getPackage('business-m')).toMatchObject({ price: 679, group: 'business', burgers: 20 })
    expect(getPackage('does-not-exist')).toBeUndefined()
  })

  it('computes upcoming New Year Eve date and reference format', () => {
    const midYear = nextNewYearsEve(new Date(2026, 11, 16))
    expect(midYear.year).toBe(2026)
    expect(midYear.iso).toBe('2026-12-31')

    const ref = makeCateringReference()
    expect(ref).toMatch(/^K\d{4}$/)
    expect(ref).toHaveLength(5)
    expect(printableCateringReference('k4821')).toBe('K4821')
    expect(printableCateringReference('YUM-L392PQ')).toBeUndefined()
    expect(printableCateringReference(null)).toBeUndefined()
  })

  it('shows Sylwester promo only in Nov-Dec and hides it from Jan 1 onward', () => {
    expect(isSylwesterSeason(new Date('2026-12-16T12:00:00Z'))).toBe(true)
    expect(isSylwesterSeason(new Date('2026-11-15T12:00:00Z'))).toBe(true)
    expect(isSylwesterSeason(new Date('2027-01-01T12:00:00Z'))).toBe(false)
    expect(isSylwesterSeason(new Date('2027-06-10T12:00:00Z'))).toBe(false)
  })

  it('excludes swieta occasion, resolves addons, and formats integer/decimal prices cleanly', () => {
    expect(occasions.some((o) => (o.id as string) === 'swieta')).toBe(false)
    expect(cateringAddons.length).toBeGreaterThan(0)
    expect(getCateringAddon('pepsi')?.price).toBe(8.5)
    expect(formatPln(150)).toBe('150 zł')
    expect(formatPln(8.5)).toBe('8,50 zł')
    expect(formatPln(14.99 * 2)).toBe('29,98 zł')
  })

  it('marks Business Box as coming_soon by default while keeping Party Box active', () => {
    const party = getPackage('party-box')!
    const business = getPackage('business-s')!
    expect(isPackageAvailable(party)).toBe(true)
    expect(business.status).toBe('coming_soon')
    expect(isPackageAvailable(business)).toBe(false)
    expect(firstActivePackage(packages)?.group).toBe('party')
    expect(firstActivePackage(packages, 'business')).toBeUndefined()
  })

  it('converts catering date and slot in Europe/Warsaw accurately and maps product costs', () => {
    const winter = cateringSlotToIso('2026-12-31', '14:00 - 16:00')
    expect(winter).toEqual({ iso: '2026-12-31T13:00:00.000Z', clock: '14:00' })

    const summer = cateringSlotToIso('2027-07-15', '18:00 - 20:00')
    expect(summer).toEqual({ iso: '2027-07-15T16:00:00.000Z', clock: '18:00' })

    expect(packageCostMapping('party-box')).toEqual({ productId: PARTY_BOX_MENU_PRODUCT_ID, variantName: 'PARTY BOX 150' })
    expect(packageCostMapping('party-box-x2')).toEqual({ productId: PARTY_BOX_MENU_PRODUCT_ID, variantName: 'PARTY BOX 270' })
    expect(packageCostMapping('business-s')).toBeNull()
    expect(cateringAddons.every((a) => Boolean(a.menuProductId))).toBe(true)
  })

  it('supports per-package custom addons parsing and fallback', () => {
    expect(addonsForPackage(getPackage('party-box')).length).toBe(cateringAddons.length)
    expect(addonsForPackage({ addons: [] })).toEqual([])

    const parsed = parsePackageAddons([
      { name: 'Frytki duże', description: 'Porcja ekstra', price: 15.5, menuProductId: 'prod-1' },
      { name: 'Frytki duże', price: 12 },
      { name: '', price: 10 },
    ])
    expect(parsed).toHaveLength(2)
    expect(parsed![0]).toMatchObject({ id: 'frytki-duze', name: 'Frytki duże', price: 15.5, menuProductId: 'prod-1' })
    expect(parsed![1].id).toBe('frytki-duze-2')
    expect(findAddonForPackage('frytki-duze', { addons: parsed })?.price).toBe(15.5)
    expect(findAddonForPackage('pepsi', { addons: parsed })).toBeUndefined()
  })

  it('parses per-item VAT breakdown and preserves VAT on addons', () => {
    const parsed = parsePackageAddons([
      { name: 'Pepsi', price: 8.5, vat: 'A', menuProductId: 'p-1' },
      { name: 'Frytki', price: 12, vat: 'Z' },
    ])
    expect(parsed?.[0].vat).toBe('A')
    expect(parsed?.[1].vat).toBeUndefined()

    const breakdown = parsePackageBreakdown([
      { name: 'Mini burgery', price: 110, vat: 'B', menuProductId: 'b-1' },
      { name: 'Napoje', price: 40, vat: 'A' },
      { name: '', price: 10, vat: 'B' },
    ])
    expect(breakdown).toEqual([
      { name: 'Mini burgery', price: 110, vat: 'B', menuProductId: 'b-1' },
      { name: 'Napoje', price: 40, vat: 'A' },
    ])
  })

  it('validates free reservation time against opening hours with 15 min buffer', () => {
    expect(weekdayFromIsoDate('2026-12-31')).toBe(3) // Thursday
    expect(weekdayFromIsoDate('2026-02-30')).toBeNull()
    expect(normalizeClockInput('9:05')).toBe('09:05')
    expect(normalizeClockInput('25:00')).toBeNull()

    const customHours = [
      { open: '12:00', close: '22:00', closed: true }, // Mon closed
      { open: '12:00', close: '22:00', closed: false }, // Tue
      { open: '12:00', close: '22:00', closed: false }, // Wed
      { open: '13:00', close: '21:00', closed: false }, // Thu
      { open: '12:00', close: '01:00', closed: false }, // Fri (past midnight)
      { open: '12:00', close: '22:00', closed: false }, // Sat
      { open: '12:00', close: '22:00', closed: false }, // Sun
    ]

    expect(validateCateringTimeForDate('2026-12-28', '15:00', customHours).ok).toBe(false)

    const thuWindow = cateringTimeWindowForDate('2026-12-31', customHours)
    expect(thuWindow).toMatchObject({ closed: false, minClock: '13:15', maxClock: '20:45' })
    expect(validateCateringTimeForDate('2026-12-31', '13:14', customHours).ok).toBe(false)
    expect(validateCateringTimeForDate('2026-12-31', '13:15', customHours)).toMatchObject({ ok: true, clock: '13:15' })
    expect(validateCateringTimeForDate('2026-12-31', '20:45', customHours)).toMatchObject({ ok: true, clock: '20:45' })
    expect(validateCateringTimeForDate('2026-12-31', '20:46', customHours).ok).toBe(false)

    const friWindow = cateringTimeWindowForDate('2027-01-01', customHours)
    expect(friWindow).toMatchObject({ closed: false, minClock: '12:15', maxClock: '00:45' })
    expect(validateCateringTimeForDate('2027-01-01', '00:30', customHours)).toMatchObject({ ok: true, clock: '00:30' })
    expect(validateCateringTimeForDate('2027-01-01', '00:46', customHours).ok).toBe(false)
  })
})
