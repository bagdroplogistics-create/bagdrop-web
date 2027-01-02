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

/** Today, or tomorrow once today has no time left. */
export function firstPickupDate(now = Date.now()): string {
  const today = istToday(now)
  return pickupTimes(today, now).length ? today : istToday(now + DAY)
}

export function pickupIsAhead(date: string, time: string, now = Date.now()): boolean {
  return date > istToday(now) || (date === istToday(now) && time > ist(now).slice(11, 16))
}
