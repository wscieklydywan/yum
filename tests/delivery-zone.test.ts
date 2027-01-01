import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkDeliveryZone, normalizeCity, normalizeStreet, splitAddress } from '../lib/delivery-zone'
import { DEFAULT_DELIVERY_ZONES } from '../lib/order-settings'

describe('address normalization for delivery zones', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('strips ul. / UL / ul/ / ulica prefixes without touching real street names', () => {
    expect(normalizeStreet('Ul.Bohaterów Warszawy 108')).toBe('Bohaterów Warszawy 108')
    expect(normalizeStreet('ul. Bohaterów Warszawy 108')).toBe('Bohaterów Warszawy 108')
    expect(normalizeStreet('UL Bohaterów Warszawy 108')).toBe('Bohaterów Warszawy 108')
    expect(normalizeStreet('ul/Bohaterów Warszawy 108')).toBe('Bohaterów Warszawy 108')
    expect(normalizeStreet('ul./ Bohaterów Warszawy 108')).toBe('Bohaterów Warszawy 108')
    expect(normalizeStreet('ulica Bohaterów Warszawy 108')).toBe('Bohaterów Warszawy 108')
    expect(normalizeStreet('Ułańska 5')).toBe('Ułańska 5')
    expect(normalizeStreet('Ulubiona 3')).toBe('Ulubiona 3')
  })

  it('normalizes glued al./pl./os. prefixes and apartment suffixes', () => {
    expect(normalizeStreet('pl.Wolności 5')).toBe('pl. Wolności 5')
    expect(normalizeStreet('al.Jana Pawła II 10')).toBe('al. Jana Pawła II 10')
    expect(normalizeStreet('Raciborska 108 m. 4')).toBe('Raciborska 108')
    expect(normalizeStreet('Raciborska 108, lok. 2')).toBe('Raciborska 108')
    expect(normalizeStreet('1 Maja 15')).toBe('1 Maja 15')
  })

  it('splits single-line workshop addresses cleanly', () => {
    expect(splitAddress('Ul.Bohaterów Warszawy 108,Rydułtowy')).toEqual({
      street: 'Bohaterów Warszawy 108',
      city: 'Rydułtowy',
    })
    expect(splitAddress('ul. Andersa 7, 44-270 Rybnik, Polska')).toEqual({
      street: 'Andersa 7',
      city: 'Rybnik',
    })
    expect(splitAddress('Rybnik, Ul. Wrębowa 8D/39')).toEqual({
      street: 'Wrębowa 8D/39',
      city: 'Rybnik',
    })
    expect(splitAddress('Augustyna Kwiotka, 55/11')).toEqual({
      street: 'Augustyna Kwiotka 55/11',
      city: 'Rybnik',
    })
    expect(normalizeCity('44-280 Rydułtowy')).toBe('Rydułtowy')
  })

  it('retries without /apartment suffix when exact unit returns no match', async () => {
    const fetchMock = vi.fn(async (input: string | URL) => {
      const url = String(input)
      if (url.includes('108%2F4')) {
        return new Response(JSON.stringify([]), { status: 200 })
      }
      return new Response(
        JSON.stringify([{ lat: '50.0541290', lon: '18.4378646', place_rank: 30, display_name: '108, Bohaterów Warszawy, Rydułtowy' }]),
        { status: 200 },
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await checkDeliveryZone('Ul.Bohaterów Warszawy 108/4', 'Rydułtowy', DEFAULT_DELIVERY_ZONES)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.fee).toBe(10)
      expect(result.distanceKm).toBe(3.7)
    }
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
