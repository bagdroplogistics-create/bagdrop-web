// BAGDROP — lib/tracking.ts
// Read-only shipment-tracking logic for the admin "Tracking Inspector".
// Pure functions (no imports from server modules) so both the API route and the page can use them.
import { STATUS_ORDER } from './booking-status'
import { normalizeCity } from './city-normalize'

export const TRACK_STAGES = ['Confirmed', 'Pickup scheduled', 'Picked up', 'In transit', 'Out for delivery', 'Delivered'] as const

// Corridor where delivery takes ~2 days; any other destination/origin is a "long route" (3–5 working days).
const SHORT_CORRIDOR = new Set(['ahmedabad', 'vadodara', 'anand', 'nadiad', 'dahod', 'surat', 'gujarat', 'mumbai', 'navimumbai', 'pune'])
export function isLongRouteCities(from: string | null, to: string | null): boolean {
  const a = normalizeCity(from), b = normalizeCity(to)
  if (!a || !b) return false
  return !SHORT_CORRIDOR.has(a) || !SHORT_CORRIDOR.has(b)
}

const idx = (s: string) => STATUS_ORDER.indexOf(s)

/** 0..5 position on the 6-stage timeline for a booking status (-1 if not an operational status). */
export function stageOf(status: string): number {
  const i = idx(status)
  if (i < idx('confirmed')) return -1
  if (i >= idx('delivered')) return 5
  if (i >= idx('out_for_delivery')) return 4
  if (i >= idx('in_transit')) return 3
  if (i >= idx('picked_up')) return 2
  if (i >= idx('pickup_scheduled')) return 1
  return 0
}

export type FlagSeverity = 'breach' | 'attention'
export interface TrackFlag { code: string; severity: FlagSeverity; title: string; detail: string; hours: number }
export interface TrackRow {
  id: string; tracking_id: string | null; lead_id: string | null
  customer_name: string; customer_phone: string | null
  from_city: string | null; to_city: string | null; bags: number | null
  status: string; stage: number; stage_label: string
  pickup_date: string | null; delivery_date: string | null; expected_delivery: string | null
  last_movement: string | null; hours_since_movement: number | null
  pickup_staff: string | null; payment_status: string | null; long_route: boolean
  state: 'breached' | 'attention' | 'on_plan'; flags: TrackFlag[]
}

type Hist = { to?: string; timestamp?: string }
const DAY = 86_400_000
const istMidnight = (isoDate: string) => Date.parse(`${isoDate}T00:00:00+05:30`)
const addDays = (isoDate: string, n: number) => new Date(istMidnight(isoDate) + n * DAY).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

export interface RawBooking { [k: string]: unknown }

export function buildTrackRow(b: RawBooking, ctx: { now: number; staffName: string | null; leadId: string | null; stallHours: number; displayName: string }): TrackRow {
  const status = String(b.status ?? '')
  const stage = stageOf(status)
  const today = new Date(ctx.now).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  const pickupDate = (b.pickup_date as string | null) ?? null
  const deliveryDate = (b.delivery_date as string | null) ?? null
  const longRoute = isLongRouteCities(b.from_city as string | null, b.to_city as string | null)

  const hist = (Array.isArray(b.status_history) ? b.status_history : []) as Hist[]
  const lastTs = [...hist].reverse().find(h => h?.timestamp)?.timestamp ?? (b.updated_at as string | undefined) ?? (b.created_at as string | undefined) ?? null
  const hoursSince = lastTs ? Math.max(0, (ctx.now - Date.parse(lastTs)) / 3_600_000) : null

  const expected = deliveryDate ?? (pickupDate ? addDays(pickupDate, longRoute ? 5 : 2) : null)
  const flags: TrackFlag[] = []

  // ── SLA breaches ──
  if (stage < 2 && pickupDate && pickupDate < today) {
    const h = Math.round((ctx.now - istMidnight(addDays(pickupDate, 1))) / 3_600_000)
    flags.push({ code: 'pickup_overdue', severity: 'breach', title: 'Pickup overdue',
      detail: `Pickup date ${pickupDate} has passed and the bags are not picked up yet.`, hours: Math.max(1, h) })
  }
  if (stage < 5 && expected && expected < today) {
    const h = Math.round((ctx.now - istMidnight(addDays(expected, 1))) / 3_600_000)
    flags.push({ code: 'delivery_overdue', severity: 'breach', title: 'Delivery overdue',
      detail: `Expected by ${expected}${deliveryDate ? '' : longRoute ? ' (pickup + 5 days, long route)' : ' (pickup + 2 days)'} and not delivered.`, hours: Math.max(1, h) })
  }
  // ── Attention ──
  if (stage >= 2 && stage < 5 && hoursSince != null && hoursSince >= ctx.stallHours) {
    flags.push({ code: 'stalled', severity: 'attention', title: 'No movement',
      detail: `Status "${status.replace(/_/g, ' ')}" unchanged for ${Math.round(hoursSince)}h.`, hours: Math.round(hoursSince) })
  }
  if (stage < 2) {
    const soon = pickupDate != null && pickupDate <= addDays(today, 1)
    if (soon && !b.pickup_staff_id) flags.push({ code: 'no_staff', severity: 'attention', title: 'No field person assigned', detail: `Pickup ${pickupDate} has no assigned pickup person.`, hours: 0 })
    if (soon && idx(status) < idx('indemnity_bond_signed') && idx(status) >= idx('confirmed') && status !== 'pickup_scheduled')
      flags.push({ code: 'indemnity_pending', severity: 'attention', title: 'Indemnity bond not signed', detail: 'Pickup is within a day and the signed indemnity bond has not been received.', hours: 0 })
    if (soon && b.use_case && !b.identity_verification_id)
      flags.push({ code: 'id_pending', severity: 'attention', title: 'ID verification not started', detail: 'Pickup is within a day and identity verification has not been started.', hours: 0 })
  }
  if (b.payment_status && b.payment_status !== 'paid' && stage < 5)
    flags.push({ code: 'payment_pending', severity: 'attention', title: 'Payment not received', detail: `Payment status: ${String(b.payment_status)}.`, hours: 0 })

  const state: TrackRow['state'] = flags.some(f => f.severity === 'breach') ? 'breached' : flags.length ? 'attention' : 'on_plan'
  return {
    id: String(b.id), tracking_id: (b.tracking_id as string | null) ?? null, lead_id: ctx.leadId,
    customer_name: ctx.displayName, customer_phone: (b.customer_phone as string | null) ?? null,
    from_city: (b.from_city as string | null) ?? null, to_city: (b.to_city as string | null) ?? null,
    bags: (b.total_bags as number | null) ?? null, status, stage, stage_label: TRACK_STAGES[Math.max(0, stage)],
    pickup_date: pickupDate, delivery_date: deliveryDate, expected_delivery: expected,
    last_movement: lastTs, hours_since_movement: hoursSince == null ? null : Math.round(hoursSince),
    pickup_staff: ctx.staffName, payment_status: (b.payment_status as string | null) ?? null, long_route: longRoute,
    state, flags,
  }
}
