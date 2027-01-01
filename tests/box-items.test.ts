import { describe, expect, it } from 'vitest'
import { groupBySet, type KitchenOrder } from '../components/warsztat/order-data'
import { buildMenuProductOrderItems, expandBoxOrderItems, resolveBoxPackage } from '../lib/box-items'
import { getPackage, PARTY_BOX_MENU_PRODUCT_ID } from '../lib/catering'
import { adjustItems, createReceipt, type FiscalReceipt } from '../lib/fiscal-receipt'
import type { Product } from '../lib/menu'
import { resolveSelection } from '../lib/menu-config'

const partyBoxProduct: Product & { station?: 'kitchen' | 'cashier'; vat?: 'B' } = {
  id: PARTY_BOX_MENU_PRODUCT_ID,
  name: 'PARTY BOX',
  description: 'Imprezowy zestaw',
  price: 150,
  category: 'zestawy',
  image: '',
  station: 'kitchen',
  vat: 'B',
  variants: [
    { id: 'v150', name: 'PARTY BOX 150', price: 150 },
    { id: 'v270', name: 'PARTY BOX 270', price: 270 },
  ],
  modifierGroups: [
    {
      id: 'burger_do_boxa_150',
      name: 'Burger do boxa 150',
      station: 'kitchen',
      mode: 'multiple',
      min: 0,
      max: 4,
      options: [
        { id: 'b1', name: 'Farmer Boy M', price: 0 },
        { id: 'b2', name: 'Bosski M', price: 0 },
        { id: 'b3', name: 'Sertastic M', price: 0 },
        { id: 'b4', name: 'Baconation M', price: 0 },
      ],
    },
  ],
}

