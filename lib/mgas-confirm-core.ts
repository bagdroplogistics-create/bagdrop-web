// BAGDROP — lib/mgas-confirm-core.ts
//
// PURE rules for the "24 hours after booking confirmation" MGAS workflow
// (no database, no network). Founder decision 2026-12-31:
//   - Confirmation = the booking FIRST reaching 'payment_received' (status_history).
//   - Generate exactly 24 hours after that actual timestamp (UTC math, shown in IST).
//   - The indemnity bond NEVER blocks or delays this.
// Replaces the old arrival-date rule in lib/mgas-core.ts (kept only for history).

import { STATUS_ORDER } from './booking-status'
import { istParts } from './t2-arrival'

export const MGAS_GENERATE_DELAY_MS = 24 * 60 * 60 * 1000

const CONFIRM_IDX = STATUS_ORDER.indexOf('payment_received')
const COMPLETED_IDX = STATUS_ORDER.indexOf('completed')

export interface HistoryEntry { to?: string; timestamp?: string }

/** Earliest real timestamp at which the booking reached payment_received or beyond. null = unknown (never guessed). */
export function confirmationTimestamp(history: unknown): string | null {
  if (!Array.isArray(history)) return null
  const times = (history as HistoryEntry[])
    .filter(h => {
      const i = STATUS_ORDER.indexOf(String(h?.to ?? ''))
      return i >= CONFIRM_IDX && i <= COMPLETED_IDX
    })
    .map(h => h.timestamp)
    .filter((t): t is string => typeof t === 'string' && !Number.isNaN(Date.parse(t)))
    .sort((a, b) => Date.parse(a) - Date.parse(b))
  return times.length ? new Date(times[0]).toISOString() : null
}

export function generateAt(confirmedAtIso: string): string {
  return new Date(Date.parse(confirmedAtIso) + MGAS_GENERATE_DELAY_MS).toISOString()
}

/** Payment received or later, not cancelled. */
export const isConfirmedStatus = (status: string): boolean => {
  const i = STATUS_ORDER.indexOf(status)
  return i >= CONFIRM_IDX && i <= COMPLETED_IDX
}

/** Note saved when staff press "Create code now": that code is due at once, without the 24-hour wait. */
export const MANUAL_QUEUE_NOTE = 'Queued by'

export type GenAction = 'wait' | 'generate' | 'review' | 'cancel' | 'skip'
export interface GenPlan { action: GenAction; reason: string; confirmedAt: string | null; generateAt: string | null }

export interface GenInput {
  status: string
  isTest?: boolean | null
  statusHistory: unknown
  alreadyGenerated: boolean
  manual?: boolean // staff pressed "Create code now"
}

/** Decides what to do with one booking at time `now`. Idempotent: a generated booking is always 'skip'. */
export function planGeneration(b: GenInput, now: Date = new Date()): GenPlan {
  const mk = (action: GenAction, reason: string, c: string | null = null): GenPlan =>
    ({ action, reason, confirmedAt: c, generateAt: c ? generateAt(c) : null })
  if (b.alreadyGenerated) return mk('skip', 'Code already generated')
  if (b.isTest) return mk('skip', 'Test booking')
  if (b.status === 'cancelled' || b.status === 'lost') return mk('cancel', 'Booking cancelled')
  const idx = STATUS_ORDER.indexOf(b.status)
  if (idx < CONFIRM_IDX) return mk('skip', 'Not confirmed yet')
  const c = confirmationTimestamp(b.statusHistory)
  if (b.manual) return mk('generate', 'Requested by staff', c)
  if (!c) return mk('review', 'No confirmation timestamp in history — admin must confirm')
  return Date.parse(generateAt(c)) <= now.getTime() ? mk('generate', 'Due', c) : mk('wait', 'Waiting 24 hours', c)
}

/** Indian vs international — same rule used for quote WhatsApp. */
export function isInternationalNumber(raw: string | null | undefined): boolean {
  const ph = (raw ?? '').trim()
  const dg = ph.replace(/\D/g, '')
  if (!dg) return false
  return ph.startsWith('+') ? !dg.startsWith('91') : (dg.length > 10 && !dg.startsWith('91'))
}

// ── Customer message + sheet rows (pure) ────────────────────────────────────

const NA = 'Not provided'

/** Up to 6 codes listed ("MG452, MG453"); more = a range ("MG439 to MG444"). Codes are consecutive by construction. */
export function formatCodes(codes: string[]): string {
  if (codes.length === 0) return ''
  if (codes.length <= 6) return codes.join(', ')
  return `${codes[0]} to ${codes[codes.length - 1]}`
}

