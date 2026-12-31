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
