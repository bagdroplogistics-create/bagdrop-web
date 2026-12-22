// BAGDROP — Field Ops job rules (pure logic, no server imports, safe in the browser).
//
// A "job" is one leg of a confirmed booking: the PICKUP (bookings.pickup_date /
// time_slot / pickup_address / from_city) or the DELIVERY (bookings.delivery_date /
// delivery_time_slot / drop_address / to_city). Each leg has its own staff member
// and its own field status. The booking's main workflow status, payment and quote
// fields are never touched by field work.
import { STATUS_ORDER } from './booking-status'
import { timeSlotMinutes } from './pickups'

export type JobType = 'pickup' | 'delivery'

// Booking statuses that make a booking a real operational job: admin has
// CONFIRMED it (so payment / approval is done) up to and including completed
// (kept so a finished day still shows in history). Inquiries, quotes, accepted /
// payment-pending bookings, cancelled and rejected bookings are not in this
// range and therefore never reach the field app.
export const OPERATIONAL_STATUSES: string[] = STATUS_ORDER.slice(
  STATUS_ORDER.indexOf('confirmed'),
  STATUS_ORDER.indexOf('completed') + 1,
)

export const PICKUP_STEPS = [
  'assigned', 'accepted', 'on_the_way', 'reached_pickup', 'pickup_in_progress', 'pickup_completed',
] as const
export const DELIVERY_STEPS = [
  'assigned', 'accepted', 'on_the_way', 'reached_delivery', 'delivery_in_progress', 'delivery_completed',
] as const

/** Failure / reschedule can be reported from any step before completion. */
export const EXCEPTION_STATUSES = ['pickup_failed', 'delivery_failed', 'rescheduled_issue'] as const

export const LABEL: Record<string, string> = {
  assigned: 'Assigned', accepted: 'Accepted', on_the_way: 'On the way',
  reached_pickup: 'Reached pickup location', pickup_in_progress: 'Pickup in progress',
  pickup_completed: 'Pickup completed', pickup_failed: 'Pickup failed / customer unavailable',
  reached_delivery: 'Reached delivery location', delivery_in_progress: 'Delivery in progress',
  delivery_completed: 'Delivery completed', delivery_failed: 'Delivery failed / customer unavailable',
  rescheduled_issue: 'Rescheduled / issue reported',
}

export const JOB = {
  pickup: {
    staffCol: 'pickup_staff_id', statusCol: 'pickup_job_status', updatedCol: 'pickup_job_updated_at',
    dateCol: 'pickup_date', timeCol: 'time_slot', addrCol: 'pickup_address', cityCol: 'from_city',
    steps: PICKUP_STEPS as readonly string[], done: 'pickup_completed', failed: 'pickup_failed',
    noun: 'Pickup', plural: 'Pickups',
  },
  delivery: {
    staffCol: 'delivery_staff_id', statusCol: 'delivery_job_status', updatedCol: 'delivery_job_updated_at',
    dateCol: 'delivery_date', timeCol: 'delivery_time_slot', addrCol: 'drop_address', cityCol: 'to_city',
    steps: DELIVERY_STEPS as readonly string[], done: 'delivery_completed', failed: 'delivery_failed',
    noun: 'Delivery', plural: 'Deliveries',
  },
} as const

/** Statuses after which the job needs no more field work (success). */
export function isDone(type: JobType, status: string | null | undefined): boolean {
  return status === JOB[type].done
}
/** Statuses where staff reported a problem; only an admin can reopen these. */
export function isException(status: string | null | undefined): boolean {
  return !!status && (EXCEPTION_STATUSES as readonly string[]).includes(status)
}
/** Open = still needs the staff member to do something. */
export function isOpen(type: JobType, status: string | null | undefined): boolean {
  return !isDone(type, status) && !isException(status)
}

