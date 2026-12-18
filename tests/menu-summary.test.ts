import { describe, expect, it } from 'vitest'
import { isCompactMenuCategory, summarizeMenuProduct } from '../lib/menu-summary'

describe('menu-summary', () => {
  it('strips marketing fluff, prioritizes ingredients, and extracts sauces', () => {
    const baconation = summarizeMenuProduct({
      name: 'BACONATION',
      category: 'burgery',
      description: 'Lubisz bekon? Ten burger jest dla ciebie! Duża ilość bekonu, ser cheddar, sałata, relish bekonowy i oczywiście 100% wołowiny.',
    })
    expect(baconation.ingredientsText).not.toMatch(/Lubisz bekon/i)
    expect(baconation.ingredientsText).toMatch(/bekonu.*cheddar.*wołowiny/i)
    expect(baconation.sauceLabel).toBe('Relish bekonowy')

    const sztoser = summarizeMenuProduct({
      name: 'Sztoser Kurka',
      category: 'burgery',
      description: 'Mięciutka bułka, chrupiący panierowany cheddar, soczysta wołowina, ser, bekon, świeża sałata, prażona cebulka i nasz autorski, kremowy sos kurkowy. Sztoser w leśnym wydaniu. 😎🍄',
    })
    expect(sztoser.sauceLabel).toBe('Kurkowy')
    expect(sztoser.ingredientsText).not.toMatch(/leśnym wydaniu|😎/i)
    expect(sztoser.ingredientsText).not.toMatch(/sos kurkowy/i)
    expect(sztoser.ingredientsText).toMatch(/panierowany cheddar.*wołowina.*bekon.*prażona cebulka/i)
  })

  it('uses structured ingredients column when present', () => {
    const res = summarizeMenuProduct({
      name: 'Test Burger',
      category: 'burgery',
      description: 'Długi opis marketingowy.',
      ingredients: ['Wołowina 100%', 'Cheddar', 'Sos BBQ', 'Bekon'],
    })
    expect(res).toEqual({
      ingredientsText: 'Wołowina 100%, Cheddar, Bekon',
      sauceLabel: 'BBQ',
    })
  })

  it('detects compact add-on categories for 2-column flat list layout on desktop', () => {
    expect(isCompactMenuCategory('sosy')).toBe(true)
    expect(isCompactMenuCategory('napoje')).toBe(true)
    expect(isCompactMenuCategory('frytki-dodatki')).toBe(true)
    expect(isCompactMenuCategory('kawa')).toBe(true)
    expect(isCompactMenuCategory('burgery')).toBe(false)
    expect(isCompactMenuCategory('zestawy')).toBe(false)
  })

  it('strips stray weight and volume units from descriptions', () => {
    const res = summarizeMenuProduct({
      name: 'FRYTKI KRĘCONE',
      category: 'frytki-dodatki',
      description: 'Chrupiące spirale ziemniaczane w przyprawionej panierce (250 g).',
    })
    expect(res.ingredientsText).toBe('Chrupiące spirale ziemniaczane w przyprawionej panierce')

    const fries = summarizeMenuProduct({
      name: 'Przeładowane frytki',
      category: 'frytki-dodatki',
      description: 'Porcja 300 g chrupiących frytek z tartym serem.',
    })
    expect(fries.ingredientsText).toBe('Porcja chrupiących frytek z tartym serem')
  })
})
