// ─────────────────────────────────────────────────────────────
// BAGDROP — Booking Engine Types
// ─────────────────────────────────────────────────────────────

import type { BagTypeId, CityId, TitleId } from './constants'
import { DEFAULT_TITLE } from './constants'
import { isValidPhoneForCountry } from './phone-format'
import { DEFAULT_COUNTRY_ISO2 } from './phone-countries'
import { deliveryDateProblem } from './date-guard'

// International phone support: country is now tracked as an ISO 3166-1
// alpha-2 code (e.g. 'IN', 'US', 'CA', 'GB') instead of a raw dial-code
// string — the old '+1CA' hack to disambiguate US/Canada under the shared
// +1 dial code doesn't scale to the full ~245-country list (many share a
// dial code, not just US/CA). See components/ui/phone-input.tsx and
// lib/phone-countries.ts / lib/phone-format.ts for the shared selector UI
// and per-country validation this now uses.

export type { CityId }

export type ServiceId =
  | 'airport-delivery'
  | 'door-to-door'
  | 'destination-weddings'
  | 'student-relocation'
  | 'corporate-travel'
  | 'excess-baggage'

// Time slot display string — e.g. "09:00 AM – 12:00 PM"
export type TimeSlotId = string

export type AddonId = 'insurance'

// ─── Wedding event types ─────────────────────────────────────
export const WEDDING_EVENT_TYPES = [
  'Wedding',
  'Reception',
  'Engagement',
  'Destination Wedding',
  'Other',
] as const

export type WeddingEventType = (typeof WEDDING_EVENT_TYPES)[number]

// ─── A single bag selection ─────────────────────────────────
export interface BagItem {
  type: BagTypeId
  quantity: number
}

// ─── Step-by-step booking state ─────────────────────────────
export interface BookingState {
  // Step 1 — Route & Service
  serviceId:   ServiceId | null
  fromCity:    CityId | null
  toCity:      CityId | null

  // Step 2 — Bags
  bags:        BagItem[]

  // Step 3 — Schedule & Addresses
  date:            string   // 'YYYY-MM-DD' — pickup date
  deliveryDate:    string   // 'YYYY-MM-DD' — expected delivery date
  timeSlotId:      TimeSlotId | null
  pickupAddress:   string
  dropAddress:     string
  flightNumber:    string
  flightDateTime:  string   // ISO for airport-delivery

  // Step 2b — Wedding-specific fields (populated when wedding bag is selected)
  weddingGuests:              number | null
  weddingEventType:           WeddingEventType | ''
  weddingEventDate:           string   // 'YYYY-MM-DD'
  weddingPickupLocation:      string
  weddingDropLocation:        string
  weddingSpecialInstructions: string

  // Add-ons (collected in step 3)
  addonIds:    AddonId[]

  // Step 4 — Customer details
  title:       TitleId
  name:        string
  email:       string
  phone:       string      // national digits only, no dial code
  countryIso2: string      // e.g. 'IN', 'US', 'CA', 'GB'
  notes:       string

  // Optional use-case refinement (only set when the use-case picker is enabled).
  useCaseId?:       string
  travelReference?: string   // flight / train / sailing reference
  // New customer flow (components/booking/booking-flow.tsx):
  flowStd?:   number         // standard pieces (up to 32 kg)
  flowOdd?:   number         // oversize pieces
  flowSlot?:  string         // pickup window start, e.g. '08:00'
  residency?: 'in' | 'intl'  // Indian resident (Aadhaar) or international traveller
}

export const INITIAL_BOOKING_STATE: BookingState = {
  serviceId:       null,
  fromCity:        null,
  toCity:          null,
  bags:            [],
  date:            '',
  deliveryDate:    '',
  timeSlotId:      null,
  pickupAddress:   '',
  dropAddress:     '',
  flightNumber:    '',
  flightDateTime:  '',
  weddingGuests:              null,
  weddingEventType:           '',
  weddingEventDate:           '',
  weddingPickupLocation:      '',
  weddingDropLocation:        '',
  weddingSpecialInstructions: '',
  addonIds:        [],
  title:           DEFAULT_TITLE,
  name:            '',
  email:           '',
  phone:           '',
  countryIso2:     DEFAULT_COUNTRY_ISO2,
  notes:           '',
}

