// BAGDROP — refuses impossible years in the dates staff and customers type.
//
// Why: typing "26" as the year in a browser date box is sent as year 0026.
// Postgres stores it happily, the Payments page then shows it as "December 1926",
// the Dashboard leaves the money out of the right month, and auto-lost-inquiries
// treats the pickup as long past. Every route that saves a pickup, delivery,
// travel or payment date, or a report month, checks it here first.
//
// Only the YEAR is judged, and only when the value starts like a date
// (YYYY-MM…). Blank values and any other text pass through unchanged, so nothing
// that could be saved before is refused unless its year is impossible.

export const MIN_DATE_YEAR = 2020

/** Two years ahead covers advance and wedding bookings. */
export function maxDateYear(now: Date = new Date()): number {
  return now.getFullYear() + 2
}

export function dateYearProblem(label: string, value: unknown, now: Date = new Date()): string | null {
  if (typeof value !== 'string') return null
  // Browsers can send up to 6 digits, e.g. "20261-12-25".
  const m = /^\s*(\d{4,6})-\d{2}/.exec(value)
  if (!m) return null
  const year = Number(m[1])
  const max = maxDateYear(now)
  if (year >= MIN_DATE_YEAR && year <= max) return null
  return `${label} has the year ${m[1]}. Please enter the full year, between ${MIN_DATE_YEAR} and ${max}.`
}

/** First problem among several dates, or null when all are fine. */
export function firstDateYearProblem(dates: Record<string, unknown>, now: Date = new Date()): string | null {
  for (const [label, value] of Object.entries(dates)) {
    const problem = dateYearProblem(label, value, now)
    if (problem) return problem
  }
  return null
}

/** min / max for <input type="date">; also stops the year box taking more than 4 digits. */
export function dateInputBounds(now: Date = new Date()): { min: string; max: string } {
  return { min: `${MIN_DATE_YEAR}-01-01`, max: `${maxDateYear(now)}-12-31` }
}

/** min / max for <input type="month">. */
export function monthInputBounds(now: Date = new Date()): { min: string; max: string } {
  return { min: `${MIN_DATE_YEAR}-01`, max: `${maxDateYear(now)}-12` }
}

// ── Pickup and delivery together ─────────────────────────────────────────────
//
// Why: a booking was saved with pickup 6 January 2027 and delivery 9 December
// 2027. Both years are possible, so only the pair shows the mistake.
//
// The one place that sets the longest allowed gap. Active bookings ran 1 to 7
// days when this was added (Dec 2026), so 30 leaves room for slow or held bags.
// The phone app keeps its own copy: admin-app/src/shared/date-guard.ts.
export const MAX_DELIVERY_GAP_DAYS = 30

export interface DatePair { pickup: unknown; delivery: unknown }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAY_MS = 86_400_000

/** The day a value starts with ("2027-01-06T10:30" → 2027-01-06), or null when it is blank or not a date. */
function dayOf(value: unknown): { iso: string; ms: number; text: string } | null {
  if (typeof value !== 'string') return null
  const m = /^\s*(\d{4})-(\d{2})-(\d{2})(?!\d)/.exec(value)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null
  return { iso: `${m[1]}-${m[2]}-${m[3]}`, ms: Date.UTC(y, mo - 1, d), text: `${d} ${MONTHS[mo - 1]} ${y}` }
}

/**
 * Null when the pair is fine or either date is missing. The minimum gap for a
 * route is not judged here (see minDeliveryGapDays in lib/booking-types.ts).
 */
export function deliveryDateProblem(
  { pickup, delivery }: DatePair,
  { pickupLabel = 'pickup date', deliveryLabel = 'Delivery date', allowBefore = false } = {},
): string | null {
  const p = dayOf(pickup)
  const d = dayOf(delivery)
  if (!p || !d) return null
  const gap = Math.round((d.ms - p.ms) / DAY_MS)
  if (gap < 0) {
    return allowBefore ? null
      : `${deliveryLabel} (${d.text}) is before the ${pickupLabel} (${p.text}). Please check both dates.`
  }
  if (gap > MAX_DELIVERY_GAP_DAYS) {
    return `${deliveryLabel} (${d.text}) is ${gap} days after the ${pickupLabel} (${p.text}). It can be at most ${MAX_DELIVERY_GAP_DAYS} days after. Please check both dates.`
  }
  return null
}

/**
 * For edits. Compares against what is already saved, so a record that has an odd
 * pair from before this check can still be opened, saved and moved along; only a
 * save that changes one of the two dates has to leave a sensible pair.
 */
export function changedDeliveryDateProblem(
  next: DatePair, saved: DatePair, labels?: Parameters<typeof deliveryDateProblem>[1],
): string | null {
  const same = (a: unknown, b: unknown) => (dayOf(a)?.iso ?? null) === (dayOf(b)?.iso ?? null)
  if (same(next.pickup, saved.pickup) && same(next.delivery, saved.delivery)) return null
  return deliveryDateProblem(next, labels)
}

/** min / max for a delivery <input type="date">, given the pickup date chosen so far. */
export function deliveryInputBounds(pickup: unknown, now: Date = new Date()): { min: string; max: string } {
  const bounds = dateInputBounds(now)
  const p = dayOf(pickup)
  if (!p || dateYearProblem('', p.iso, now)) return bounds
  const last = new Date(p.ms + MAX_DELIVERY_GAP_DAYS * DAY_MS).toISOString().slice(0, 10)
  return { min: p.iso, max: last < bounds.max ? last : bounds.max }
}
