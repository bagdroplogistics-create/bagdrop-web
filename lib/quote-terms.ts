// BAGDROP — lib/quote-terms.ts
//
// Single source of truth for the quotation Terms & Conditions and the delivery time shown to
// customers (New Quote form default, quote view page, print page, downloadable / emailed PDF,
// WhatsApp quote messages). The phone app (admin-app/src/shared/quotes.ts) is a separate build
// and keeps its own copy — change both together.
//
// 2026-12-31 (founder): every quotation carries the full 10 points plus the airline non-delivery
// point as number 11, and the delivery time is 2–5 working days (was 3–5).
// WhatsApp quote messages are the exception, on the founder's decision the same day: they say
// 24–72 hours, matching the approved `quote_sent_v3` template. Don't "fix" one to match the other.
import { CANCEL_TERM_TEXT } from './cancellation-terms'

export const DELIVERY_DAYS = '2–5 working days'

/** Box shown on every quotation. */
export const DELIVERY_TIMELINE_TEXT =
  `Delivery to all locations takes a minimum of ${DELIVERY_DAYS}. The timeline is counted from the date we receive your bags, so it depends on when they are handed over to us.`

/** Line used inside WhatsApp quote messages: same wording as the approved `quote_sent_v3` template. */
export const DELIVERY_TIMELINE_MESSAGE =
  'Delivery Timeline: Delivery to all locations takes 24–72 hours, counted from the date we receive your bags.'

export const AIRLINE_NON_DELIVERY_TERM =
  "If the airline fails to deliver the customer's bags for any reason, the booking will be treated as cancelled, and no refund will be provided."

export const QUOTE_TERMS: readonly string[] = [
  'Booking Confirmation: - All bookings are confirmed upon receipt of the total amount payable. - A unique CN (Confirmation) number will be provided for your reference.',
  'Total Amount Payable: - The total amount payable for the baggage service is as per the policy.',
  'Included Services: - Only the services mentioned above in the Estimate shall be included and the company reserves all rights to Cancel at any point.',
  'Prohibited Items: - Luggage should not contain any items prohibited by the government or legal system. - Alcohol and Illegal substance is strictly prohibited. All bags are processed through the Govt Screening processes.',
  'Assistance and Queries: - For any assistance or queries, clients can contact BAGDROP at 63 5711 5711 / 63 5733 5733 or via email at info@bagdrop.co',
  'Payment Confirmation: - Clients are requested to share a screenshot of the payment confirmation for booking verification.',
  `Cancellation Policy: - ${CANCEL_TERM_TEXT}`,
  'Liability: - BAGDROP is not liable for any loss, damage, or theft of items during transportation. - Clients are advised to secure valuable items and carry essential documents with them. No Illegal items and Alcohol shall be kept in the luggage bags given for Shipment.',
  'The services are subject to availability at the time of booking. The rates may vary or change at any time without any prior Notice.',
  "Terms Acceptance: - Booking with BAGDROP implies acceptance of these terms and conditions. We appreciate your trust in BAGDROP for your baggage transportation needs. If you have any questions or concerns, please don't hesitate to reach out to us.",
  AIRLINE_NON_DELIVERY_TERM,
]

/** The same list as numbered text — the default in the New Quote form's Terms box. */
export const DEFAULT_QUOTE_TERMS_TEXT = QUOTE_TERMS.map((t, i) => `${i + 1}. ${t}`).join('\n')
