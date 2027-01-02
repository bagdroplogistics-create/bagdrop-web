// Which pickup dates and times can still be booked. Same-day pickup is allowed (founder, 2 Jan 2027):
// today stays open until its last time slot has passed. All checks use India time, wherever the customer is.
import { TIME_OPTIONS } from './time-options'
import { isT2ArrivalForm } from './t2-arrival'

const DAY = 86_400_000
const ist = (now: number) => new Date(now + 5.5 * 3_600_000).toISOString() // shifted, so its date and time read as IST

export const istToday = (now = Date.now()) => ist(now).slice(0, 10)

/** Times that are still ahead on the given date. */
export function pickupTimes(date: string, now = Date.now()) {
  if (date !== istToday(now)) return TIME_OPTIONS
  const clock = ist(now).slice(11, 16)
  return TIME_OPTIONS.filter(t => t.value > clock)
}

export function pickupIsAhead(date: string, time: string, now = Date.now()): boolean {
  return date > istToday(now) || (date === istToday(now) && time > ist(now).slice(11, 16))
}

// ── Airport pickups get an exact time; homes, hotels and other addresses get a 3-hour window. Never an extra charge. ──
// The saved time stays a plain "09:00" (the start of the window) because every later step reads it that way;
// the window itself is written out in the booking notes and the confirmation email.

interface Trip { serviceId?: string | null; fromCity?: string | null; toCity?: string | null; pickupAddress?: string; date?: string; timeSlotId?: string | null }

const label = (v: string) => TIME_OPTIONS.find(t => t.value === v)?.label ?? v
export const WINDOWS = ['06:00', '09:00', '12:00', '15:00', '18:00', '21:00'].map(start => {
  const end = `${String((Number(start.slice(0, 2)) + 3) % 24).padStart(2, '0')}:00`
  return { value: start, label: `${label(start)} – ${label(end)}` }
})
const atAirport = (city?: string | null) => /airport/i.test(city ?? '')

export function isAirportPickup(s: Trip): boolean {
  if (atAirport(s.fromCity) || isT2ArrivalForm(s)) return true
  return s.serviceId === 'airport-delivery' && !atAirport(s.toCity)
}
export const isAirportDrop = (s: Trip) => atAirport(s.toCity)

/** What the customer can choose for this trip on this date. */
export function pickupOptions(s: Trip, date = s.date ?? '', now = Date.now()) {
  const ahead = pickupTimes(date, now)
  return isAirportPickup(s) ? ahead : WINDOWS.filter(w => ahead.some(t => t.value === w.value))
}
export function firstPickupDateFor(s: Trip, now = Date.now()): string {
  const today = istToday(now)
  return pickupOptions(s, today, now).length ? today : istToday(now + DAY)
}
export function pickupTimeOk(s: Trip, now = Date.now()): boolean {
  return !!s.date && !!s.timeSlotId && pickupIsAhead(s.date, s.timeSlotId, now) &&
    (isAirportPickup(s) || WINDOWS.some(w => w.value === s.timeSlotId))
}
export const windowLabel = (v?: string | null) => WINDOWS.find(w => w.value === v)?.label ?? null
/** "09:00 AM – 12:00 PM" for an address, null for an airport or any other saved time. */
export const pickupWindowText = (s: Trip) => (isAirportPickup(s) ? null : windowLabel(s.timeSlotId))
