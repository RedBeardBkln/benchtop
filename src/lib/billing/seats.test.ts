import { describe, expect, it } from 'vitest'
import { billableSeats, formatPlanPrice, formatSeatPrice, seatInterval, seatItemChanges } from './seats'
import { getSeatPriceIds } from './stripe'
import { mapSubscription } from './subscription-map'

const MONTHLY = 'price_seat_month'
const YEARLY = 'price_seat_year'
const SEAT_IDS = [MONTHLY, YEARLY]

describe('seat pricing', () => {
  it('is the same flat price as the plan, following the plan interval', () => {
    expect(formatSeatPrice('month')).toBe('$25/month')
    expect(formatSeatPrice('year')).toBe('$250/year')
    expect(formatSeatPrice('month')).toBe(formatPlanPrice('month'))
    expect(formatSeatPrice('year')).toBe(formatPlanPrice('year'))
    expect(seatInterval('year')).toBe('year')
    expect(seatInterval('month')).toBe('month')
    expect(seatInterval(null)).toBe('month')
  })

  it('treats retired seat prices as seats, so they are migrated rather than taken for the plan', () => {
    const env = {
      STRIPE_SEAT_PRICE_MONTHLY_ID: 'price_seat_m',
      STRIPE_SEAT_PRICE_YEARLY_ID: 'price_seat_y',
      STRIPE_LEGACY_SEAT_PRICE_IDS: ' price_old_m, price_old_y ,',
    }
    expect(getSeatPriceIds(env)).toEqual(['price_seat_m', 'price_seat_y', 'price_old_m', 'price_old_y'])
    expect(getSeatPriceIds({ STRIPE_SEAT_PRICE_MONTHLY_ID: 'price_seat_m' })).toEqual(['price_seat_m'])
    const items = [
      { id: 'si_plan', quantity: 1, price: { id: 'price_plan_m' } },
      { id: 'si_old', quantity: 2, price: { id: 'price_old_m' } },
    ]
    expect(seatItemChanges(items, getSeatPriceIds(env), 'price_seat_m', 2)).toEqual([
      { id: 'si_old', deleted: true },
      { price: 'price_seat_m', quantity: 2 },
    ])
  })

  it('bills every member except the owner', () => {
    expect(billableSeats([{ role: 'owner' }])).toBe(0)
    expect(billableSeats([{ role: 'owner' }, { role: 'admin' }, { role: 'member' }])).toBe(2)
  })
})

describe('seatItemChanges', () => {
  const plan = { id: 'si_plan', quantity: 1, price: { id: 'price_plan' } }

  it('adds a seat item for the first member', () => {
    expect(seatItemChanges([plan], SEAT_IDS, MONTHLY, 1)).toEqual([{ price: MONTHLY, quantity: 1 }])
  })

  it('changes the quantity of an existing seat item', () => {
    const seat = { id: 'si_seat', quantity: 1, price: { id: MONTHLY } }
    expect(seatItemChanges([plan, seat], SEAT_IDS, MONTHLY, 3)).toEqual([{ id: 'si_seat', quantity: 3 }])
  })

  it('does nothing when already in sync', () => {
    const seat = { id: 'si_seat', quantity: 2, price: { id: MONTHLY } }
    expect(seatItemChanges([plan, seat], SEAT_IDS, MONTHLY, 2)).toEqual([])
    expect(seatItemChanges([plan], SEAT_IDS, MONTHLY, 0)).toEqual([])
  })

  it('removes the seat item when the last member leaves', () => {
    const seat = { id: 'si_seat', quantity: 1, price: { id: MONTHLY } }
    expect(seatItemChanges([plan, seat], SEAT_IDS, MONTHLY, 0)).toEqual([{ id: 'si_seat', deleted: true }])
  })

  it('replaces a seat item on the wrong interval', () => {
    const seat = { id: 'si_seat', quantity: 2, price: { id: MONTHLY } }
    expect(seatItemChanges([plan, seat], SEAT_IDS, YEARLY, 2)).toEqual([
      { id: 'si_seat', deleted: true },
      { price: YEARLY, quantity: 2 },
    ])
  })
})

describe('mapSubscription with a seat item', () => {
  it('reads the plan price from the plan item and the seat quantity from the seat item', () => {
    const m = mapSubscription(
      {
        id: 'sub_1',
        status: 'active',
        items: {
          data: [
            { current_period_end: 1_800_000_000, quantity: 3, price: { id: MONTHLY } },
            { current_period_end: 1_800_000_000, quantity: 1, price: { id: 'price_plan' } },
          ],
        },
      },
      SEAT_IDS,
    )
    expect(m.priceId).toBe('price_plan')
    expect(m.seatQuantity).toBe(3)
  })

  it('reports zero seats without a seat item', () => {
    expect(mapSubscription({ id: 'sub_2', status: 'active' }, SEAT_IDS).seatQuantity).toBe(0)
  })
})