/** "10:45 AM" in IST from a timestamptz string; NA if missing/invalid. */
export function arrivalTimeIst(flightDatetime: string | null | undefined): string {
  if (!flightDatetime || Number.isNaN(Date.parse(flightDatetime))) return NA
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true })
    .format(new Date(flightDatetime)).toUpperCase().replace(/\s+/g, ' ')
}

function ddmmyyyy(isoDate: string): string { const [y, m, d] = isoDate.split('-'); return `${d}-${m}-${y}` }
function longDate(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}
const clean = (s: string) => s.replace(/[\r\n\t|]+/g, ' ').replace(/\s{2,}/g, ' ').trim()

export interface CodeBooking {
  tracking_id: string
  customerName: string
  phone: string | null
  flight_number: string | null
  flight_datetime: string | null
  pickup_date: string | null
  total_bags: number | null
  to_city: string | null
}

/** Arrival date given to the customer and MGAS: the flight's own date in IST. Older bookings without a flight time use the pickup date. */
export function arrivalDateIst(b: Pick<CodeBooking, 'flight_datetime' | 'pickup_date'>): string | null {
  const d = istParts(b.flight_datetime).date || b.pickup_date
  return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null
}

/** Template variables for bagdrop_mgas_code_customer_v6: {{1}} name … {{7}} codes, {{8}} destination city. Client-entered details are used as saved. */
export function customerVariables(b: CodeBooking, codes: string[]): string[] {
  return [
    clean(b.customerName) || 'Customer',
    clean(b.tracking_id),
    clean(b.flight_number ?? '') || NA,
    arrivalDateIst(b) ? longDate(arrivalDateIst(b)!) : NA,
    arrivalTimeIst(b.flight_datetime),
    `${b.total_bags ?? codes.length}`,
    formatCodes(codes),
    clean(b.to_city ?? '') || 'your delivery address',
  ]
}

/** v5 (approved first) has no destination; WhatsApp rejects a message with the wrong number of variables. */
export function variablesForTemplate(template: string, v: string[]): string[] {
  const t = template.trim()
  // bagdrop_mgas_template_v8 (approved 2 Jan 2027): name, booking, flight, arrival date + time in one, bags, codes.
  if (t === 'bagdrop_mgas_template_v8') return [v[0], v[1], v[2], v[4] === NA ? v[3] : `${v[3]}, ${v[4]}`, v[5], v[6]]
  return /_v5$/.test(t) ? v.slice(0, 7) : v
}

export interface SheetRow {
  code: string; dateAssigned: string; customerName: string; mobile: string; bookingId: string
  bagNo: number; totalBags: number | string; flight: string; arrivalDate: string; arrivalTime: string; destination: string
}

/** One sheet row per code, same layout as the shared MGAS register. Never contains rates or payment details. */
export function sheetRows(b: CodeBooking, codes: string[], assignedOn: Date = new Date()): SheetRow[] {
  const dateAssigned = ddmmyyyy(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(assignedOn))
  return codes.map((code, i) => ({
    code, dateAssigned, customerName: clean(b.customerName), mobile: clean(b.phone ?? ''), bookingId: clean(b.tracking_id),
    bagNo: i + 1, totalBags: i === 0 ? codes.length : '', flight: clean(b.flight_number ?? ''),
    arrivalDate: arrivalDateIst(b) ? ddmmyyyy(arrivalDateIst(b)!) : '',
    arrivalTime: arrivalTimeIst(b.flight_datetime) === NA ? '' : arrivalTimeIst(b.flight_datetime),
    destination: clean(b.to_city ?? ''),
  }))
}

/** Plain-text version of the customer message (same content as template v6) for the international WhatsApp Web draft. */
export function draftMessageText(v: string[]): string {
  return [
    'Hello,', '',
    'Your MGAS baggage details have been confirmed for the following Bagdrop booking.', '',
    `Customer Name: ${v[0]}`, `Booking ID: ${v[1]}`, `Flight Details: ${v[2]}`, `Arrival Date: ${v[3]}`,
    `Arrival Time: ${v[4]}`, `Number of Bags: ${v[5]}`, `MGAS Baggage Codes: ${v[6]}`, '',
    'Where to drop your bags:', 'Bags Collection Centre (Cloakroom)', 'Terminal 2, Level 1, near Niranta Hotel', 'Gate G2, Mumbai Airport', '',
    'Important:',
    '1. Please do not exit the airport before handing over your bags. The drop-off point is inside the terminal.',
    `2. Share your codes ${v[6]} with the cloakroom staff at handover.`,
    '3. Keep your ID handy.', '',
    `Once your bags are submitted, we take it from here and deliver them to ${v[7]}.`, '',
    'Please keep this message for your reference. If any flight detail changes, reply to this message and our team will assist you.', '',
    'Thank you for choosing Bagdrop.',
  ].join('\n')
}
