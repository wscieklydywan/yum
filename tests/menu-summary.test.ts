import { describe, expect, it } from 'vitest'
import { classifyBurgerFilter, groupMenuByCategory, isCompactMenuCategory, isVegeBadge, splitBurgerSections, summarizeMenuProduct } from '../lib/menu-summary'
import { MENU_INGREDIENTS_MAX, normalizeIngredients, parseIngredientsInput } from '../lib/allergens'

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

  it('groups only active categories while preserving display numbering order', () => {
    const sections = groupMenuByCategory(
      [
        { id: 'burgery', label: 'BURGERY', image: '' },
        { id: 'juniory', label: 'JUNIORY', image: '' },
        { id: 'empty', label: 'PUSTA', image: '' },
      ],
      [
        { id: 'b1', name: 'Burger 1', description: '', price: 30, image: '', category: 'burgery', allergens: [], ingredients: [] },
        { id: 'b2', name: 'Burger 2', description: '', price: 32, image: '', category: 'burgery', allergens: [], ingredients: [] },
        { id: 'j1', name: 'Junior 1', description: '', price: 18, image: '', category: 'juniory', allergens: [], ingredients: [] },
      ],
    )
    expect(sections.map((s) => `${s.category.id}:${s.items.map((i) => i.id).join(',')}`)).toEqual([
      'burgery:b1,b2',
      'juniory:j1',
    ])
  })

  it('classifies and filters burger sub-groups (classic, junior, vege)', () => {
    const burgers = [
      { id: '1', name: 'YUMTASTIC', description: '', price: 32, image: '', category: 'burgery', allergens: [], ingredients: [] },
      { id: '2', name: 'Yummy Junior', description: '', price: 18, image: '', category: 'burgery', allergens: [], ingredients: [] },
      { id: '3', name: 'RINGO', description: '', price: 30, image: '', category: 'burgery', badge: 'Vege', allergens: [], ingredients: [] },
    ]
    expect(isVegeBadge('Vege')).toBe(true)
    expect(isVegeBadge('Nowość')).toBe(false)
    expect(classifyBurgerFilter(burgers[0])).toBe('classic')
    expect(classifyBurgerFilter(burgers[1])).toBe('junior')
    expect(classifyBurgerFilter(burgers[2])).toBe('vege')
    expect(splitBurgerSections(burgers).map((s) => `${s.id}:${s.items.length}`)).toEqual([
      'classic:1',
      'junior:1',
      'vege:1',
    ])
  })

  it('parses comma-separated ingredients within total character limit', () => {
    const parsed = parseIngredientsInput('Wołowina 100%, ser cheddar, bekon, pikle, sos burgerowy')
    expect(parsed).toEqual(['Wołowina 100%', 'ser cheddar', 'bekon', 'pikle', 'sos burgerowy'])

    const longParts = Array.from({ length: 12 }, (_, i) => `Składnik numer ${i + 1} bardzo długi`)
    const bounded = normalizeIngredients(longParts)
    expect(bounded.join(', ').length).toBeLessThanOrEqual(MENU_INGREDIENTS_MAX)
  })
})