describe('Party Box and Business Box splitting', () => {
  it('splits PARTY BOX 150 into chosen burgers and fixed components', () => {
    const resolved = resolveSelection(partyBoxProduct, {
      variantId: 'v150',
      modifiers: { burger_do_boxa_150: ['b1', 'b2', 'b3', 'b4'] },
    })
    expect(resolved.ok).toBe(true)
    if (!resolved.ok) return

    const items = buildMenuProductOrderItems({
      product: partyBoxProduct,
      resolved,
      quantity: 1,
      startIndex: 0,
    })

    expect(items).toHaveLength(7)
    expect(items[0]).toMatchObject({
      productId: PARTY_BOX_MENU_PRODUCT_ID,
      name: 'PARTY BOX',
      options: 'Party box 150',
      unitPrice: 150,
      station: 'kitchen',
      set: 'z0',
      setTitle: 'Party box 150',
      label: 'Farmer Boy M',
    })
    expect(items.slice(1).map((entry) => ({ label: entry.label, unitPrice: entry.unitPrice, station: entry.station, set: entry.set }))).toEqual([
      { label: 'Bosski M', unitPrice: 0, station: 'kitchen', set: 'z0' },
      { label: 'Sertastic M', unitPrice: 0, station: 'kitchen', set: 'z0' },
      { label: 'Baconation M', unitPrice: 0, station: 'kitchen', set: 'z0' },
      { label: '4 panierowane polędwiczki', unitPrice: 0, station: 'kitchen', set: 'z0' },
      { label: '15 nuggetsów', unitPrice: 0, station: 'kitchen', set: 'z0' },
      { label: '400 g cienkich frytek', unitPrice: 0, station: 'kitchen', set: 'z0' },
    ])
  })

  it('fills remaining mini burgers as mix when fewer than package burgers are picked', () => {
    const resolved = resolveSelection(partyBoxProduct, {
      variantId: 'v270',
      modifiers: { burger_do_boxa_150: ['b1', 'b2'] },
    })
    expect(resolved.ok).toBe(true)
    if (!resolved.ok) return

    const items = buildMenuProductOrderItems({
      product: partyBoxProduct,
      resolved,
      quantity: 1,
      startIndex: 3,
    })

    expect(items[0]).toMatchObject({ unitPrice: 270, set: 'z3', setTitle: 'Party box 270', label: 'Farmer Boy M' })
    expect(items.map((entry) => entry.label)).toEqual([
      'Farmer Boy M',
      'Bosski M',
      '6 mini burgerów (mix)',
      '8 panierowanych polędwiczek',
      '30 nuggetsów',
      '800 g cienkich frytek',
    ])
  })

  it('splits Business Box S/M/L cleanly and sets group title on kitchen board', () => {
    const pkg = getPackage('business-s')!
    expect(resolveBoxPackage({ productName: 'Business Box S' })?.slug).toBe('business-s')

    const items = expandBoxOrderItems({
      pkg,
      burgerCounts: [
        { name: 'Yumtastic', count: 5 },
        { name: 'Bosski', count: 5 },
      ],
      quantity: 1,
      mainName: pkg.name,
      unitPrice: pkg.price,
      vat: 'B',
      setKey: 'box0',
    })

    expect(items.map((entry) => entry.label)).toEqual([
      'Yumtastic (5 szt.)',
      'Bosski (5 szt.)',
      '10 panierowanych polędwiczek',
      '30 nuggetsów',
      '1 kg cienkich frytek',
      '15 paluszków mozzarella',
      '25 krążków cebulowych',
      '5 sosów do wyboru',
    ])

    const order = { items } as unknown as KitchenOrder
    const indexed = items.map((entry, index) => ({ ...entry, index }))
    const groups = groupBySet(order, indexed)
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({ set: 'box0', title: 'Business Box S' })
  })

  it('omits 0 zl box components from Posnet freeItems and syncs receipted counters', () => {
    const pkg = getPackage('party-box')!
    const boxItems = expandBoxOrderItems({
      pkg,
      burgerCounts: [
        { name: 'Farmer Boy M', count: 1 },
        { name: 'Bosski M', count: 1 },
        { name: 'Sertastic M', count: 1 },
        { name: 'Baconation M', count: 1 },
      ],
      productId: PARTY_BOX_MENU_PRODUCT_ID,
      quantity: 1,
      mainName: 'PARTY BOX',
      setTitle: 'Party box 150',
      options: 'Party box 150',
      unitPrice: 150,
      vat: 'B',
      setKey: 'z0',
    }).map((entry, index) => ({ ...entry, id: `item-${index}` }))

    const giftItem = { id: 'gift-1', quantity: 1, name: 'Sos czosnkowy', options: 'Gratis', unitPrice: 0, vat: 'B' as const, station: 'kitchen' as const }
    const orderItems = [...boxItems, giftItem]

    const { issues, receipt } = createReceipt({ id: '#3080', databaseId: 'ord-3080', items: orderItems }, 'card')
    expect(issues).toEqual([])
    expect(receipt.lines).toHaveLength(1)
    expect(receipt.lines[0]).toMatchObject({ itemId: 'item-0', name: 'PARTY BOX (Party box 150)', total: 15000 })
    expect(receipt.freeItems).toEqual([{ itemId: 'gift-1', name: 'Sos czosnkowy (Gratis)', quantity: 1 }])

    const afterReceipt = adjustItems(orderItems, receipt as FiscalReceipt, 1)
    expect(afterReceipt.every((entry) => entry.receipted === 1)).toBe(true)

    const afterVoid = adjustItems(afterReceipt, receipt as FiscalReceipt, -1)
    expect(afterVoid.every((entry) => entry.receipted === 0)).toBe(true)
  })

  it('splits Zestaw Swieta u Bacy across kitchen/bar and separates 23% drink VAT for POSNET', () => {
    const swietaSet: Product & { station?: 'kitchen' | 'cashier'; vat?: 'B' } = {
      id: 'zestaw-swieta-u-bacy-0bd587',
      name: 'Zestaw Święta u Bacy',
      description: 'Burger z ziemniaczkami i Xmas Soda',
      price: 39.99,
      category: 'zestawy',
      image: '',
      station: 'kitchen',
      vat: 'B',
      components: [
        { name: 'Burger Święta u Bacy', station: 'kitchen', vat: 'B' },
        { name: 'Ziołowe ziemniaczki', station: 'kitchen', vat: 'B' },
        { name: 'Xmas Soda', station: 'cashier', vat: 'A', price: 8.5 },
      ],
    }

    const items = buildMenuProductOrderItems({
      product: swietaSet,
      quantity: 1,
      startIndex: 0,
    }).map((entry, index) => ({ ...entry, id: `s-${index}` }))

    expect(items).toEqual([
      {
        id: 's-0',
        productId: 'zestaw-swieta-u-bacy-0bd587',
        quantity: 1,
        name: 'Zestaw Święta u Bacy',
        unitPrice: 31.49,
        station: 'kitchen',
        vat: 'B',
        set: 'z0',
        setTitle: 'Zestaw Święta u Bacy',
        label: 'Burger Święta u Bacy',
      },
      {
        id: 's-1',
        quantity: 1,
        name: 'Ziołowe ziemniaczki (Zestaw Święta u Bacy)',
        unitPrice: 0,
        station: 'kitchen',
        vat: 'B',
        set: 'z0',
        label: 'Ziołowe ziemniaczki',
      },
      {
        id: 's-2',
        quantity: 1,
        name: 'Xmas Soda (zestaw)',
        unitPrice: 8.5,
        station: 'cashier',
        vat: 'A',
        set: 'z0',
        label: 'Xmas Soda',
      },
    ])

    const { issues, receipt } = createReceipt({ id: '#3081', databaseId: 'ord-3081', items }, 'card')
    expect(issues).toEqual([])
    expect(receipt.lines).toHaveLength(2)
    expect(receipt.lines[0]).toMatchObject({ itemId: 's-0', name: 'Zestaw Święta u Bacy', total: 3149, vat: 'B', vatRate: 8 })
    expect(receipt.lines[1]).toMatchObject({ itemId: 's-2', name: 'Xmas Soda (zestaw)', total: 850, vat: 'A', vatRate: 23 })
    expect(receipt.total).toBe(3999)
    expect(receipt.freeItems).toEqual([])

    const receipted = adjustItems(items, receipt as FiscalReceipt, 1)
    expect(receipted.every((entry) => entry.receipted === 1)).toBe(true)
  })

  it('keeps drink VAT A separate on combo add-on modifiers', () => {
    const burger: Product & { station?: 'kitchen' | 'cashier'; vat?: 'B' } = {
      id: 'bosski',
      name: 'BOSSKI',
      description: 'Burger',
      price: 35.99,
      category: 'burgery',
      image: '',
      station: 'kitchen',
      vat: 'B',
      modifierGroups: [
        {
          id: 'zestaw_11',
          name: 'Frytki + napój',
          station: 'cashier',
          mode: 'single',
          min: 0,
          max: 1,
          options: [
            { id: 'pepsi_frytki', name: 'Pepsi + frytki', price: 11, stations: ['cashier', 'kitchen'], vats: ['A', 'B'], partPrices: [5.5, 5.5] },
          ],
        },
      ],
    }

    const resolved = resolveSelection(burger, { modifiers: { zestaw_11: ['pepsi_frytki'] } })
    expect(resolved.ok).toBe(true)
    if (!resolved.ok) return

    const items = buildMenuProductOrderItems({ product: burger, resolved, quantity: 1, startIndex: 0 })
    expect(items).toHaveLength(3)
    expect(items[0]).toMatchObject({ name: 'BOSSKI', unitPrice: 35.99, station: 'kitchen', vat: 'B', set: 'z0' })
    expect(items[1]).toMatchObject({ name: 'Pepsi (zestaw)', label: 'Pepsi', unitPrice: 5.5, station: 'cashier', vat: 'A', set: 'z0' })
    expect(items[2]).toMatchObject({ name: 'Frytki (zestaw)', label: 'Frytki', unitPrice: 5.5, station: 'kitchen', vat: 'B', set: 'z0' })
  })
})
