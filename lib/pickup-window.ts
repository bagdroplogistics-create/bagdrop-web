// Which pickup dates and times can still be booked. Same-day pickup is allowed (founder, 2 Jan 2027):
// today stays open until its last time slot has passed. All checks use India time, wherever the customer is.
import { TIME_OPTIONS } from './time-options'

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

/** Today, or tomorrow once today has no time left. */
export function firstPickupDate(now = Date.now()): string {
  const today = istToday(now)
  return pickupTimes(today, now).length ? today : istToday(now + DAY)
}

// ── Preferred delivery window: optional, 3 hours, never an extra charge. Saved in the booking notes. ──
const clock12 = (h: number) => `${String(h % 12 || 12).padStart(2, '0')}:00 ${h < 12 ? 'AM' : 'PM'}`
export const WINDOWS = [6, 9, 12, 15, 18, 21].map(h => ({ value: `${String(h).padStart(2, '0')}:00`, label: `${clock12(h)} – ${clock12((h + 3) % 24)}` }))
export const windowLabel = (v?: string | null) => WINDOWS.find(w => w.value === v)?.label ?? null
/** Bags dropped at an airport follow the flight, so no window is asked. */
export const isAirportDrop = (s: { toCity?: string | null }) => /airport/i.test(s.toCity ?? '')
