// Applies pickupAfterLanding() to a whole booking, keeping the delivery date valid for the moved pickup.
import { minDeliveryDate, type BookingState } from './booking-types'
import { pickupAfterLanding } from './t2-arrival'

export function adjustPickup(b: BookingState): BookingState | null {
  const moved = pickupAfterLanding(b)
  if (!moved) return null
  const earliest = minDeliveryDate(moved.date, b.fromCity, b.toCity)
  return { ...b, ...moved, deliveryDate: b.deliveryDate && b.deliveryDate < earliest ? earliest : b.deliveryDate }
}
