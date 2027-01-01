// BAGDROP — lib/t2-arrival.ts
//
// One rule, shared by the booking forms, the booking API and the admin screens:
// a Mumbai Airport T2 ARRIVAL must carry the scheduled flight arrival time (needed for the MGAS code).
//
// The form has no Arrival/Departure switch. An arrival is a booking whose PICKUP point is
// Mumbai T2 (Bagdrop collects at the airport); a T2 DROP is a departure and is not affected.
// Pure: no database, no network.

export const T2_ARRIVAL_LABEL = 'Flight Arrival Time (Mandatory)'
export const T2_ARRIVAL_HELP = 'Please enter your scheduled flight arrival time at Mumbai Airport T2. This information is required by our team to process your MGAS code.'
export const T2_ARRIVAL_DATE_ERROR = 'Flight arrival date is required for all Mumbai T2 Arrival bookings to process the MGAS code.'
export const T2_ARRIVAL_ERROR = 'Flight arrival time is required for all Mumbai T2 Arrival bookings to process the MGAS code.'

const T2 = /(\bt[\s-]?2\b|terminal[\s-]*(no\.?\s*)?(2|ii|two)\b)/i
const AIRPORT = /airport|terminal|csmia|chhatrapati/i
const DEPARTURES = ['doorstep-to-airport', 'door-to-airport']

/** `from` may be the form's city id, the saved city label, or text typed under "Others". */
export function isMumbaiT2Arrival(from: string | null | undefined, pickupAddress?: string | null, serviceType?: string | null): boolean {
  if (DEPARTURES.includes((serviceType ?? '').toLowerCase())) return false
  const city = (from ?? '').toLowerCase().replace(/-/g, ' ').trim()
  if (!/^(mumbai|bombay|bom|csmia|chhatrapati)\b/.test(city)) return false
  if (T2.test(city)) return true
  // "Mumbai" picked as the city, with the terminal written in the address. A "Tower T2" home is not an airport.
  const addr = pickupAddress ?? ''
  return T2.test(addr) && AIRPORT.test(addr)
}

/** True only for a full date + time, e.g. "2027-01-20T18:05". */
export function hasArrivalTime(flightDateTime: string | null | undefined): boolean {
  return /^\d{4}-\d{2}-\d{2}[T ]([01]\d|2[0-3]):[0-5]\d/.test(flightDateTime ?? '')
}

interface FormState { serviceId?: string | null; fromCity?: string | null; pickupAddress?: string; date?: string; timeSlotId?: string | null; flightDateTime?: string; flightNumber?: string }

export const isT2ArrivalForm = (s: FormState) => isMumbaiT2Arrival(s.fromCity, s.pickupAddress, s.serviceId)
export const t2ArrivalTimeMissing = (s: FormState) => isT2ArrivalForm(s) && !hasArrivalTime(s.flightDateTime)

/**
 * Mumbai T2 arrivals: the pickup follows the flight (owner's rule). When it is set before landing, or for a
 * different day than the flight, it moves to the first half-hour after landing. The customer is never stopped
 * for this; the team confirms the time by phone. Null = nothing to move.
 * Only an exact pickup time ("13:00") can be compared; older range slots are left alone.
 */
export function pickupAfterLanding(s: FormState): { date: string; timeSlotId: string } | null {
  if (!isT2ArrivalForm(s) || !hasArrivalTime(s.flightDateTime) || !s.date || !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.timeSlotId ?? '')) return null
  const lands = s.flightDateTime!.slice(0, 16).replace(' ', 'T')
  const half = 30 * 60000
  const next = new Date(Math.ceil(Date.parse(lands + ':00Z') / half) * half).toISOString()
  // A landing just before midnight rolls into the next day, so that day counts as matching too.
  const sameDay = s.date === lands.slice(0, 10) || s.date === next.slice(0, 10)
  if (sameDay && `${s.date}T${s.timeSlotId}` >= lands) return null
  return { date: next.slice(0, 10), timeSlotId: next.slice(11, 16) }
}

/** What to store in bookings.flight_datetime for a T2 arrival, or null when this rule does not apply. */
export const t2FlightForDb = (s: FormState): string | null => (isT2ArrivalForm(s) && hasArrivalTime(s.flightDateTime) ? asIst(s.flightDateTime!) : null)

/**
 * Keeps the flight fields right when another answer changes:
 *  - pickup date moved: an arrival time entered for the old date follows it
 *  - no longer a T2 arrival and the flight section is hidden for the new service: a hidden time is not sent
 */
export function flightFixups<T extends FormState>(before: T, after: T): { flightDateTime?: string; flightNumber?: string } {
  const ft = after.flightDateTime ?? ''
  if (isT2ArrivalForm(after) && before.date && after.date && before.date !== after.date && ft.slice(0, 10) === before.date) {
    return { flightDateTime: after.date + ft.slice(10) }
  }
  const choiceChanged = before.fromCity !== after.fromCity || before.serviceId !== after.serviceId
  if (choiceChanged && isT2ArrivalForm(before) && !isT2ArrivalForm(after) && after.serviceId !== 'airport-delivery') {
    return { flightDateTime: '', flightNumber: '' }
  }
  return {}
}

/** The form sends Indian local time with no zone; say so, or the database reads it as UTC and shows it 5½ hours late. */
export function asIst(flightDateTime: string): string {
  const v = flightDateTime.trim().replace(' ', 'T')
  return /(z|[+-]\d{2}:?\d{2})$/i.test(v.slice(10)) ? v : `${v.slice(0, 16)}:00+05:30`
}

/**
 * Flight time typed in a quotation → what to store on its booking (Mumbai T2 arrivals only), or null for "leave it".
 * `typed` and `before` are leads.flight_time: Indian wall-clock time, labelled UTC by the database.
 * The quotation only offers half-hour times, so an exact time already on the booking is replaced only
 * when staff really changed the quotation's time.
 */
export function quoteFlightForBooking(typed: string | null | undefined, before: string | null | undefined,
  booking: { from_city?: string | null; pickup_address?: string | null; service_type?: string | null; flight_datetime?: string | null }): string | null {
  const wall = (v: string | null | undefined) => (v ?? '').slice(0, 16).replace(' ', 'T')
  if (!hasArrivalTime(typed) || !isMumbaiT2Arrival(booking.from_city, booking.pickup_address, booking.service_type)) return null
  if (booking.flight_datetime && wall(typed) === wall(before)) return null
  return asIst(wall(typed))
}

/** Saved timestamp → "6:05 PM" in IST, or null when missing. */
export function arrivalTimeLabel(saved: string | null | undefined): string | null {
  if (!saved || Number.isNaN(Date.parse(saved))) return null
  return new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(saved)).replace(/\s+/g, ' ')
}

/** Saved timestamp → { date: '2027-01-20', time: '18:05' } in IST, for an edit form. */
export function istParts(saved: string | null | undefined): { date: string; time: string } {
  if (!saved || Number.isNaN(Date.parse(saved))) return { date: '', time: '' }
  const s = new Date(Date.parse(saved) + 330 * 60000).toISOString()
  return { date: s.slice(0, 10), time: s.slice(11, 16) }
}
