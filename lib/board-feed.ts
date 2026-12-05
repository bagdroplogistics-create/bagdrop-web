// BAGDROP — lib/board-feed.ts
//
// Shapes live booking rows for the private Ops Board feed
// (app/api/board-feed/route.ts). Kept free of Supabase/Next imports so it
// can be unit-tested on its own (tests/board-feed.test.mts).
//
// PRIVACY: this is the ONLY place that decides which booking fields leave
// the server through the feed. It deliberately never outputs customer phone,
// email, pickup/drop address, identity documents, amounts or any secret
// token. Add a field here only if the Ops Board genuinely needs it.

import { STATUS_ORDER } from './booking-status'

/** Statuses the board shows: payment received → completed (no inquiries, quotes, cancelled or lost). */
export const BOARD_STATUSES: string[] = STATUS_ORDER.slice(
  STATUS_ORDER.indexOf('payment_received'),
  STATUS_ORDER.indexOf('completed') + 1,
)

/** Columns read from `bookings`. Nothing sensitive is selected in the first place. */
export const BOARD_BOOKING_SELECT =
  'id, tracking_id, status, title, customer_name, service_label, service_type, from_city, to_city, ' +
  'pickup_date, delivery_date, time_slot, total_bags, payment_status, driver_name, flight_number, updated_at'

/** Same as above minus columns that some older databases may not have yet. */
export const BOARD_BOOKING_SELECT_FALLBACK =
  'id, tracking_id, status, title, customer_name, service_label, service_type, from_city, to_city, ' +
  'pickup_date, delivery_date, time_slot, total_bags, payment_status, driver_name'

export interface BoardBookingRow {
  id: string
  tracking_id: string | null
  status: string | null
  title?: string | null
  customer_name: string | null
  service_label?: string | null
  service_type?: string | null
  from_city: string | null
  to_city: string | null
  pickup_date: string | null
  delivery_date: string | null
  time_slot: string | null
  total_bags: number | null
  payment_status: string | null
  driver_name: string | null
  flight_number?: string | null
  updated_at?: string | null
}

export interface BondRow {
  booking_id: string
  sent_at: string | null
  signed_at: string | null
}

export interface BoardFeedItem {
  id: string            // tracking id, e.g. BDA-2026-0583 — the board's own key
  guest: string
  service: string | null
  route: string
  pickup: string | null  // YYYY-MM-DD
  pickup_time: string | null
  delivery: string | null
  bags: number | null
  flight: string | null
  status: string
  payment_status: string | null
  paid: boolean
  bond: 'signed' | 'sent' | 'none'
  picked_up: boolean
  delivered: boolean
  driver_assigned: boolean
  driver_name: string | null
  updated_at: string | null
}

const rank = (s: string | null | undefined) => (s ? STATUS_ORDER.indexOf(s) : -1)
const atOrPast = (s: string | null | undefined, step: string) => {
  const r = rank(s)
  return r >= 0 && r >= STATUS_ORDER.indexOf(step)
}

export function toBoardItem(
  b: BoardBookingRow,
  bond: BondRow | undefined,
  formatName: (title: string | null | undefined, name: string | null | undefined) => string,
): BoardFeedItem | null {
  if (!b.tracking_id) return null
  const status = b.status ?? 'unknown'
  // Bond table first, then the booking's own bond status. 'none' means not on record, not 'unsigned'.
  const bondState: BoardFeedItem['bond'] =
    bond?.signed_at || status === 'indemnity_bond_signed' ? 'signed'
      : bond?.sent_at || status === 'indemnity_bond_sent' ? 'sent'
      : 'none'
  const driver = (b.driver_name ?? '').trim()
  return {
    id: b.tracking_id,
    guest: formatName(b.title, b.customer_name) || (b.customer_name ?? '').trim() || 'Guest',
    service: b.service_label ?? b.service_type ?? null,
    route: [b.from_city, b.to_city].filter(Boolean).join(' → '),
    pickup: b.pickup_date ? b.pickup_date.slice(0, 10) : null,
    pickup_time: b.time_slot ?? null,
    delivery: b.delivery_date ? b.delivery_date.slice(0, 10) : null,
    bags: typeof b.total_bags === 'number' ? b.total_bags : null,
    flight: (b.flight_number ?? '').trim() || null,
    status,
    payment_status: b.payment_status ?? null,
    paid: b.payment_status === 'paid',
    bond: bondState,
    picked_up: atOrPast(status, 'picked_up'),
    delivered: atOrPast(status, 'delivered'),
    driver_assigned: driver.length > 0,
    driver_name: driver || null,
    updated_at: b.updated_at ?? null,
  }
}

/** YYYY-MM-DD of `days` before `now`, in IST (the business's calendar). */
export function istDateDaysAgo(now: Date, days: number): string {
  const d = new Date(now.getTime() - days * 86_400_000)
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
}