// ─── Keeping the field app in step with the admin ───────────────────────────
// The admin moves the booking's MAIN status (Picked Up, Delivered, ...). Once the
// booking has reached that point, the field leg is finished whatever its own
// column says, so old or admin-handled bookings never sit in a staff list as
// "pending". These lists drive both the SQL filters and the cards.
/** Main booking statuses at which the PICKUP leg is finished. */
export const PICKUP_DONE_MAIN: string[] = STATUS_ORDER.slice(STATUS_ORDER.indexOf('picked_up'))
/** Main booking statuses at which the DELIVERY leg is finished. */
export const DELIVERY_DONE_MAIN: string[] = STATUS_ORDER.slice(STATUS_ORDER.indexOf('delivered'))
export function legDoneByBooking(type: JobType, bookingStatus: string | null | undefined): boolean {
  return !!bookingStatus && (type === 'pickup' ? PICKUP_DONE_MAIN : DELIVERY_DONE_MAIN).includes(bookingStatus)
}
/** The leg's status as staff should see it: finished if the booking itself has moved past the leg. */
export function effectiveJobStatus(type: JobType, bookingStatus: string | null | undefined, jobStatus: string | null | undefined): string | null {
  if (legDoneByBooking(type, bookingStatus)) return JOB[type].done
  return jobStatus ?? null
}
/** Main booking status a finished leg moves the booking to (forward only). */
export const MAIN_STATUS_ON_DONE: Record<JobType, string> = { pickup: 'picked_up', delivery: 'delivered' }

// ─── India business time (never the device's clock) ─────────────────────────
const IST_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
})
/** Business date (Asia/Kolkata) as YYYY-MM-DD, offset by whole days. */
export function istDate(offsetDays = 0, from: number = Date.now()): string {
  return IST_DATE.format(new Date(from + offsetDays * 86_400_000))
}
/** Minutes after midnight, India time. */
export function istNowMinutes(from: number = Date.now()): number {
  const p = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date(from))
  const h = Number(p.find(x => x.type === 'hour')?.value ?? 0) % 24
  const m = Number(p.find(x => x.type === 'minute')?.value ?? 0)
  return h * 60 + m
}
export function isIsoDate(v: string | null | undefined): v is string {
  return !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
}

// ─── Transition rules ───────────────────────────────────────────────────────
/**
 * Returns an error message if the staff member may not move a job from
 * `current` to `next`, otherwise null.
 *  - same status again            -> duplicate, rejected
 *  - completed                    -> final, nothing can follow
 *  - failed / rescheduled         -> frozen until an admin reopens the job
 *  - failure / reschedule report  -> allowed from any open step
 *  - normal steps                 -> forward only; skipping ahead is allowed
 *                                    (a driver may go straight to Completed)
 *  An unset status counts as 'assigned' (admin assigned it).
 */
export function checkTransition(type: JobType, current: string | null, next: string): string | null {
  const cfg = JOB[type]
  if (current === next) return 'This status is already set. Duplicate update ignored.'
  if (isDone(type, current)) return 'This task is already completed.'
  if (isException(current)) return 'This task has a problem reported. Admin must reopen it before it can be updated.'

  if (isException(next)) {
    if (next === 'rescheduled_issue') return null
    return next === cfg.failed ? null : `${LABEL[next] ?? next} does not apply to a ${type}.`
  }
  if (!cfg.steps.includes(next)) return `Unknown status for a ${type}.`

  const from = current === null ? 0 : cfg.steps.indexOf(current)
  if (from === -1) return 'Current status is not a field step.'
  if (cfg.steps.indexOf(next) <= from) return 'A task can only move forward.'
  return null
}

/** Statuses a staff member may choose next from `current` (drives the buttons). */
export function nextOptions(type: JobType, current: string | null): { forward: string[]; exceptions: string[] } {
  const cfg = JOB[type]
  if (!isOpen(type, current)) return { forward: [], exceptions: [] }
  const from = current === null ? 0 : cfg.steps.indexOf(current)
  const forward = from === -1 ? [] : cfg.steps.slice(from + 1) as string[]
  return { forward, exceptions: [cfg.failed, 'rescheduled_issue'] }
}

/** Statuses that need a written reason from the staff member. */
export function needsRemarks(next: string): boolean {
  return isException(next)
}

// ─── Job view model (what the field app receives) ───────────────────────────
export type DueState = 'done' | 'issue' | 'overdue' | 'due_soon' | 'normal'

export interface StaffJob {
  id: string
  tracking_id: string | null
  job_type: JobType
  customer_name: string
  customer_phone: string | null
  date: string | null
  time: string | null
  time_minutes: number
  address: string | null
  city: string | null
  other_city: string | null     // the other end of the journey (destination for pickups, origin for deliveries)
  bags: number | null
  instructions: string | null
  booking_status: string | null
  job_status: string | null
  due: DueState
  flags: string[]               // operational exceptions to highlight
  assignee?: 'me' | 'unassigned' | 'other'   // set by the server for team-wide viewers
  // Both ends of the journey, shown on every card so staff always see where/when for pickup AND delivery.
  pickup: Leg
  delivery: Leg
  quote_total: number | null   // quotation amount (read-only; shown to staff so they can answer customers)
}

