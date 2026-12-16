// BAGDROP — lib/pickups.ts
//
// Daily pickup list for the team (phone admin app's Pickups tab and its
// shareable PDF). Read-only: picks confirmed bookings by pickup_date and
// shapes them. Kept free of Supabase/Next imports so it is easy to test.
//
// "Confirmed" = the same range the rest of the admin calls a live booking:
// payment received (or admin-approved / VIP) through completed — see
// ACTIVE_BOOKING_STATUSES in lib/booking-status.ts. Completed is included so
// a past day's list still shows every pickup that happened. Cancelled, lost,
// inquiries and quotes are never included, nor are test bookings.

import { STATUS_ORDER } from './booking-status'

export const PICKUP_STATUSES: string[] = STATUS_ORDER.slice(
  STATUS_ORDER.indexOf('payment_received'),
  STATUS_ORDER.indexOf('completed') + 1,
)

export const PICKUP_BOOKING_SELECT =
  'id, tracking_id, status, title, customer_name, customer_phone, service_label, service_type, ' +
  'from_city, to_city, pickup_address, drop_address, pickup_date, delivery_date, time_slot, total_bags, ' +
  'payment_status, driver_name, driver_phone, flight_number, pickup_instructions'

/** Same minus columns some older databases may not have yet. */
export const PICKUP_BOOKING_SELECT_FALLBACK =
  'id, tracking_id, status, title, customer_name, customer_phone, service_label, service_type, ' +
  'from_city, to_city, pickup_address, drop_address, pickup_date, delivery_date, time_slot, total_bags, ' +
  'payment_status, driver_name, driver_phone'

export interface PickupBookingRow {
  id: string
  tracking_id: string | null
  status: string | null
  title?: string | null
  customer_name: string | null
  customer_phone: string | null
  service_label?: string | null
  service_type?: string | null
  from_city: string | null
  to_city: string | null
  pickup_address: string | null
  drop_address: string | null
  pickup_date: string | null
  delivery_date: string | null
  time_slot: string | null
  total_bags: number | null
  payment_status: string | null
  driver_name: string | null
  driver_phone: string | null
  flight_number?: string | null
  pickup_instructions?: string | null
}

export interface PickupBondRow { booking_id: string; sent_at: string | null; signed_at: string | null }

export interface PickupItem {
  id: string
  tracking_id: string | null
  name: string
  phone: string | null
  status: string
  service: string | null
  from_city: string | null
  to_city: string | null
  pickup_address: string | null
  drop_address: string | null
  pickup_date: string          // YYYY-MM-DD
  pickup_time: string | null   // as typed in the admin (time_slot)
  sort_minutes: number         // minutes after midnight, 9999 when no time
  delivery_date: string | null
  bags: number | null
  payment_status: string | null
  paid: boolean
  bond: 'signed' | 'sent' | 'none'
  picked_up: boolean
  executive_name: string | null
  executive_phone: string | null
  flight: string | null
  instructions: string | null
}

const rank = (s: string | null | undefined) => (s ? STATUS_ORDER.indexOf(s) : -1)

/**
 * Reads a time slot the way the team types it ("05:00", "5 AM", "5:30 pm",
 * "10:00 AM - 12:00 PM", "Morning") into minutes after midnight, for sorting.
 * Only the first time in the text counts. Anything unreadable sorts last.
 */
export function timeSlotMinutes(slot: string | null | undefined): number {
  if (!slot) return 9999
  const s = slot.toLowerCase()
  const m = s.match(/(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?/)
  if (!m) {
    if (/early|morning/.test(s)) return 8 * 60
    if (/afternoon|noon/.test(s)) return 13 * 60
    if (/evening/.test(s)) return 18 * 60
    if (/night/.test(s)) return 21 * 60
    return 9999
  }
  let h = Number(m[1])
  const min = m[2] ? Number(m[2]) : 0
  const ap = m[3]?.replace(/\./g, '')
  if (ap === 'pm' && h < 12) h += 12
  if (ap === 'am' && h === 12) h = 0
  if (h > 23 || min > 59) return 9999
  return h * 60 + min
}

export function toPickupItem(
  b: PickupBookingRow,
  bond: PickupBondRow | undefined,
  formatName: (title: string | null | undefined, name: string | null | undefined) => string,
): PickupItem | null {
  if (!b.pickup_date) return null
  const status = b.status ?? 'unknown'
  const bondState: PickupItem['bond'] =
    bond?.signed_at || status === 'indemnity_bond_signed' ? 'signed'
      : bond?.sent_at || status === 'indemnity_bond_sent' ? 'sent'
      : 'none'
  return {
    id: b.id,
    tracking_id: b.tracking_id,
    name: formatName(b.title, b.customer_name) || (b.customer_name ?? '').trim() || 'Customer',
    phone: (b.customer_phone ?? '').trim() || null,
    status,
    service: b.service_label ?? b.service_type ?? null,
    from_city: b.from_city,
    to_city: b.to_city,
    pickup_address: (b.pickup_address ?? '').trim() || null,
    drop_address: (b.drop_address ?? '').trim() || null,
    pickup_date: b.pickup_date.slice(0, 10),
    pickup_time: (b.time_slot ?? '').trim() || null,
    sort_minutes: timeSlotMinutes(b.time_slot),
    delivery_date: b.delivery_date ? b.delivery_date.slice(0, 10) : null,
    bags: typeof b.total_bags === 'number' ? b.total_bags : null,
    payment_status: b.payment_status ?? null,
    paid: b.payment_status === 'paid',
    bond: bondState,
    picked_up: rank(status) >= STATUS_ORDER.indexOf('picked_up'),
    executive_name: (b.driver_name ?? '').trim() || null,
    executive_phone: (b.driver_phone ?? '').trim() || null,
    flight: (b.flight_number ?? '').trim() || null,
    instructions: (b.pickup_instructions ?? '').trim() || null,
  }
}

/** Earliest date first, then earliest time; no time goes last within its day. */
export function sortPickups(items: PickupItem[]): PickupItem[] {
  return [...items].sort((a, b) =>
    a.pickup_date.localeCompare(b.pickup_date) ||
    a.sort_minutes - b.sort_minutes ||
    a.name.localeCompare(b.name))
}

/** Today's date in India (the business's calendar), YYYY-MM-DD. */
export function istToday(now = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
}

export const isIsoDate = (s: string | null | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s)
