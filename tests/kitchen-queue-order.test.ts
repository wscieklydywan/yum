import { describe, expect, it } from 'vitest'
import { compareKitchenOrders, futureDayBucketLabel, isFutureDayOrder } from '../components/warsztat/order-data'
import type { KitchenOrder } from '../components/warsztat/order-data'

const order = (fields: Partial<KitchenOrder>) => ({ items: [], status: 'preparing', ...fields }) as unknown as KitchenOrder
const sortIds = (orders: KitchenOrder[]) => [...orders].sort(compareKitchenOrders).map((item) => item.id)

describe('kitchen queue order', () => {
  it('sorts scheduled orders by pickup/delivery time and keeps the result stable', () => {
    const pickup = order({ id: '#1583', type: 'Odbiór osobisty', scheduledFor: '2026-11-11T17:15:00+00:00' })
    const delivery = order({ id: '#1581', type: 'Dostawa', scheduledFor: '2026-11-11T17:30:00+00:00' })
    expect(sortIds([pickup, delivery])).toEqual(['#1583', '#1581'])
    expect(sortIds([delivery, pickup])).toEqual(['#1583', '#1581'])
  })

  it('sorts other orders oldest first regardless of type', () => {
    const delivery = order({ id: '#1590', type: 'Dostawa', receivedAt: '2026-11-11T17:00:00Z' })
    const dineIn = order({ id: '#1591', type: 'Na miejscu', receivedAt: '2026-11-11T17:05:00Z' })
    expect(sortIds([dineIn, delivery])).toEqual(['#1590', '#1591'])
  })

  it('places a scheduled order by its pickup time among orders by arrival time', () => {
    const scheduled = order({ id: '#1581', type: 'Odbiór osobisty', receivedAt: '2026-11-11T16:48:07Z', scheduledFor: '2026-11-11T17:15:00+00:00' })
    const earlier = order({ id: '#1582', type: 'Na miejscu', receivedAt: '2026-11-11T17:10:00Z' })
    const later = order({ id: '#1583', type: 'Na miejscu', receivedAt: '2026-11-11T17:20:00Z' })
    expect(sortIds([later, scheduled, earlier])).toEqual(['#1582', '#1581', '#1583'])
  })

  it('breaks exact ties by the lower order number', () => {
    const a = order({ id: '#1601', type: 'Dostawa', receivedAt: '2026-11-11T17:00:00Z' })
    const b = order({ id: '#1600', type: 'Na miejscu', receivedAt: '2026-11-11T17:00:00Z' })
    expect(sortIds([a, b])).toEqual(['#1600', '#1601'])
  })

  it('classifies future Warsaw calendar day orders and picks the right tab label', () => {
    const now = new Date('2026-12-30T18:00:00Z') // 19:00 CET
    const todayLate = order({ id: '#2001', scheduledFor: '2026-12-30T21:30:00Z' }) // 22:30 CET
    const tomorrow = order({ id: '#2002', scheduledFor: '2026-12-31T11:00:00Z' }) // 12:00 CET
    const later = order({ id: '#2003', scheduledFor: '2027-01-02T11:00:00Z' }) // 12:00 CET

    expect(isFutureDayOrder(todayLate, now)).toBe(false)
    expect(isFutureDayOrder(tomorrow, now)).toBe(true)
    expect(isFutureDayOrder(later, now)).toBe(true)
    expect(futureDayBucketLabel([tomorrow], now)).toBe('Jutro')
    expect(futureDayBucketLabel([later], now)).toBe('Na później')
    expect(futureDayBucketLabel([tomorrow, later], now)).toBe('Jutro / później')
  })
})