export interface Leg { date: string | null; time: string | null; address: string | null; city: string | null }

export interface RawJobRow {
  id: string
  tracking_id: string | null
  customer_name: string | null
  customer_phone: string | null
  status: string | null
  total_bags: number | null
  from_city: string | null
  to_city: string | null
  pickup_instructions?: string | null
  [k: string]: unknown
}

const s = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

export function toStaffJob(
  row: RawJobRow,
  type: JobType,
  formatName: (title: string | null | undefined, name: string | null | undefined) => string,
  now: number = Date.now(),
): StaffJob {
  const cfg = JOB[type]
  const date = s(row[cfg.dateCol])
  const time = s(row[cfg.timeCol])
  const address = s(row[cfg.addrCol])
  const city = s(row[cfg.cityCol])
  const jobStatus = effectiveJobStatus(type, s(row.status), s(row[cfg.statusCol]))
  const timeMinutes = timeSlotMinutes(time)

  const flags: string[] = []
  if (!address) flags.push('Address missing')
  if (!date) flags.push('Schedule missing')
  else if (!time) flags.push('Time missing')
  if (!s(row.customer_phone)) flags.push('Phone missing')

  const today = istDate(0, now)
  const nowMin = istNowMinutes(now)
  let due: DueState = 'normal'
  if (isDone(type, jobStatus)) due = 'done'
  else if (isException(jobStatus)) due = 'issue'
  else if (date && date < today) due = 'overdue'
  else if (date === today && timeMinutes !== 9999) {
    if (timeMinutes + 120 < nowMin) due = 'overdue'
    else if (timeMinutes - 60 <= nowMin) due = 'due_soon'
  }

  return {
    id: row.id,
    tracking_id: row.tracking_id,
    job_type: type,
    customer_name: formatName(row.title as string | null | undefined, row.customer_name),
    customer_phone: s(row.customer_phone),
    date, time, time_minutes: timeMinutes, address, city,
    other_city: type === 'pickup' ? s(row.to_city) : s(row.from_city),
    bags: typeof row.total_bags === 'number' ? row.total_bags : null,
    instructions: type === 'pickup' ? s(row.pickup_instructions) : null,
    pickup:   { date: s(row.pickup_date),   time: s(row.time_slot),          address: s(row.pickup_address), city: s(row.from_city) },
    delivery: { date: s(row.delivery_date), time: s(row.delivery_time_slot), address: s(row.drop_address),   city: s(row.to_city) },
    quote_total: typeof row.total_amount === 'number' ? row.total_amount : (row.total_amount != null && !Number.isNaN(Number(row.total_amount)) ? Number(row.total_amount) : null),
    booking_status: row.status,
    job_status: jobStatus ?? 'assigned',
    due, flags,
  }
}

const DUE_RANK: Record<DueState, number> = { overdue: 0, due_soon: 1, normal: 2, issue: 3, done: 4 }

/** Date, then scheduled time (earliest first); unscheduled last; done jobs at the end of their day. */
export function sortJobs(jobs: StaffJob[]): StaffJob[] {
  return [...jobs].sort((a, b) =>
    (a.date ?? '9999-99-99').localeCompare(b.date ?? '9999-99-99')
    || (a.due === 'done' ? 1 : 0) - (b.due === 'done' ? 1 : 0)
    || a.time_minutes - b.time_minutes
    || DUE_RANK[a.due] - DUE_RANK[b.due]
    || (a.tracking_id ?? '').localeCompare(b.tracking_id ?? ''))
}

/** Google Maps search link from the saved address (no coordinates are stored). */
export function mapsUrl(address: string | null, city: string | null): string | null {
  if (!address) return null
  const q = city && !address.toLowerCase().includes(city.toLowerCase()) ? `${address}, ${city}` : address
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`
}

/** tel: link keeping only digits and a leading +. */
export function telUrl(phone: string | null): string | null {
  if (!phone) return null
  const t = phone.replace(/[^\d+]/g, '')
  return t.replace(/\D/g, '').length >= 7 ? `tel:${t}` : null
}