// ─── Pricing breakdown returned by calculatePrice() ─────────
export interface PricingBreakdown {
  bagSubtotal:      number   // sum of per-bag prices before discounts
  multiDiscount:    number   // amount saved on multi-bag discount
  routeFee:         number   // distance-based route surcharge
  serviceAdjust:    number   // +/- from service multiplier
  addonsTotal:      number   // sum of selected add-on prices
  subtotal:         number   // before GST
  gst:              number   // 18% GST
  total:            number   // final amount in ₹ (integer paise ÷ 100)
  totalBags:        number   // total number of bags across all types
}

// ─── Razorpay order shape returned from /api/orders ─────────
export interface RazorpayOrder {
  id:       string
  amount:   number  // paise
  currency: string
  receipt:  string
}

// ─── Razorpay payment response from frontend ────────────────
export interface RazorpayPaymentSuccess {
  razorpay_payment_id: string
  razorpay_order_id:   string
  razorpay_signature:  string
}

// ─── Step validation helpers ─────────────────────────────────
export function isStep1Valid(s: BookingState): boolean {
  return !!(s.serviceId && s.fromCity && s.toCity)
}

export function isStep2Valid(s: BookingState): boolean {
  if (!s.bags.length || !s.bags.some(b => b.quantity > 0)) return false
  // If wedding bags are selected, require all mandatory wedding fields
  const hasWedding = s.bags.some(b => b.type === 'wedding' && b.quantity > 0)
  if (hasWedding) {
    return !!(
      s.weddingGuests && s.weddingGuests > 0 &&
      s.weddingEventType &&
      s.weddingEventDate &&
      s.weddingPickupLocation.trim() &&
      s.weddingDropLocation.trim()
    )
  }
  return true
}

// Cities in the Gujarat–Mumbai–Pune corridor. A route is "long" (3–5 working
// day delivery) when either end is OUTSIDE this set — e.g. Vadodara→Delhi,
// Ahmedabad→Delhi, Mumbai→Goa, Mumbai→Bangalore.
const SHORT_CORRIDOR_CITIES = new Set<string>([
  'ahmedabad', 'baroda', 'anand', 'dahod', 'nadiad', 'surat', 'gujarat',
  'mumbai', 'navi-mumbai', 'pune',
])
export const LONG_ROUTE_GAP_DAYS = 2

export function isLongRoute(from: string | null | undefined, to: string | null | undefined): boolean {
  if (!from || !to) return false
  return !SHORT_CORRIDOR_CITIES.has(from) || !SHORT_CORRIDOR_CITIES.has(to)
}

/** Days required between pickup and delivery: 3 for long routes, otherwise 2. */
export function minDeliveryGapDays(from?: string | null, to?: string | null): number {
  return isLongRoute(from, to) ? LONG_ROUTE_GAP_DAYS : 2
}

/** Earliest allowed delivery date: pickup date + gap (2 days, or 3 on long routes). 'YYYY-MM-DD' in, out. */
export function minDeliveryDate(pickup: string, from?: string | null, to?: string | null): string {
  const [y, m, d] = pickup.split('-').map(Number)
  if (!y || !m || !d) return ''
  const dt = new Date(Date.UTC(y, m - 1, d + minDeliveryGapDays(from, to)))
  return dt.toISOString().slice(0, 10)
}

export function isStep3Valid(s: BookingState): boolean {
  const deliveryOk = !s.deliveryDate || !s.date || (
    s.deliveryDate >= minDeliveryDate(s.date, s.fromCity, s.toCity) &&
    !deliveryDateProblem({ pickup: s.date, delivery: s.deliveryDate })
  )
  return !!(s.date && s.timeSlotId && s.pickupAddress && s.dropAddress && deliveryOk)
}

export function isStep4Valid(s: BookingState): boolean {
  const digits  = s.phone.replace(/\D/g, '')
  const phoneOk = isValidPhoneForCountry(digits, s.countryIso2 || DEFAULT_COUNTRY_ISO2)
  const emailOk = !s.email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email)
  return !!(s.name.trim() && phoneOk && emailOk)
}
