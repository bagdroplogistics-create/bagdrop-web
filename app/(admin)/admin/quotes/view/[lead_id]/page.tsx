'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { buildQuoteSentText, waDigits, isWorkflowWhatsAppStep, buildWorkflowWhatsAppText, openWorkflowWhatsApp, WORKFLOW_WHATSAPP_LABEL } from '@/lib/workflow-whatsapp'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { IdentityCard } from '@/components/admin/identity-card'
import {
  ArrowLeft, Printer, Download,
  CheckCircle, Clock, AlertCircle, Send,
  Package, Loader2, ChevronRight,
  FileText, Mail, ExternalLink, Truck,
  RotateCcw, Save, ShieldCheck, Trash2, Pencil,
  MessageCircle, FlaskConical,
} from 'lucide-react'
import { PhoneInput } from '@/components/ui/phone-input'
import { parseStoredPhone, toE164 } from '@/lib/phone-format'
import { formatCustomerName } from '@/lib/constants'
import { normalizeCancelTerm, isCancelTerm, boldParts } from '@/lib/cancellation-terms'
import { QUOTE_TERMS, AIRLINE_NON_DELIVERY_TERM, DELIVERY_DAYS, DELIVERY_TIMELINE_MESSAGE } from '@/lib/quote-terms'
import { fmtTimeLabel } from '@/lib/time-options'
import { shouldShowDriverDetailsStep } from '@/lib/service-type'
import { countsTowardTotalPaid } from '@/lib/payment-ledger'
import { allScreenshots, collectProofFiles, type ProofFile } from '@/lib/payment-proof-files'
import { fitForUpload } from '@/lib/payment-screenshot-files'
import { SavedScreenshots, ScreenshotPicker } from '@/components/admin/PaymentScreenshots'
import PaymentFollowUpPanel from '@/components/admin/PaymentFollowUpPanel'
import ReviewPanel from '@/components/admin/ReviewPanel'
import BookingDocumentsPanel from '@/components/admin/BookingDocumentsPanel'

// ── Types ─────────────────────────────────────────────────────────────────────

interface LineItem {
  name:        string
  description: string
  quantity:    number
  rate:        number
  tax_pct:     number
  hsn_or_sac:  string
  amount:      number
}

interface Lead {
  id: string
  lead_number: string
  title?: string | null
  name: string
  phone: string
  email: string | null
  from_city: string | null
  to_city: string | null
  bags_count: number | null
  pickup_date: string | null
  delivery_date: string | null
  pickup_time: string | null
  pickup_address: string | null
  drop_address: string | null
  flight_number: string | null
  pnr: string | null
  flight_time: string | null
  notes: string | null
  // Internal quote fields
  quote_number:       string | null
  quote_line_items:   LineItem[] | null
  quote_total:        number | null
  quote_subtotal:     number | null
  quote_discount_pct: number | null
  quote_discount_amt: number | null
  quote_tax:          number | null
  quote_date:         string | null
  quote_expiry_date:  string | null
  quote_notes:        string | null
  quote_terms:        string | null
  quote_subject:      string | null
  salesperson_name:   string | null
  agent_name:         string | null
  // Compat
  zoho_estimate_number: string | null
  booking_id: string | null
  created_at: string
  // Payment tracking
  payment_status: string | null
  // FOC (Free of Charge) billing type — Founder spec 2026-09-08.
  billing_type?: 'paid' | 'foc' | null
  // Return journey quote fields
  return_quote_number:     string | null
  return_quote_line_items: LineItem[] | null
  return_quote_total:      number | null
  return_quote_subtotal:   number | null
  return_quote_tax:        number | null
  return_quote_date:       string | null
  return_from_city:        string | null
  return_to_city:          string | null
  return_bags_count:       number | null
  return_pickup_date:      string | null
  return_pickup_time?:     string | null
  return_pickup_address?:  string | null
  return_drop_address?:    string | null
  return_delivery_date:    string | null
  return_delivery_time:    string | null
  return_quote_status:         string | null
  return_quote_sent_at:        string | null
  return_quote_accepted_at:    string | null
  return_quote_rejected_at:    string | null
  return_rejection_reason:     string | null
  return_rejection_comment:    string | null
  return_discount_pct:     number | null
  return_discount_amt:     number | null
  return_quote_notes:      string | null
  return_booking_id:       string | null
  customer_responded_at:   string | null
  // Business Customer support (New Quote form) — see
  // supabase/migrations/20260807_business_customer_fields.sql. Only
  // business_name is needed for document display; address/GST/terms
  // stay data-only for now.
  customer_type?:  string | null
  business_name?:  string | null
  // Test Mode — Founder request 2026-09-22 ("keep this only as a test
  // inquiry, don't send any messages for this inquiry"). Same flag/column
  // already used by Group Booking's "Test Mode" checkbox (see
  // supabase/migrations/20260904_group_bookings.sql, lib/lead-acknowledgment.ts).
  // Exposed here so an *existing* real inquiry (created via the public
  // website form, not the Group Booking flow) can be retroactively flagged
  // as a dummy/test lead from this page, without DB access.
  is_test?: boolean | null
}

interface Booking {
  id: string
  tracking_id: string
  status: string
  service_type: string | null
  payment_status: string | null
  payment_reference: string | null
  total_amount: number | null
  // FOC (Free of Charge) billing type — Founder spec 2026-09-08.
  billing_type?: 'paid' | 'foc' | null
  customer_email: string | null
  customer_phone: string | null
  rejection_reason: string | null
  rejection_comment: string | null
  // Payment proof upload + Account Department verification — see
  // supabase/migrations/20260813_payment_verification.sql. Deliberately
  // separate from payment_status/the 'payment_approved' workflow status,
  // which already means something else (admin bypass / Pay Later).
  payment_verification_status?:     string | null
  payment_verification_payment_id?: string | null
  // Driver Details Shared (Airport Delivery only)
  driver_name:          string | null
  driver_phone:         string | null
  driver_phone_country_code?: string | null
  driver_phone_national?:     string | null
  vehicle_number:       string | null
  vehicle_type:         string | null
  airport_location:     string | null
  pickup_instructions:  string | null
  flight_datetime:      string | null
  driver_details_sent_at:      string | null
  driver_details_scheduled_at: string | null
  // Test Mode — see Lead.is_test above. bookings.is_test is the flag
  // actually checked by lib/lifecycle-notifications.ts and
  // lib/payment-receipt-notification.ts, so it must be set alongside
  // leads.is_test for a linked booking to stay fully silent going forward.
  is_test?: boolean | null
}

interface Invoice {
  id:                string
  invoice_number:    string
  booking_id:        string | null
  customer_name:     string
  customer_email:    string | null
  base_amount:       number
  cgst:              number
  sgst:              number
  total_amount:      number
  payment_status:    string
  payment_method:    string | null
  payment_reference: string | null
  invoice_date:      string
  sent_email:        boolean | null
  created_at:        string
  notes?:            string | null
}

interface IndemnityDocsResponse {
  bond: {
    id:                     string
    otp_verified:           boolean
    otp_verified_at:        string | null
    aadhaar_number:         string | null
    passport_number:        string | null
    licence_number:         string | null
    bond_date:              string | null
    bond_place:             string | null
    signed_at:              string | null
    document_status:        string
    reviewed_by:            string | null
    reviewed_at:            string | null
    review_note:            string | null
    submitted_at:           string | null
    sent_at:                string | null
    token_expires_at:       string | null
    has_aadhaar_doc:        boolean
    has_passport_doc:       boolean
    has_flight_ticket_doc:  boolean
    has_extra_doc:          boolean
    has_signed_pdf:         boolean
  } | null
  urls?: {
    signed_bond_url:   string | null
    aadhaar_url:       string | null
    passport_url:      string | null
    flight_ticket_url: string | null
    extra_doc_url:     string | null
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(d: string | null | undefined) {
  if (!d) return '—'
  try {
    return new Date(d.includes('T') ? d : d + 'T00:00:00')
      .toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
  } catch { return d }
}

function fmtDateTime(d: string | null | undefined) {
  if (!d) return '—'
  try {
    const iso = d.includes('T') ? d : d.replace(' ', 'T')
    return new Date(iso).toLocaleString('en-IN', {
      day: 'numeric', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: true,
    })
  } catch { return d }
}

function fmtRs(n: number | null | undefined) {
  if (n == null) return '—'
  return '₹ ' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function toWords(n: number): string {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']
  if (!n || n <= 0) return 'Zero Rupees Only'
  function b100(x: number) { return x < 20 ? ones[x] : tens[Math.floor(x / 10)] + (x % 10 ? ' ' + ones[x % 10] : '') }
  function b1000(x: number) { return x < 100 ? b100(x) : ones[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' + b100(x % 100) : '') }
  const r = Math.floor(n)
  let result = ''
  if (r >= 10000000) result += b1000(Math.floor(r / 10000000)) + ' Crore '
  if (r % 10000000 >= 100000) result += b1000(Math.floor((r % 10000000) / 100000)) + ' Lakh '
  if (r % 100000 >= 1000) result += b1000(Math.floor((r % 100000) / 1000)) + ' Thousand '
  if (r % 1000 >= 100) result += ones[Math.floor((r % 1000) / 100)] + ' Hundred '
  if (r % 100 > 0) result += b100(r % 100) + ' '
  return result.trim() + ' Rupees Only'
}

// ── Booking Workflow ──────────────────────────────────────────────────────────

// Full 17-step sequential workflow — each step only enables when booking is at the correct preceding status.
// Bookings whose destination leg is an airport (Doorstep→Airport, Airport→Airport)
// get an 18th step ("Driver Details Shared") inserted between Out for Delivery
// and Delivered — see shouldShowDriverDetailsStep() in lib/service-type.ts for
// exactly which service types this applies to, and buildStatusSteps() below,
// which is what components should actually use.
const STATUS_STEPS_BASE = [
  { key: 'inquiry',          label: 'New Inquiry' },
  { key: 'quote_created',    label: 'Quote Created' },
  { key: 'quote_sent',       label: 'Quote Sent' },
  { key: 'accepted',         label: 'Quote Accepted' },
  { key: 'payment_pending',  label: 'Payment Requested' },
  { key: 'payment_received', label: 'Payment Received' },
  { key: 'confirmed',        label: 'Booking Confirmed' },
  { key: 'indemnity_bond_sent',   label: 'Indemnity Bond Sent' },
  { key: 'indemnity_bond_signed', label: 'Indemnity Bond Signed' },
  { key: 'pickup_scheduled', label: 'Pickup Scheduled' },
  { key: 'picked_up',        label: 'Bags Picked Up' },
  { key: 'in_transit',       label: 'In Transit' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'delivered',        label: 'Delivered' },
  { key: 'trip_created',     label: 'Trip Sheet Created' },
  { key: 'completed',        label: 'Completed' },
  // Invoice Generated / Invoice Sent moved to the very end of the visual
  // stepper — invoice generation now only happens after 'completed' (see
  // Step 17 below), so these two circles should appear after it, not
  // between Indemnity Bond Signed and Pickup Scheduled where they used to
  // sit. Their "done" state is computed from the invoice record itself
  // (stepIsAtOrPast below), not from statusOrder position, since a new
  // booking's status never actually equals these two keys anymore.
  { key: 'invoice_generated',label: 'Invoice Generated' },
  { key: 'invoice_sent',     label: 'Invoice Sent' },
]

const DRIVER_DETAILS_STEP = { key: 'driver_details_shared', label: 'Driver Details Shared' }

// Builds the step list + status order for a specific booking — only
// destination-airport service types (see shouldShowDriverDetailsStep in
// lib/service-type.ts) get the extra "Driver Details Shared" step between
// Out for Delivery and Delivered. Every other service type keeps the exact
// original 16-step list/order untouched.
function buildStatusSteps(showDriverDetailsStep: boolean) {
  if (!showDriverDetailsStep) return STATUS_STEPS_BASE
  const idx = STATUS_STEPS_BASE.findIndex(s => s.key === 'delivered')
  return [...STATUS_STEPS_BASE.slice(0, idx), DRIVER_DETAILS_STEP, ...STATUS_STEPS_BASE.slice(idx)]
}

// Ordered status progression for gating checks
const STATUS_ORDER_BASE = [
  'inquiry', 'quote_created', 'quote_sent', 'accepted',
  'payment_pending', 'payment_received', 'payment_approved',
  'confirmed', 'indemnity_bond_sent', 'indemnity_bond_signed',
  'invoice_generated', 'invoice_sent',
  'pickup_scheduled', 'picked_up', 'in_transit',
  'out_for_delivery', 'delivered', 'trip_created', 'completed',
]

function buildStatusOrder(showDriverDetailsStep: boolean): string[] {
  if (!showDriverDetailsStep) return STATUS_ORDER_BASE
  const idx = STATUS_ORDER_BASE.indexOf('delivered')
  return [...STATUS_ORDER_BASE.slice(0, idx), 'driver_details_shared', ...STATUS_ORDER_BASE.slice(idx)]
}

const NO_BACK_STATUSES = new Set(['completed', 'cancelled', 'rejected'])

function getPreviousStatus(current: string, order: string[]): string | null {
  const idx = order.indexOf(current)
  if (idx <= 0) return null
  return order[idx - 1]
}

const STATUS_LABEL: Record<string, string> = {
  quote_created:    'Quote Created',
  quote_sent:       'Quote Sent',
  payment_pending:  'Payment Received',
  payment_approved: 'Payment Approved',
  confirmed:        'Booking Confirmed',
  indemnity_bond_sent:   'Indemnity Bond Sent',
  indemnity_bond_signed: 'Indemnity Bond Signed',
  pickup_scheduled: 'Pickup Scheduled',
  picked_up:        'Picked Up',
  in_transit:       'In Transit',
  out_for_delivery: 'Out for Delivery',
  driver_details_shared: 'Driver Details Shared',
  delivered:        'Delivered',
  completed:        'Completed',
  cancelled:        'Cancelled',
  rejected:         'Rejected',
  inquiry:          'Inquiry',
  accepted:         'Accepted',
}

const STATUS_COLOR: Record<string, string> = {
  quote_created:    'bg-blue-100 text-blue-700',
  quote_sent:       'bg-purple-100 text-purple-700',
  payment_pending:  'bg-yellow-100 text-yellow-700',
  payment_approved: 'bg-emerald-100 text-emerald-700',
  confirmed:        'bg-green-100 text-green-700',
  indemnity_bond_sent:   'bg-amber-100 text-amber-700',
  indemnity_bond_signed: 'bg-lime-100 text-lime-700',
  pickup_scheduled: 'bg-teal-100 text-teal-700',
  picked_up:        'bg-cyan-100 text-cyan-700',
  in_transit:       'bg-indigo-100 text-indigo-700',
  driver_details_shared: 'bg-sky-100 text-sky-700',
  delivered:        'bg-green-100 text-green-700',
  completed:        'bg-gray-100 text-gray-700',
  cancelled:        'bg-red-100 text-red-700',
  rejected:         'bg-red-100 text-red-700',
}

// bookings.payment_status labels — was previously printed as the raw DB
// value (e.g. an admin-approved-without-payment booking showed literally
// "approved_pending" in the Quick Info footer, easy to misread as "paid at
// some approved rate"). Distinguishes an actually-paid booking (green)
// from one an admin let through without payment (amber — "money has not
// been received/approved", per founder spec 2026-08-20) so Accounts can
// tell the two apart at a glance, matching the same distinction the
// Payments tab already draws (see approved_pending in that page's own
// STATUS_CFG). Payment-accounting rework (2026-08-19) added
// 'partially_paid' and 'pending_verification' — see lib/payment-status.ts
// for the full derived-status value set and precedence rules.
const PAYMENT_STATUS_LABELS: Record<string, { label: string; color: string }> = {
  paid:                 { label: 'Paid',                          color: 'text-green-600' },
  partially_paid:       { label: 'Partially Paid',                color: 'text-orange-600' },
  pending_verification: { label: 'Under Verification',            color: 'text-amber-600' },
  approved_pending:     { label: 'VIP / Admin Approved (Unpaid)',  color: 'text-amber-600' },
  pending:              { label: 'Payment Pending',                color: 'text-gray-600' },
  refunded:             { label: 'Refunded',                      color: 'text-purple-600' },
  // FOC (Free of Charge) — Founder spec 2026-09-08. Set by the FOC
  // short-circuit in lib/payment-status.ts's recomputeBookingPaymentStatus;
  // deliberately distinct styling from every real payment state below.
  not_applicable:       { label: 'Not Applicable (FOC)',           color: 'text-amber-600' },
}

// ── Main Component ────────────────────────────────────────────────────────────

// Expandable family guest list (lead + add-on guests) — renders nothing for
// bookings that have no guest rows (all older / single-guest bookings).
type FamilyGuest = { id: string; guest_name: string; mobile_number: string | null; email: string | null; room_number: string | null; is_lead: boolean; bags_count: number; bag_labels: string[]; bag_details?: string[] }
function FamilyGuestsCard({ bookingId }: { bookingId: string }) {
  const [data, setData] = useState<{ guests: FamilyGuest[]; hotel_room_number: string | null; total_bags: number | null } | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    let alive = true
    const k = sessionStorage.getItem('bagdrop_admin_key') ?? ''
    fetch(`/api/admin/bookings/${bookingId}/family-guests`, { headers: { 'x-admin-key': k }, cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).then(d => { if (alive && d) setData(d) }).catch(() => {})
    return () => { alive = false }
  }, [bookingId])
  if (!data || data.guests.length < 2) return null
  return (
    <div className="no-print mx-auto mt-6 max-w-3xl overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
      <button type="button" onClick={() => setOpen(o => !o)} className="flex w-full items-center justify-between px-6 py-4 text-left">
        <span className="text-sm font-bold text-gray-800">Family Booking — {data.guests.length} guests · {data.total_bags ?? data.guests.reduce((n, g) => n + g.bags_count, 0)} bags</span>
        <span className="text-xs text-gray-500">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <div className="overflow-x-auto border-t border-gray-100 px-6 py-4 text-sm">
          {data.hotel_room_number && <p className="mb-3 text-xs text-gray-600">Room number: <b>{data.hotel_room_number}</b></p>}
          <table className="w-full text-left text-xs">
            <thead><tr className="text-gray-500"><th className="py-1 pr-2">Guest</th><th className="pr-2">Contact</th><th className="pr-2">Bags</th><th>Bag IDs / details</th></tr></thead>
            <tbody>
              {data.guests.map(g => (
                <tr key={g.id} className="border-t border-gray-100 align-top">
                  <td className="py-1.5 pr-2 font-medium text-gray-800">{g.guest_name}{g.is_lead ? ' (Lead)' : ''}</td>
                  <td className="pr-2 text-gray-600">{[g.mobile_number, g.email].filter(Boolean).join(' · ') || '—'}</td>
                  <td className="pr-2">{g.bags_count}</td>
                  <td className="text-gray-500">
                    {g.bag_labels.join(', ') || 'Generated on confirmation'}
                    {(g.bag_details ?? []).map((d, k) => <div key={k} className="text-[11px] text-gray-400">{d}</div>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}


// Presents a lead's RETURN quote as if it were the lead's primary quote, so the
// whole page (quote document, workflow, payments) can render the return
// journey as an independent quotation. Never written back to the server.
function toReturnView(l: Lead): Lead {
  return {
    ...l,
    quote_number:        l.return_quote_number,
    zoho_estimate_number: l.return_quote_number,
    quote_line_items:    l.return_quote_line_items,
    quote_total:         l.return_quote_total,
    quote_subtotal:      l.return_quote_subtotal,
    quote_tax:           l.return_quote_tax,
    quote_date:          l.return_quote_date,
    quote_discount_pct:  l.return_discount_pct,
    quote_discount_amt:  l.return_discount_amt,
    quote_notes:         l.return_quote_notes,
    quote_subject:       (l.return_from_city && l.return_to_city) ? `Transportation of Bags From ${l.return_from_city} to ${l.return_to_city}` : null,
    from_city:           l.return_from_city ?? l.to_city,
    to_city:             l.return_to_city ?? l.from_city,
    bags_count:          l.return_bags_count ?? l.bags_count,
    pickup_date:         l.return_pickup_date ?? null,
    pickup_time:         l.return_pickup_time ?? null,
    pickup_address:      l.return_pickup_address ?? l.drop_address,
    drop_address:        l.return_drop_address ?? l.pickup_address,
    delivery_date:       l.return_delivery_date ?? null,
    booking_id:          l.return_booking_id,
    // Hide the "Add Return Quote" CTA / Return card / combined total — this
    // page IS the return quotation.
    return_quote_number: null,
    return_booking_id:   null,
  }
}

export default function QuoteViewPage() {
  const { lead_id } = useParams<{ lead_id: string }>()
  const router = useRouter()
  // ?leg=return opens the RETURN journey as its own, fully separate quotation:
  // its own quote data, its own (-R) booking, its own payment proof / payment
  // received / workflow. Nothing here is shared with the onward quotation.
  const isReturnLeg = useSearchParams().get('leg') === 'return'

  const [key, setKey]         = useState('')
  const [lead, setLead]       = useState<Lead | null>(null)
  const [booking, setBooking] = useState<Booking | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState('')

  const [downloading,     setDownloading]     = useState(false)
  const [sendingIndemnity, setSendingIndemnity] = useState(false)
  const [indemnityLink,    setIndemnityLink]    = useState<string | null>(null)
  const [indemnityDocs,        setIndemnityDocs]        = useState<IndemnityDocsResponse | null>(null)
  const [indemnityDocsLoading, setIndemnityDocsLoading] = useState(false)
  const [indemnityReviewNote,  setIndemnityReviewNote]  = useState('')
  const [reviewingIndemnity,   setReviewingIndemnity]   = useState<string | null>(null)
  const [invoice,         setInvoice]         = useState<Invoice | null>(null)
  const [genInvoice,      setGenInvoice]      = useState(false)
  const [resendingEmail,  setResendingEmail]  = useState(false)
  // Optional admin remark for the invoice — Booking Workflow's
  // "Generate Invoice" step (founder spec, 2026-08-21). Also editable
  // after the fact via the small pencil on the Invoice Card below.
  const [invoiceRemark,      setInvoiceRemark]      = useState('')
  const [editingInvoiceNote, setEditingInvoiceNote] = useState(false)
  const [invoiceNoteDraft,   setInvoiceNoteDraft]   = useState('')
  const [savingInvoiceNote,  setSavingInvoiceNote]  = useState(false)

  // Workflow action states
  const [acting, setActing]                     = useState<string | null>(null)
  const [actionSuccess, setActionSuccess]       = useState<string | null>(null)
  const [actionError, setActionError]           = useState<string | null>(null)
  // Which workflow step's manual WhatsApp message was last opened (UI hint only).

  // Test Mode toggle (Founder spec 2026-09-22) — see doToggleTestMode below.
  const [togglingTestMode, setTogglingTestMode] = useState(false)
  const [paymentRef, setPaymentRef]             = useState('')
  // How the customer paid (Step 6). 'cash' = paid in person at the office.
  const [paymentMethod, setPaymentMethod]       = useState<'upi' | 'cash'>('upi')
  const [showPaymentInput, setShowPaymentInput] = useState(false)
  const [upiId, setUpiId]                       = useState('')
  const [rejectReason, setRejectReason]         = useState('')
  const [rejectComment, setRejectComment]       = useState('')
  const [showRejectForm, setShowRejectForm]     = useState(false)

  // Back button state
  const [backOpen, setBackOpen]     = useState(false)
  const [backReason, setBackReason] = useState('')
  const [historicalOpen, setHistoricalOpen]     = useState(false)
  const [historicalReason, setHistoricalReason] = useState('')

  // Admin Approve — one shared toggle covering every workflow step's
  // action button below (Confirm Booking, Schedule Pickup, Bags Picked Up,
  // In Transit, Out for Delivery, Delivered, Completed, etc.), rather than
  // a separate checkbox per button. When on, patchBooking() adds
  // admin_approve:true to any status-changing call, which the API
  // (app/api/admin/bookings/[id]/route.ts) uses to update the workflow
  // status/history without sending the customer a WhatsApp/email for it.
  // Does not affect non-status actions (e.g. Send Indemnity Bond, which
  // uses its own dedicated endpoint, not patchBooking).
  const [adminApproveMode, setAdminApproveMode] = useState(false)

  // Correct Payment Status — until now there was no way to undo a mistaken
  // "Mark Payment Received" (e.g. staff clicked Payment Received for a
  // client whose payment hadn't actually come in yet). This edits
  // bookings.payment_status directly via PATCH, independent of `status`,
  // so it never touches the booking-workflow funnel stage — matches the
  // founder's rule that payment state and workflow state are separate.
  const [editingPaymentStatus, setEditingPaymentStatus] = useState(false)
  const [paymentStatusDraft, setPaymentStatusDraft]     = useState('pending')
  const [savingPaymentStatus, setSavingPaymentStatus]   = useState(false)

  async function doCorrectPaymentStatus() {
    setSavingPaymentStatus(true)
    const ok = await patchBooking('correct_payment_status', { payment_status: paymentStatusDraft })
    setSavingPaymentStatus(false)
    if (ok) setEditingPaymentStatus(false)
  }

  // Payment proof upload (Booking Workflow spec items 1–3)
  // Multiple files per submission (2026-09-14 fix — was a single File,
  // silently dropping every screenshot after the first). See the matching
  // <input multiple> below and doUploadPaymentProof's form.append loop.
  const [proofFiles, setProofFiles]         = useState<File[]>([])
  // Explicit "amount received" field (2026-09-14 fix for the WhatsApp
  // "Payment Amount: ₹0.00" bug) — pre-filled from outstandingAmount below
  // (same default the old hardcoded send used) but now editable, so a
  // payment can be recorded correctly even when outstandingAmount alone
  // would compute to 0 (e.g. an additional/extra payment on a booking the
  // ledger already shows as fully paid) or when it's a genuine PARTIAL
  // amount smaller than the full outstanding balance. Empty string means
  // "use the outstandingAmount default" — see the input's value binding.
  const [proofAmount, setProofAmount]       = useState('')
  const [uploadingProof, setUploadingProof] = useState(false)
  // Screenshots already saved on this booking's payments, and the payment that
  // "Add more screenshots" adds to (used when the upload below was not made on this page).
  const [savedProofs, setSavedProofs]           = useState<ProofFile[]>([])
  const [latestPaymentId, setLatestPaymentId]   = useState<string | null>(null)
  const [proofMsg, setProofMsg]             = useState<string | null>(null)
  const [proofErr, setProofErr]             = useState<string | null>(null)
  const [verifyingProof, setVerifyingProof] = useState<'approve' | 'reject' | null>(null)

  // Double-submit guard for Mark Payment Received (see doMarkPaymentReceived
  // below — 2026-08-24 fix). The payments-ledger POST fires before
  // patchBooking() sets `acting`, so the button's disabled={!!acting} guard
  // alone didn't cover the window between a fast double-click and that
  // state update — two clicks in that window both read the same stale
  // outstandingAmount and each created their own 'paid' payments row,
  // double-counting Total Paid (root cause of a booking showing Paid ₹10,500
  // against a ₹5,250 quote — two ₹5,250 rows instead of one). A ref is used
  // for the actual gate (checked-and-set synchronously, before any await —
  // unlike state, it can't lag behind a second click that lands before
  // React re-renders); the state mirror is just for disabling the button.
  const submittingPaymentRef = useRef(false)
  const [submittingPayment, setSubmittingPayment] = useState(false)

  // Send Quote via WhatsApp — generating the PDF (2026-08-24, see
  // doSendQuoteWhatsApp below) takes a moment, so this drives the button's
  // "Generating PDF…" state.
  const [sendingQuoteWhatsApp, setSendingQuoteWhatsApp] = useState(false)

  // Independent Return Quote send/accept/reject state (Founder spec
  // 2026-09-22, "Separate Onward and Return Quotations") — deliberately
  // separate from the primary quote's state above, so acting on one
  // quote's UI never touches the other's.
  const [sendingReturnQuoteWhatsApp, setSendingReturnQuoteWhatsApp] = useState(false)
  const [returnQuoteActing, setReturnQuoteActing]   = useState<string | null>(null)
  const [returnQuoteError, setReturnQuoteError]     = useState<string | null>(null)

  // Outstanding Amount (spec item 14) — booking total minus the sum of
  // this booking's actually-approved ('paid') payments rows. Recomputed
  // fresh from the payments ledger every time, never manually decremented,
  // so a payment can't be double-counted and a pending/rejected payment
  // never reduces it. Rejected/pending_verification payments are excluded
  // automatically since only payment_status === 'paid' is summed.
  const [paidTotal, setPaidTotal] = useState(0)
  const [overpayFix, setOverpayFix] = useState<{ id: string; amount: number } | null>(null)
  // An already-approved payment-proof upload (payment_method === 'upload',
  // payment_status === 'paid') that hasn't yet been converted into a real
  // ledger entry — see doMarkPaymentReceived below (2026-08-26 fix). Kept
  // separately from paidTotal because countsTowardTotalPaid deliberately
  // EXCLUDES this row from the ledger sum (Task 2026-08-24: a proof upload
  // is "verification only"), which means outstandingAmount below never
  // drops to 0 just because Accounts approved a proof — it still shows the
  // full amount as owed. That's correct for Outstanding Amount itself, but
  // it silently invited a second, genuinely duplicate payments row: an
  // admin who uploads-then-approves proof BEFORE ever clicking "Mark
  // Payment Received" would see the full amount still outstanding and
  // click it anyway, creating a second 'paid' row for money already
  // confirmed once (exactly the BDP-2026-0008/0009 and 0006/0007 pairs
  // the founder flagged from the Payments tab). Only ever set to an
  // UNCONVERTED upload row — once converted (see below), its
  // payment_method is no longer 'upload', so it naturally stops matching.
  const [convertibleUploadPayment, setConvertibleUploadPayment] = useState<{ id: string; amount: number } | null>(null)
  // Bumped after doMarkPaymentReceived creates a new payments row, so this
  // effect re-fetches immediately instead of waiting for some other field
  // (like payment_verification_status) to happen to change too.
  const [paymentRefreshTick, setPaymentRefreshTick] = useState(0)
  useEffect(() => {
    if (!booking?.id || !key) { setPaidTotal(0); setConvertibleUploadPayment(null); setSavedProofs([]); setLatestPaymentId(null); return }
    fetch(`/api/admin/payments?booking_id=${booking.id}&key=${encodeURIComponent(key)}`)
      .then(r => r.json())
      .then(d => {
        const payments = (d.payments ?? []) as { id: string; amount: number; payment_status: string; payment_method?: string | null; proof_url?: string | null; attachments?: { url: string; filename: string; type: string }[] | null }[]
        setSavedProofs(allScreenshots({ attachments: payments.flatMap(p => p.attachments ?? []), proof_files: collectProofFiles(payments) }))
        setLatestPaymentId(payments[0]?.id ?? null)
        // countsTowardTotalPaid excludes payment_method === 'upload' rows —
        // a payment-proof screenshot is a verification record, never a
        // ledger entry, even once approved (see lib/payment-ledger.ts).
        const sum = payments
          .filter(countsTowardTotalPaid)
          .reduce((acc, p) => acc + (Number(p.amount) || 0), 0)
        setPaidTotal(sum)
        const paidRows = payments.filter(countsTowardTotalPaid)
        setOverpayFix(paidRows.length === 1 ? { id: paidRows[0].id, amount: Number(paidRows[0].amount) || 0 } : null)
        const convertible = payments.find(p => p.payment_method === 'upload' && p.payment_status === 'paid' && Number(p.amount) > 0)
        setConvertibleUploadPayment(convertible ? { id: convertible.id, amount: Number(convertible.amount) } : null)
      })
      .catch(() => { setPaidTotal(0); setConvertibleUploadPayment(null) })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking?.id, booking?.payment_verification_status, paymentRefreshTick, key])
  // The booking's Total always equals THIS quotation's amount. Older combined-journey handling left a
  // booking at onward + return; show/charge only this quotation's amount (the saved total is also
  // corrected in the database when the page loads).
  const bookingTotal = (() => {
    const bt = Number(booking?.total_amount) || 0
    const qt = Number(lead?.quote_total) || 0
    if (!booking || qt <= 0 || (booking as { billing_type?: string }).billing_type === 'foc') return bt
    if (isReturnLeg) return qt
    const rt = Number(lead?.return_quote_total) || 0
    return rt > 0 && Math.abs(bt - (qt + rt)) < 0.5 ? qt : bt
  })()
  const outstandingAmount = Math.max(0, bookingTotal - paidTotal)

  // ── Load data ─────────────────────────────────────────────────────

  const loadAll = useCallback(async (adminKey: string) => {
    // Instant paint from the hover-prefetch cache (see Leads table), then
    // refresh from the server below. Cache is single-use so edits are never stale.
    let usedCache = false
    try {
      const ck = 'bagdrop_quote_pre:' + lead_id
      const raw = sessionStorage.getItem(ck)
      if (raw && !isReturnLeg) {
        sessionStorage.removeItem(ck)
        const c = JSON.parse(raw)
        if (Date.now() - c.t < 60000 && c.d?.lead) {
          setLead(c.d.lead as Lead)
          if (c.d.booking) {
            setBooking(c.d.booking as Booking)
            if (c.d.invoices?.[0]) setInvoice(c.d.invoices[0] as Invoice)
          }
          setLoading(false)
          usedCache = true
        }
      }
    } catch { /* ignore */ }
    if (!usedCache) setLoading(true)
    setError('')
    try {
      // 1. Lead + linked booking + invoice in ONE request (was three
      //    sequential round-trips: lead → booking → invoice).
      const lr = await fetch(`/api/admin/leads/${lead_id}?key=${encodeURIComponent(adminKey)}&include=booking,invoice`)
      const ld = await lr.json().catch(() => ({}))
      if (!lr.ok || !ld.lead) {
        setError(lr.status === 404 ? 'Lead not found' : (ld.error ?? `Could not load quote (HTTP ${lr.status})`))
        setLoading(false)
        return
      }
      const l: Lead = ld.lead
      if (isReturnLeg) {
        if (!l.return_quote_number || !l.return_booking_id) {
          setError('This inquiry has no return quotation.')
          setLoading(false)
          return
        }
        setLead(toReturnView(l))
        const rb = await fetch(`/api/admin/bookings/${l.return_booking_id}?key=${encodeURIComponent(adminKey)}`)
          .then(r => r.json()).catch(() => ({}))
        let rbk = (rb.booking ?? rb) as Booking
        // The return booking's Total must equal the RETURN quotation amount. Older combined-journey
        // handling left it at onward+return, so correct it to the quotation total.
        const rqt = Number(l.return_quote_total) || 0
        if (rqt > 0 && (rbk as { billing_type?: string }).billing_type !== 'foc' && Math.abs((Number(rbk.total_amount) || 0) - rqt) > 0.5) {
          await fetch(`/api/admin/bookings/${l.return_booking_id}?key=${encodeURIComponent(adminKey)}`, {
            method: 'PATCH', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ total_amount: rqt }),
          }).catch(() => {})
          rbk = { ...rbk, total_amount: rqt } as Booking
        }
        setBooking(rbk)
        const ri = await fetch(`/api/admin/invoices?booking_id=${l.return_booking_id}&key=${encodeURIComponent(adminKey)}`)
          .then(r => r.json()).catch(() => ({}))
        setInvoice(ri.invoices?.[0] ? (ri.invoices[0] as Invoice) : null)
        setLoading(false)
        return
      }
      setLead(l)

      let foundBooking: Booking | null = (ld.booking as Booking | null) ?? null
      if (foundBooking) {
        setBooking(foundBooking)
        if (ld.invoices?.[0]) setInvoice(ld.invoices[0] as Invoice)
      } else if (!l.booking_id) {
        // Fallback: lead has no booking_id stored but a booking may still
        // reference it (created after quote generation).
        const bd = await fetch(`/api/admin/bookings?lead_id=${l.id}&key=${encodeURIComponent(adminKey)}`)
          .then(r => r.json()).catch(() => ({}))
        foundBooking = bd.booking ?? null
        if (foundBooking) {
          setBooking(foundBooking)
          // Back-fill booking_id on lead in DB (fire-and-forget)
          fetch(`/api/admin/leads/${l.id}`, {
            method:  'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify({ booking_id: foundBooking.id, key: adminKey }),
          }).catch(() => {})
          fetch(`/api/admin/invoices?booking_id=${foundBooking.id}&key=${encodeURIComponent(adminKey)}`)
            .then(r => r.json())
            .then(id => { if (id.invoices?.[0]) setInvoice(id.invoices[0] as Invoice) })
            .catch(() => {})
        }
      }
      setLoading(false)
    } catch {
      setError('Network error while loading this quote. Please retry.')
      setLoading(false)
    }
  }, [lead_id, isReturnLeg])

  useEffect(() => {
    const k = sessionStorage.getItem('bagdrop_admin_key') ?? ''
    setKey(k)
    if (!k) { setError('Unauthorized — please log in to admin panel'); setLoading(false); return }
    loadAll(k)
    // Load UPI ID for payment QR
    fetch('/api/admin/settings?key=' + encodeURIComponent(k))
      .then(r => r.json())
      .then(d => { if (d.settings?.payment_upi) setUpiId(d.settings.payment_upi) })
      .catch(() => {})
  }, [loadAll])

  // Live status sync (2026-12-23): the auto-send quote moves the booking to Quote Sent in the
  // background, but a page already open on "Quote Created" stayed stale, so the team re-sent the
  // quote from the workflow and the customer got it twice. While the booking is still before
  // Quote Sent, quietly re-check its status every 15s and jump the workflow forward when the
  // auto-send (or a teammate) has already sent it.
  const bookingStatusNow = booking?.status
  useEffect(() => {
    if (isReturnLeg || !key || !bookingStatusNow) return
    if (!['quote_created', 'inquiry', 'new_inquiry'].includes(bookingStatusNow)) return
    const t = setInterval(async () => {
      if (document.hidden || acting || sendingQuoteWhatsApp) return
      try {
        const r = await fetch(`/api/admin/leads/${lead_id}?key=${encodeURIComponent(key)}&include=booking`)
        const d = await r.json().catch(() => ({}))
        const fresh = d?.booking as Booking | null | undefined
        if (fresh && fresh.status && fresh.status !== bookingStatusNow) {
          setBooking(prev => prev ? { ...prev, ...fresh } : prev)
        }
      } catch { /* ignore — next tick retries */ }
    }, 15000)
    return () => clearInterval(t)
  }, [isReturnLeg, key, bookingStatusNow, lead_id, acting, sendingQuoteWhatsApp])

  // ── PDF Download ──────────────────────────────────────────────────

  async function downloadPDF() {
    if (!lead || downloading) return
    setDownloading(true)
    try {
      const qn         = lead.quote_number ?? lead.zoho_estimate_number ?? lead.lead_number
      const lineItems  = lead.quote_line_items ?? []
      const subtotal   = lead.quote_subtotal   ?? lineItems.reduce((s, i) => s + i.amount, 0)
      const taxTotal   = lead.quote_tax        ?? Math.round(subtotal * 5) / 100
      const grandTotal = lead.quote_total      ?? (subtotal + taxTotal)

      const { pdf }                        = await import('@react-pdf/renderer')
      const { default: QuotePDF }          = await import('./QuotePDF')

      const blob = await pdf(
        QuotePDF({
          quoteNumber:   qn,
          quoteDate:     lead.quote_date,
          expiryDate:    lead.quote_expiry_date,
          leadNumber:    lead.lead_number,
          salesperson:   lead.salesperson_name,
          agentName:     lead.agent_name,
          subject:       lead.quote_subject,
          customerName:  formatCustomerName(lead.title, lead.name) || lead.name,
          customerPhone: lead.phone,
          customerEmail: lead.email,
          businessName:  lead.customer_type === 'business' ? lead.business_name : null,
          fromCity:      lead.from_city,
          toCity:        lead.to_city,
          bagsCount:     lead.bags_count,
          pickupDate:    lead.pickup_date,
          pickupTime:    lead.pickup_time,
          deliveryDate:  lead.delivery_date,
          flightNumber:  lead.flight_number,
          pnr:           lead.pnr,
          pickupAddress: lead.pickup_address,
          dropAddress:   lead.drop_address,
          lineItems,
          subtotal,
          discountAmt:  lead.quote_discount_amt ?? undefined,
          discountPct:  lead.quote_discount_pct ?? undefined,
          tax:          taxTotal,
          total:        grandTotal,
          notes:        lead.quote_notes,
          terms:        lead.quote_terms,
          isFOC:        lead.billing_type === 'foc',
          // Founder spec 2026-09-22 ("Separate Onward and Return
          // Quotations") — this button now always downloads the ONWARD
          // leg only, never combined with Journey 2/Return. The Return
          // Journey Quote card further down the page has its own
          // "Download Return PDF" button (leg=return, via
          // /api/admin/leads/[id]/quote-pdf) for the return leg's own
          // standalone document. journeyBadge only renders (small
          // "ONWARD JOURNEY" tag) when a companion return quote exists,
          // so a plain one-way quote's PDF is visually unchanged.
          journeyBadge: lead.return_quote_number ? 'onward' as const : undefined,
        })
      ).toBlob()

      const url  = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href     = url
      link.download = `${qn}.pdf`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
    } catch (e) {
      console.error('PDF generation failed:', e)
      alert('PDF generation failed. Try the Print button instead.')
    } finally {
      setDownloading(false)
    }
  }

  // ── Workflow actions ──────────────────────────────────────────────

  // Return Trip round-trips are billed as ONE combined payment (founder
  // decision), so the return-leg booking's status/payment fields must
  // stay in lockstep with the primary booking's — never mirror anything
  // that triggers a customer-facing side effect (quote/payment emails,
  // driver details, etc.), only the underlying status/payment fields
  // themselves, so this never causes a duplicate email/WhatsApp/invoice.
  const MIRROR_TO_RETURN_FIELDS = [
    'status', 'payment_status', 'payment_reference',
    'rejection_reason', 'rejection_comment', 'approved_without_payment',
  ] as const

  // Opens the pre-filled WhatsApp Web chat exactly like the original (working)
  // flow: window.open('https://web.whatsapp.com/send?phone=…&text=…').
  // The message is also copied as a safety net.
  // International customers only (Meta blocks the automatic WhatsApp from the business
  // number for non-Indian numbers). Open the tab INSIDE the click, before any await, so
  // the pop-up blocker allows it; goWhatsAppWeb then points it at the pre-filled chat.
  function isIntlCustomer(phone: string | null | undefined): boolean {
    const d = waDigits(phone)
    return !!d && parseStoredPhone(phone).dialCode !== '91'
  }
  function openBlankTab(): Window | null {
    try { return window.open('about:blank', '_blank') } catch { return null }
  }
  function goWhatsAppWeb(tab: Window | null, digits: string, text: string) {
    try { void navigator.clipboard?.writeText(text).catch(() => {}) } catch { /* ignore */ }
    const url = `https://web.whatsapp.com/send?phone=${digits}&text=${encodeURIComponent(text)}`
    if (tab && !tab.closed) { tab.location.href = url; return }
    const w = window.open(url, '_blank')
    if (!w) setActionError('Browser blocked the WhatsApp Web tab — allow pop-ups for bagdrop.co (icon at right of address bar) and click again. The message is copied to your clipboard.')
  }

  async function patchBooking(actionKey: string, payload: Record<string, unknown>, waMessage?: string, preTab?: Window | null): Promise<boolean> {
    if (!booking || !key) return false
    setActing(actionKey)
    setActionSuccess(null)
    setActionError(null)
    // WhatsApp Web flow: open the tab NOW (inside the click, before any await)
    // so the pop-up blocker allows it; point it at the message once saved.
    const newStatus = typeof payload.status === 'string' ? payload.status : ''
    // 2026-11-06: customer WhatsApp now goes out automatically through Fast2SMS
    // (server-side lifecycle template) — no WhatsApp Web tab / manual send.
    // International numbers can't receive that automatic WhatsApp, so for them (only) every
    // customer-facing step hands over to WhatsApp Web with the message pre-filled.
    const INTL_WA_STATUSES = ['accepted', 'payment_pending', 'payment_received', 'confirmed', 'pickup_scheduled',
      'indemnity_bond_signed', 'picked_up', 'in_transit', 'out_for_delivery', 'delivered']
    const wantsWaTab = isIntlCustomer(booking.customer_phone) && !adminApproveMode &&
      (!!preTab || INTL_WA_STATUSES.includes(newStatus))
    let waTab: Window | null = preTab ?? null
    if (wantsWaTab && !waTab) waTab = openBlankTab()
    if (!wantsWaTab && waTab) { waTab.close(); waTab = null }
    // Admin Approve toggle — only meaningful for calls that actually change
    // `status`; harmless to include otherwise since the API only reads it
    // inside the status-change branch.
    const finalPayload = (adminApproveMode && 'status' in payload)
      ? { ...payload, admin_approve: true }
      : payload
    try {
      const r = await fetch(`/api/admin/bookings/${booking.id}?key=${encodeURIComponent(key)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(finalPayload),
      })
      const d = await r.json().catch(() => ({}))
      if (r.ok) {
        setBooking(prev => prev ? { ...prev, ...(d.booking ?? payload) } : prev)
        setActionSuccess(actionKey)
        setTimeout(() => setActionSuccess(null), 4000)
        // Tell the admin if the automatic customer WhatsApp did not go out.
        // International numbers can't receive the automatic WhatsApp from the business number — that is
        // expected, so it is not shown as an error (email still goes out). Indian failures still show.
        if (d.whatsapp?.attempted && !d.whatsapp.success) {
          if (!String(d.whatsapp.error ?? '').startsWith('meta (international)')) {
            setActionError(`Status saved, but the customer WhatsApp failed: ${d.whatsapp.error ?? 'unknown error'}. Use the Resend button to retry.`)
          }
        } else if (d.whatsapp?.notice) {
          setActionError(d.whatsapp.notice)
        }
        if (wantsWaTab) {
          const merged = { ...booking, ...(d.booking ?? {}) }
          const fmtRsW = (n: unknown) => '₹' + Math.round(Number(n ?? 0)).toLocaleString('en-IN')
          const custName = formatCustomerName(lead?.title, lead?.name) || lead?.name || 'Customer'
          const upiForMsg = upiId || 'BAGDROP1717@IOB'
          const text = waMessage ?? (newStatus === 'payment_pending'
            ? [`Dear ${custName},`, '',
               `Your Bagdrop booking ${merged.tracking_id} is ready for payment.`, '',
               `Amount: ${fmtRsW(merged.total_amount)}`,
               `UPI ID: ${upiForMsg}`,
               `Scan & pay (QR): https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(`upi://pay?pa=${upiForMsg}&pn=Bagdrop&am=${Math.round(Number(merged.total_amount ?? 0))}&cu=INR&tn=${merged.tracking_id}`)}`, '',
               'After paying, please reply with a screenshot of the payment confirmation.', '',
               'Thank you for choosing Bagdrop.'].join('\n')
            : newStatus === 'accepted'
            ? [`Dear ${custName},`, '',
               `Thank you for accepting the quote for booking ${merged.tracking_id}.`, '',
               'We will share the payment details shortly.', '',
               'Thank you for choosing Bagdrop.'].join('\n')
            : isWorkflowWhatsAppStep(newStatus)
            ? buildWorkflowWhatsAppText(newStatus, {
                tracking_id: merged.tracking_id, title: lead?.title ?? null, customer_name: lead?.name ?? null,
                customer_phone: merged.customer_phone, from_city: lead?.from_city, to_city: lead?.to_city,
                total_bags: lead?.bags_count, total_amount: merged.total_amount,
                pickup_date: lead?.pickup_date, pickup_time: lead?.pickup_time, pickup_address: lead?.pickup_address,
                delivery_date: lead?.delivery_date, service_type: merged.service_type,
              })
            : '')
          if (d.whatsapp?.success || !text) { waTab?.close() }
          else goWhatsAppWeb(waTab, waDigits(merged.customer_phone), text)
        }

        // Keep the linked return-leg booking's status/payment fields in
        // sync. Without this, that booking sits frozen at whatever status
        // it was created with forever — nothing else in the UI ever
        // touches it — which makes it permanently invisible on the
        // Payments tab (that page only shows bookings at 'confirmed' or
        // later) even while its share of the round-trip payment is
        // genuinely still outstanding. Best-effort/non-blocking: never
        // let this fail the primary action the admin actually clicked.
        // Onward and Return are separate quotations now (founder, 2026-11-14):
        // never mirror status/payment onto the return booking.
        if (false as boolean && lead?.return_booking_id) {
          const mirrorPayload: Record<string, unknown> = {}
          for (const f of MIRROR_TO_RETURN_FIELDS) {
            if (f in payload) mirrorPayload[f] = payload[f]
          }
          if (Object.keys(mirrorPayload).length > 0) {
            fetch(`/api/admin/bookings/${lead.return_booking_id}?key=${encodeURIComponent(key)}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(mirrorPayload),
            }).catch(() => {})
          }
        }

        // Keep leads.payment_status (the separate manually-toggled
        // Pending/Received badge on the Leads tab) in sync with the
        // booking's real payment_status here. Without this, marking a
        // booking's payment received in the normal workflow never updates
        // that badge — it only ever changes via someone clicking it
        // directly on the Leads tab — so a fully paid booking can sit
        // showing "Pending" there indefinitely, which is confusing and
        // was mistaken for a Payments-tab bug (the Payments tab itself
        // was already correct; this badge just never caught up to it).
        if (!isReturnLeg && lead?.id && 'payment_status' in payload) {
          const mappedLeadStatus = payload.payment_status === 'paid' ? 'received' : 'pending'
          fetch(`/api/admin/leads/${lead.id}?key=${encodeURIComponent(key)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ payment_status: mappedLeadStatus }),
          }).catch(() => {})
          setLead(prev => prev ? { ...prev, payment_status: mappedLeadStatus } : prev)
        }

        return true
      } else {
        waTab?.close()
        setActionError(d.error ?? 'Action failed')
        return false
      }
    } catch { waTab?.close(); setActionError('Network error'); return false }
    finally { setActing(null) }
  }

  // ── Invoice generation + email ────────────────────────────────────

  async function generateAndSendInvoice(bookingId: string, sendEmail = true, notes?: string) {
    if (!key) return
    setGenInvoice(true)
    try {
      const r = await fetch('/api/admin/invoices', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': key },
        body: JSON.stringify({
          booking_id: bookingId,
          send_email: sendEmail,
          // Optional admin remark — Booking Workflow's "Generate Invoice"
          // step (founder spec, 2026-08-21). Only sent when non-empty so an
          // already-saved remark on a re-generate isn't accidentally wiped
          // (the backend also falls back to the existing value either way).
          ...(notes?.trim() ? { notes: notes.trim() } : {}),
        }),
      })
      const d = await r.json().catch(() => ({}))
      if (r.ok && d.invoice) setInvoice(d.invoice as Invoice)
    } catch (e) { console.error('[generateAndSendInvoice]', e) }
    finally { setGenInvoice(false) }
  }

  async function resendInvoiceEmail() {
    if (!invoice || !key) return
    setResendingEmail(true)
    try {
      const r = await fetch('/api/admin/invoices', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': key },
        body: JSON.stringify({ booking_id: invoice.booking_id, send_email: true }),
      })
      const d = await r.json().catch(() => ({}))
      if (r.ok && d.invoice) setInvoice(d.invoice as Invoice)
    } catch {}
    finally { setResendingEmail(false) }
  }

  // ── Step-gated workflow functions ─────────────────────────────────

  // Destination-airport bookings (Doorstep→Airport, Airport→Airport) get the
  // extra "Driver Details Shared" step inserted between Out for Delivery and
  // Delivered — STATUS_STEPS and STATUS_ORDER below are derived from this
  // per booking, so no other service type is affected. Founder spec
  // (2026-08-22): hidden for Airport→Doorstep and Doorstep→Doorstep, since
  // those deliver to the customer's door rather than requiring the customer
  // to meet the driver at an airport. See lib/service-type.ts for the exact
  // service_type values this checks (including legacy aliases) and the
  // flagged assumption about the public form's generic 'airport-delivery'
  // category.
  const showDriverDetailsStep = shouldShowDriverDetailsStep(booking?.service_type)
  const steps       = buildStatusSteps(showDriverDetailsStep)
  // Progress strip shows the steps in two balanced rows so every label has room.
  const cols        = Math.ceil(steps.length / 2)
  const statusOrder = buildStatusOrder(showDriverDetailsStep)

  // Driver Details Shared form state — defaults from whatever's already
  // saved on the booking (e.g. if a previous attempt failed validation).
  // Simplified to just name + phone — no vehicle/location/flight fields.
  const [driverName,      setDriverName]      = useState('')
  const [driverPhone,     setDriverPhone]     = useState('')       // national digits only
  const [driverCountryIso2, setDriverCountryIso2] = useState('IN')
  const [savingDriver,    setSavingDriver]    = useState(false)
  const [driverSaveMsg,   setDriverSaveMsg]   = useState<string | null>(null)

  useEffect(() => {
    if (!booking) return
    setDriverName(booking.driver_name ?? '')
    // Re-parses the stored E.164 string so the correct flag/dial code shows
    // automatically instead of always assuming India.
    const parsed = parseStoredPhone(booking.driver_phone)
    setDriverPhone(booking.driver_phone_national || parsed.nationalNumber)
    setDriverCountryIso2(booking.driver_phone_country_code || parsed.iso2)
  }, [booking])

  // Deliberately checks the PERSISTED booking fields, not the live
  // driverName/driverPhone draft state. Using the draft state here caused a
  // bug: as soon as the admin typed a name and even a single phone digit,
  // both draft fields briefly became non-empty, this flipped true mid-typing,
  // and the form JSX below (gated on driverAssigned) swapped out from under
  // the phone input to the read-only "assigned" summary view -- looking
  // exactly like "the field freezes after the first digit" (the input never
  // froze; it was unmounted). Only flip to the assigned/summary view once
  // Save Driver Details has actually succeeded and booking reflects it.
  const driverAssigned = !!(booking?.driver_name?.trim() && booking?.driver_phone?.trim())

  async function doSaveDriverDetails() {
    if (!driverName.trim() || !driverPhone.trim()) {
      setDriverSaveMsg(null)
      return
    }
    setSavingDriver(true); setDriverSaveMsg(null)
    const ok = await patchBooking('save_driver_details', {
      driver_name:  driverName,
      driver_phone: toE164(driverPhone, driverCountryIso2),
      driver_phone_country_code: driverCountryIso2,
      driver_phone_national:     driverPhone.trim(),
    })
    setSavingDriver(false)
    if (ok) { setDriverSaveMsg('Driver details saved.') }
  }

  // Helper: is booking at or past a given status in the linear sequence?
  function atOrPast(targetStatus: string): boolean {
    if (!booking) return false
    const cur = statusOrder.indexOf(booking.status)
    const tgt = statusOrder.indexOf(targetStatus)
    return cur >= tgt
  }

  // Helper: is booking exactly at a status (or one of a list)?
  function atStatus(...statuses: string[]): boolean {
    return statuses.includes(booking?.status ?? '')
  }

  // "Payment screenshots" card: once a proof has been uploaded, or any time from Confirmed
  // on, as long as there is a payment to add to. Before that the proof card has the upload.
  const showAddProofs = !!addProofsTo && (
    atOrPast('confirmed') ||
    (atStatus('payment_received', 'payment_approved') && ['pending_verification', 'verified'].includes(booking?.payment_verification_status ?? ''))
  )

  // Stepper-only "done" check for the two Invoice circles, which now sit
  // at the end of the visual step list (after Completed) but are no longer
  // real statuses a new booking's status ever equals — invoice generation
  // was decoupled from the status machine so it can fire after 'completed'
  // (a locked/terminal status) without a status change. Driven by the
  // invoice record itself instead of statusOrder position. Old bookings
  // still sitting at a literal 'invoice_generated'/'invoice_sent' status
  // from before that change still read correctly here too, since their
  // invoice was already generated in the same action that set that status.
  // Every other step key falls through to the normal atOrPast index check.
  function stepIsAtOrPast(key: string): boolean {
    if (key === 'invoice_generated') return !!invoice
    if (key === 'invoice_sent')      return !!invoice?.sent_email
    return atOrPast(key)
  }

  // Companion "current" check for the same two keys — matches exactly the
  // condition each invoice action card below uses to decide it should show
  // (atStatus('completed') && !invoice, and atStatus('completed') && !!invoice
  // respectively), so the orange "you are here" ring lines up with whichever
  // card is actually visible.
  function stepIsCurrent(key: string): boolean {
    if (key === 'invoice_generated') return atStatus('completed') && !invoice
    if (key === 'invoice_sent')      return atStatus('completed') && !!invoice && !invoice.sent_email
    return booking?.status === key
  }

  async function doSendQuote() {
    // Resend quote email + advance to quote_sent. The email itself now
    // attaches the Quote PDF server-side (2026-08-24 — see sendQuoteEmail
    // in app/api/admin/bookings/[id]/route.ts) — nothing needed here.
    await patchBooking('send_quote', { status: 'quote_sent', send_quote_email: true })
  }

  // Send Quote via WhatsApp Web. The tab opens inside the click (pop-up safe);
  // the PDF is generated, the message built, then the tab is pointed at the
  // pre-filled chat. skipStatusChange = re-send from the Quote Sent step.
  async function doSendQuoteWhatsApp(skipStatusChange = false, force = false) {
    if (!lead || !booking || !key || sendingQuoteWhatsApp) return
    setSendingQuoteWhatsApp(true)
    setActionError(null)
    if (!waDigits(booking.customer_phone)) { setActionError('No valid WhatsApp number on this booking.'); setSendingQuoteWhatsApp(false); return }
    const quoteTab = isIntlCustomer(booking.customer_phone) ? openBlankTab() : null
    try {
      // 2026-11-06: sent directly via Fast2SMS (quote_sent_v2 template, with the
      // quote PDF) — no WhatsApp Web tab. First send = status change; re-send =
      // resend_whatsapp (no status change, ignores the "already notified" flag).
      const r = await fetch(`/api/admin/bookings/${booking.id}?key=${encodeURIComponent(key)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(skipStatusChange ? { resend_whatsapp: true, status: 'quote_sent', ...(force ? { force_resend: true } : {}) } : { status: 'quote_sent' }),
      })
      const d = await r.json().catch(() => ({}))
      if (r.status === 409 && d.duplicate_recent) {
        quoteTab?.close()
        setSendingQuoteWhatsApp(false)
        if (window.confirm(`${d.error}\n\nSend it again anyway?`)) { await doSendQuoteWhatsApp(true, true) }
        return
      }
      if (!r.ok) { quoteTab?.close(); setActionError(d.error ?? 'Action failed'); return }
      setBooking(prev => prev ? { ...prev, ...(d.booking ?? {}) } : prev)
      // International customers: the automatic WhatsApp is unreliable (Meta can "accept" a message that never
      // reaches them, or the send is skipped as already-notified). So hand over to WhatsApp Web with the quote
      // pre-filled unless it was truly delivered through Fast2SMS. 2026-12-24: the tab used to open and
      // instantly close because the server reported "sent"/"not attempted" and the hand-over never ran.
      const digits0 = waDigits(booking.customer_phone)
      const isIntl0 = !!digits0 && !digits0.startsWith('91')
      const autoDelivered = !!d.whatsapp?.attempted && !!d.whatsapp?.success && d.whatsapp?.provider !== 'meta'
      const handOver = isIntl0 ? !autoDelivered : (!!d.whatsapp?.attempted && !d.whatsapp?.success)
      if (quoteTab && !handOver) quoteTab.close()
      if (handOver) {
        const digits = digits0
        const isIntl = isIntl0
        if (isIntl) {
          // International customer: the automatic WhatsApp can't be sent from the business number, so
          // hand over to WhatsApp Web with the quote message + PDF link pre-filled (admin presses Send).
          // The quote email has already been sent by the save above. Indian numbers never reach this branch.
          let pdfUrl = ''
          try {
            const pr = await fetch(`/api/admin/leads/${lead.id}/quote-pdf?key=${encodeURIComponent(key)}`, {
              method: 'POST', headers: { 'x-admin-key': key },
            })
            const pd = await pr.json().catch(() => ({}))
            if (pr.ok && pd.url) pdfUrl = pd.url
          } catch { /* fall through without a PDF link */ }
          const name  = formatCustomerName(lead.title, lead.name) || lead.name || 'Customer'
          const qnum  = lead.quote_number ?? lead.zoho_estimate_number ?? lead.lead_number
          const total = Math.round(Number(lead.quote_total ?? 0)).toLocaleString('en-IN')
          const msg = [
            `Hi ${name}! 👋`,
            '',
            'Your Bagdrop quote is ready. Here is the summary:',
            '',
            `📋 Quote No: ${qnum}`,
            `🗺️ Route: ${lead.from_city ?? ''} → ${lead.to_city ?? ''}`,
            `🧳 No. of Bags: ${lead.bags_count ?? 1}`,
            `💰 Total Amount: ₹${total}`,
            '',
            ...(pdfUrl ? ['📄 Download your quote PDF:', pdfUrl, ''] : []),
            `🚚 ${DELIVERY_TIMELINE_MESSAGE}`,
            '',
            'To confirm, simply reply to this message or call/WhatsApp us anytime.',
            '',
            '— Team Bagdrop',
          ].join('\n')
          goWhatsAppWeb(quoteTab, digits, msg)
          setActionSuccess('send_quote'); setTimeout(() => setActionSuccess(null), 4000)
        } else {
          quoteTab?.close()
          setActionError(`Quote saved, but the WhatsApp failed: ${d.whatsapp.error ?? 'unknown error'}`)
        }
      } else {
        setActionSuccess('send_quote'); setTimeout(() => setActionSuccess(null), 4000)
      }
    } finally {
      setSendingQuoteWhatsApp(false)
    }
  }

  async function doMarkQuoteAccepted() {
    await patchBooking('accept_quote', { status: 'accepted' })
  }

  // Sales Follow-up & Reminder System — purely additive. Stops the
  // "Customer Follow-up Required" reminder for this lead without touching
  // the existing accept/reject workflow above (which already stops it
  // independently once the booking status moves past 'quote_sent').
  async function doMarkCustomerResponded() {
    if (!lead || !key) return
    setActing('mark_responded')
    setActionSuccess(null)
    setActionError(null)
    try {
      const r = await fetch(`/api/admin/leads/${lead.id}?key=${encodeURIComponent(key)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customer_responded_at: new Date().toISOString() }),
      })
      const d = await r.json().catch(() => ({}))
      if (r.ok) {
        setLead(prev => prev ? { ...prev, customer_responded_at: new Date().toISOString() } : prev)
        setActionSuccess('mark_responded')
        setTimeout(() => setActionSuccess(null), 4000)
      } else {
        setActionError(d.error ?? 'Failed to record response')
      }
    } catch {
      setActionError('Failed to record response')
    } finally {
      setActing(null)
    }
  }

  // Test Mode (Founder spec 2026-09-22): "keep this only as a test inquiry,
  // don't send any messages for this inquiry." Sets is_test on the lead AND
  // (if a booking is already linked) on the booking too, since the two are
  // checked independently: lib/lead-acknowledgment.ts gates the initial
  // acknowledgment on lead.is_test, while lib/lifecycle-notifications.ts and
  // lib/payment-receipt-notification.ts gate every later status-change /
  // payment-receipt send on booking.is_test. Toggling this OFF is also
  // supported, in case it's flagged by mistake — it does not retroactively
  // "unsend" anything already skipped, it only affects sends from this point
  // forward. This cannot suppress a message that already went out before the
  // flag was set.
  async function doToggleTestMode() {
    if (!lead || !key) return
    const next = !lead.is_test
    if (!confirm(
      next
        ? `Mark "${lead.name}" (${lead.lead_number}) as a Test Mode inquiry? No real email or WhatsApp messages will be sent for this lead${booking ? ' or its linked booking' : ''} going forward.`
        : `Turn OFF Test Mode for "${lead.name}" (${lead.lead_number})? Real customer email/WhatsApp sends will resume for this lead${booking ? ' and its linked booking' : ''}.`
    )) return
    setTogglingTestMode(true)
    setActionError(null)
    try {
      const leadRes = await fetch(`/api/admin/leads/${lead.id}?key=${encodeURIComponent(key)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_test: next }),
      })
      const leadData = await leadRes.json().catch(() => ({}))
      if (!leadRes.ok) {
        setActionError(leadData.error ?? 'Failed to update Test Mode on lead')
        return
      }
      setLead(prev => prev ? { ...prev, is_test: next } : prev)

      if (booking) {
        const bookingRes = await fetch(`/api/admin/bookings/${booking.id}?key=${encodeURIComponent(key)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ is_test: next }),
        })
        const bookingData = await bookingRes.json().catch(() => ({}))
        if (!bookingRes.ok) {
          setActionError(bookingData.error ?? 'Lead updated, but failed to update Test Mode on the linked booking')
          return
        }
        setBooking(prev => prev ? { ...prev, is_test: next } : prev)
      }

      setActionSuccess('toggle_test_mode')
      setTimeout(() => setActionSuccess(null), 4000)
    } catch {
      setActionError('Failed to update Test Mode')
    } finally {
      setTogglingTestMode(false)
    }
  }

  async function doMarkQuoteRejected() {
    if (!rejectReason) { setActionError('Select a rejection reason'); return }
    const ok = await patchBooking('reject_quote', {
      status: 'rejected',
      rejection_reason: rejectReason,
      rejection_comment: rejectComment.trim() || null,
    })
    if (ok) setShowRejectForm(false)
  }

  // ── Independent Return Quote actions ────────────────────────────────
  // Founder spec 2026-09-22 ("Separate Onward and Return Quotations"):
  // the return quote must be independently sendable and independently
  // accepted/rejected — never inferred from the primary quote's status,
  // and never touching bookings.status (which still drives the combined-
  // payment operational Booking Workflow via patchBooking() above — see
  // RETURN_QUOTE_STATUS_MIGRATION.sql's header comment for why that's
  // deliberately left alone here). All three PATCH leads.return_quote_*
  // fields directly, completely independent of `booking`/patchBooking.
  async function patchLeadReturnQuote(actionKey: string, payload: Record<string, unknown>): Promise<boolean> {
    if (!lead || !key) return false
    setReturnQuoteActing(actionKey)
    setReturnQuoteError(null)
    try {
      const r = await fetch(`/api/admin/leads/${lead.id}?key=${encodeURIComponent(key)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const d = await r.json().catch(() => ({}))
      if (r.ok) {
        setLead(prev => prev ? { ...prev, ...payload } : prev)
        return true
      }
      setReturnQuoteError(d.error ?? 'Failed to update return quote')
      return false
    } catch {
      setReturnQuoteError('Failed to update return quote')
      return false
    } finally {
      setReturnQuoteActing(null)
    }
  }

  // Standalone RETURN-leg PDF (lib/quote-pdf.ts leg='return') + WhatsApp
  // send — mirrors doSendQuoteWhatsApp() above but for the return leg's
  // own route/dates/bags/total, never the onward ones.
  async function doSendReturnQuoteWhatsApp() {
    if (!lead || !key) return
    setSendingReturnQuoteWhatsApp(true)
    setReturnQuoteError(null)
    try {
      let pdfUrl: string
      try {
        const r = await fetch(`/api/admin/leads/${lead.id}/quote-pdf?key=${encodeURIComponent(key)}&leg=return`, {
          method: 'POST',
          headers: { 'x-admin-key': key },
        })
        const d = await r.json().catch(() => ({}))
        if (!r.ok || !d.url) throw new Error(d.error ?? 'no url returned')
        pdfUrl = d.url
      } catch (err) {
        console.error('[doSendReturnQuoteWhatsApp] PDF generation/upload failed:', err)
        setReturnQuoteError('Unable to attach Return Quote PDF. Please try again.')
        return
      }

      const name  = formatCustomerName(lead.title, lead.name) || lead.name || 'Customer'
      const qnum  = lead.return_quote_number ?? `${lead.lead_number}-R`
      const from  = lead.return_from_city ?? ''
      const to    = lead.return_to_city   ?? ''
      const bags  = lead.return_bags_count ?? 1
      const total = lead.return_quote_total ?? 0
      const fmt   = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN')
      const phone = (lead.phone ?? '').replace(/\D/g, '')
      const e164  = waDigits(lead.phone) || phone
      const msg = [
        `Hi ${name}! 👋`,
        '',
        `Your Bagdrop RETURN journey quote is ready. Here's the summary:`,
        '',
        `👤 Customer Name: ${name}`,
        `📋 Quote No: ${qnum}`,
        `🗺️ Route: ${from} → ${to}`,
        `🧳 No. of Bags: ${bags}`,
        `💰 Total Amount: ${fmt(Number(total))}`,
        '',
        `📄 Download your return quote PDF:`, pdfUrl, '',
        `🚚 ${DELIVERY_TIMELINE_MESSAGE}`, '',
        'To confirm this return journey, simply reply to this message or call/WhatsApp us anytime.',
        '',
        '— Team Bagdrop',
      ].join('\n')
      const ok = await patchLeadReturnQuote('send_return_quote', {
        return_quote_status: 'sent',
        return_quote_sent_at: new Date().toISOString(),
      })
      if (ok) window.open(`https://web.whatsapp.com/send?phone=${e164}&text=${encodeURIComponent(msg)}`, '_blank')
    } finally {
      setSendingReturnQuoteWhatsApp(false)
    }
  }

  async function doMarkReturnQuoteAccepted() {
    await patchLeadReturnQuote('accept_return_quote', {
      return_quote_status: 'accepted',
      return_quote_accepted_at: new Date().toISOString(),
    })
  }

  async function doMarkReturnQuoteRejected() {
    const reason = prompt('Reason for rejecting the return quote (optional):') ?? ''
    await patchLeadReturnQuote('reject_return_quote', {
      return_quote_status: 'rejected',
      return_quote_rejected_at: new Date().toISOString(),
      return_rejection_comment: reason.trim() || null,
    })
  }

  async function doSendPaymentRequest() {
    // The payment_request WhatsApp (with QR) is sent automatically by the server
    // on the status change — no WhatsApp Web tab.
    await patchBooking('send_payment', {
      status: 'payment_pending',
      send_payment_email: !!booking?.customer_email,
    })
  }

  async function doMarkPaymentReceived() {
    // Deliberately no invoice generation here. Invoice generation used to
    // fire immediately on payment confirmation (auto-emailing the customer),
    // and separately Step 9's "Send Invoice to Customer" ALSO emailed it —
    // the customer got the same invoice twice. Invoice generation + sending
    // now only ever happen at the dedicated Invoice Generated (Step 8) and
    // Send Invoice (Step 9) steps below, so this step is a pure status change.
    //
    // payment_status is no longer set directly here. This used to just flip
    // bookings.payment_status='paid' with no payments-ledger row behind it,
    // which meant "Total Paid" (summed from the ledger) never actually
    // matched what the booking claimed to be paid — the exact bug the
    // payment-accounting rework was meant to fix. Now this creates a real
    // payments row for whatever's still outstanding (usually the full
    // amount, but correctly smaller if a partial payment was already
    // approved), and the booking's payment_status is then derived from that
    // ledger by recomputeBookingPaymentStatus() (see POST /api/admin/
    // payments and lib/payment-status.ts).
    if (submittingPaymentRef.current) return // guard against a fast double-click firing this twice
    submittingPaymentRef.current = true
    setSubmittingPayment(true)
    // International customer: open the WhatsApp Web tab now (inside the click) — it is
    // pointed at the "payment received" message once the booking is saved.
    const payTab = (!adminApproveMode && booking && isIntlCustomer(booking.customer_phone)) ? openBlankTab() : null
    let receiptWaText: string | undefined
    try {
      if (booking?.id && lead && key) {
        const amount = Math.round(outstandingAmount * 100) / 100
        if (amount > 0) {
          // 2026-08-26 fix — if this booking already has an approved
          // payment-proof upload (convertibleUploadPayment), the server
          // now UPGRADES that existing row into the real ledger entry
          // instead of inserting a second 'paid' row for the same money —
          // see the "convert, don't duplicate" block in POST /api/admin/
          // payments/route.ts. This still always POSTs (server decides
          // insert-vs-convert, so both this button and the Payments tab's
          // own Record Payment modal get the same protection from one
          // place, not two separately-maintained checks).
          await fetch(`/api/admin/payments?key=${encodeURIComponent(key)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              booking_id:         booking.id,
              // Bare name + separate title — NOT formatCustomerName's
              // combined "Mr. Name" string. That used to get stored
              // straight into payments.customer_name, which then showed a
              // DOUBLED title in the Payments tab once formatCustomerName
              // ran again at display time (e.g. "Mr. Ms. Nidhi Vasava" —
              // 2026-08-26 title-bug fix, see lib/constants.ts).
              customer_name:      lead.name,
              title:              lead.title,
              customer_phone:     booking.customer_phone ?? lead.phone,
              amount,
              payment_method:     paymentMethod,
              payment_status:     'paid',
              payment_reference:  paymentRef.trim() || undefined,
              notes:              paymentMethod === 'cash' ? 'Cash received at office — Booking Workflow' : 'Marked Payment Received — Booking Workflow',
              // "Admin Approve (no customer notification)" — the server must
              // not send the Payment Received receipt either.
              ...(adminApproveMode ? { admin_approve: true } : {}),
            }),
          }).then(async r => {
            const d = await r.json().catch(() => ({}))
            // Server-side duplicate-resubmission guard (POST /api/admin/
            // payments/route.ts, 2026-09-16 fix) — reused the existing
            // payment instead of creating a new one, so no second receipt
            // was sent. Surfaced here so the admin sees WHY nothing new
            // appeared to happen, instead of assuming the click failed.
            // International customer: capture the receipt (number + PDF link) so the WhatsApp Web
            // message below carries it instead of the generic "payment received" text.
            const rc = d?.receipt as { payment_id?: string; amount?: number | string; receipt_pdf_url?: string | null; receipt_whatsapp_status?: string | null; tracking_id?: string | null } | null
            if (payTab && rc && rc.receipt_whatsapp_status !== 'sent') {
              const amt = '₹' + Math.round(Number(rc.amount ?? 0)).toLocaleString('en-IN')
              receiptWaText = [
                `Dear ${lead.name ?? 'Customer'},`, '',
                'We have received your payment. Thank you!', '',
                `Amount Received: ${amt}`,
                `Booking ID: ${rc.tracking_id ?? booking.tracking_id ?? ''}`,
                `Receipt No: ${rc.payment_id ?? ''}`,
                `Payment Mode: ${paymentMethod === 'cash' ? 'Cash' : 'UPI'}`,
                ...(rc.receipt_pdf_url ? ['', `Payment Receipt: ${rc.receipt_pdf_url}`] : []), '',
                'Thank you for choosing Bagdrop.',
              ].join('\n')
            }
            if (d?.duplicate) {
              setActionError('Payment already recorded — this looks like the same payment being submitted again, so no duplicate was created and no second receipt was sent.')
              setTimeout(() => setActionError(null), 8000)
            }
          }).catch(err => console.error('[doMarkPaymentReceived] payment create failed:', err))
        }
      }
      await patchBooking('mark_payment', {
        status: 'payment_received',
        payment_method: paymentMethod,
        ...(paymentRef ? { payment_reference: paymentRef } : {}),
      }, receiptWaText, payTab)
      setShowPaymentInput(false)
      setPaymentRef('')
      setPaymentMethod('upi')
      setPaymentRefreshTick(t => t + 1)
    } finally {
      submittingPaymentRef.current = false
      setSubmittingPayment(false)
    }
  }

  async function doAdminApprove() {
    // Same reasoning as doMarkPaymentReceived above — no invoice side effect.
    await patchBooking('admin_approve', {
      status: 'payment_approved',
      approved_without_payment: true,
    })
  }

  // ── Payment Proof Upload + Verification (spec items 1–3) ──────────
  // Uploading never itself marks the payment approved — it creates a
  // 'pending_verification' payments row (see app/api/admin/bookings/[id]/
  // payment-proof/route.ts) and notifies Accounts. The booking stays
  // exactly where it is in the workflow either way.
  async function doUploadPaymentProof() {
    if (!booking?.id || !key || proofFiles.length === 0) return
    // Root cause of the 2026-08-24 double-payment bug (BDA-2026-0124 showing
    // Paid ₹10,500 against a ₹5,250 quote): this used to always send
    // booking.total_amount here, ignoring any payment already recorded via
    // "Mark Payment Received" (Step 6). Switched then to always sending
    // outstandingAmount instead — but that created a NEW bug (2026-09-14,
    // BDA-2026-0179): when outstandingAmount is 0 (ledger already shows the
    // total as fully 'paid'), a real, non-zero payment being submitted —
    // an additional/extra payment, or a partial amount smaller than the
    // full outstanding balance — got silently recorded and shown to
    // Accounts as ₹0.00. proofAmount is now an editable field, defaulting
    // to outstandingAmount (same default as before, so the common
    // full-payment case needs no extra typing) but overridable to the real
    // amount this specific submission is for. The API route's own
    // outstanding-clamp (see payment-proof/route.ts) still guards against
    // double-counting whenever there IS outstanding balance to clamp
    // against, so that protection is unchanged for the normal case.
    const finalAmount = proofAmount.trim() !== '' ? Number(proofAmount) : outstandingAmount
    if (!Number.isFinite(finalAmount) || finalAmount <= 0) {
      setProofErr('Enter the payment amount (must be greater than ₹0).')
      return
    }
    setUploadingProof(true); setProofErr(null); setProofMsg(null)
    try {
      const form = new FormData()
      const ready = await fitForUpload(proofFiles)
      // One 'file' entry per selected file (2026-09-14 fix) — the API now
      // reads every entry via form.getAll('file') instead of just the
      // first, and stores all of them against this one payment submission.
      ready.forEach(f => form.append('file', f))
      form.append('amount', String(finalAmount))
      const r = await fetch(`/api/admin/bookings/${booking.id}/payment-proof?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'x-admin-key': key },
        body: form,
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) { setProofErr(d.error ?? 'Upload failed'); return }
      setBooking(prev => prev ? {
        ...prev,
        payment_verification_status: 'pending_verification',
        payment_verification_payment_id: d.payment?.id ?? prev.payment_verification_payment_id,
      } : prev)
      setProofFiles([])
      setProofAmount('')
      setPaymentRefreshTick(t => t + 1)
      const fileCountMsg = proofFiles.length > 1 ? ` (${proofFiles.length} files)` : ''
      setProofMsg(`✅ Payment proof uploaded${fileCountMsg}. Account Department notified — payment stays Pending Verification until they approve it.`)
    } catch (e) {
      setProofErr(e instanceof Error && !(e instanceof TypeError) ? e.message : 'Network error — please try again')
    } finally {
      setUploadingProof(false)
    }
  }

  // Adds screenshots to a payment that is already on file, e.g. when the customer's
  // second half arrives later. Files only: no amount, status or message changes.
  const addProofsTo = booking?.payment_verification_payment_id ?? latestPaymentId
  async function doAddMoreProofs() {
    if (!booking?.id || !key || !addProofsTo || proofFiles.length === 0) return
    setUploadingProof(true); setProofErr(null); setProofMsg(null)
    try {
      const form = new FormData()
      const ready = await fitForUpload(proofFiles)
      ready.forEach(f => form.append('file', f))
      form.append('add_to_payment', addProofsTo)
      const r = await fetch(`/api/admin/bookings/${booking.id}/payment-proof`, {
        method: 'POST', headers: { 'x-admin-key': key }, body: form,
      })
      const d = await r.json().catch(() => ({}))
      const added = Number(d.added ?? 0)
      if (added > 0) { setProofFiles(fs => fs.slice(added)); setPaymentRefreshTick(t => t + 1) }
      if (!r.ok) { setProofErr(d.error ?? 'Upload failed'); return }
      setProofMsg(`✅ ${added} screenshot${added === 1 ? '' : 's'} added.`)
    } catch (e) {
      setProofErr(e instanceof Error && !(e instanceof TypeError) ? e.message : 'Network error — please try again')
    } finally {
      setUploadingProof(false)
    }
  }

  // Accounts approve/reject — PATCHes the tracked payments row directly
  // (not a booking status change), which app/api/admin/payments/[id]/route.ts
  // syncs back onto bookings.payment_verification_status automatically.
  async function doVerifyPayment(action: 'approve' | 'reject') {
    if (!booking?.payment_verification_payment_id || !key) return
    setVerifyingProof(action); setProofErr(null); setProofMsg(null)
    // International customers can't get the automatic WhatsApp receipt from the business
    // number, so (as before) hand over to WhatsApp Web. The tab must be opened inside the
    // click, before any await, or the pop-up blocker stops it.
    const isIntl = parseStoredPhone(booking.customer_phone).dialCode !== '91'
    let waTab: Window | null = null
    if (action === 'approve' && !adminApproveMode && isIntl && waDigits(booking.customer_phone)) {
      try { waTab = window.open('about:blank', '_blank') } catch { waTab = null }
    }
    try {
      const r = await fetch(`/api/admin/payments/${booking.payment_verification_payment_id}?key=${encodeURIComponent(key)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': key },
        body: JSON.stringify({
          payment_status: action === 'approve' ? 'paid' : 'rejected',
          // Admin Approve (no customer notification) — suppress the receipt.
          ...(adminApproveMode ? { admin_approve: true } : {}),
        }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) { waTab?.close(); setProofErr(d.error ?? 'Failed to update payment'); return }
      // Receipt hand-off via WhatsApp Web when the automatic WhatsApp did not go out.
      if (waTab) {
        const rc = d.receipt as { payment_id?: string; amount?: number | string; receipt_pdf_url?: string | null; receipt_whatsapp_status?: string | null; tracking_id?: string | null } | null
        if (rc && rc.receipt_whatsapp_status !== 'sent') {
          const amt = '₹' + Math.round(Number(rc.amount ?? 0)).toLocaleString('en-IN')
          const text = [
            `Dear ${lead?.name ?? 'Customer'},`, '',
            'We have received your payment. Thank you!', '',
            `Amount Received: ${amt}`,
            `Booking ID: ${rc.tracking_id ?? booking.tracking_id ?? ''}`,
            `Receipt No: ${rc.payment_id ?? ''}`,
            ...(rc.receipt_pdf_url ? ['', `Payment Receipt: ${rc.receipt_pdf_url}`] : []), '',
            'Thank you for choosing Bagdrop.',
          ].join('\n')
          try { void navigator.clipboard?.writeText(text).catch(() => {}) } catch { /* ignore */ }
          waTab.location.href = `https://web.whatsapp.com/send?phone=${waDigits(booking.customer_phone)}&text=${encodeURIComponent(text)}`
        } else {
          waTab.close()
        }
      }
      setBooking(prev => {
        if (!prev) return prev
        const next: typeof prev = { ...prev, payment_verification_status: action === 'approve' ? 'verified' : 'rejected' }
        // Server auto-advances the booking to 'confirmed' the moment
        // Accounts approves — reflect that locally too so the workflow
        // cards below (Confirm Booking, Indemnity Bond, etc.) update
        // immediately instead of showing stale payment_received/
        // payment_approved state until a manual refresh.
        if (action === 'approve' && ['payment_received', 'payment_approved'].includes(prev.status)) {
          next.status = 'confirmed'
        }
        return next
      })
      setProofMsg(action === 'approve'
        ? '✅ Payment approved — booking auto-confirmed.'
        : 'Payment rejected — ask the customer to re-submit proof.')
    } catch {
      waTab?.close()
      setProofErr('Network error — please try again')
    } finally {
      setVerifyingProof(null)
    }
  }

  async function doConfirmBooking() {
    // Same reasoning as doMarkPaymentReceived above — confirming the booking
    // no longer generates an invoice as a side effect. Invoice creation is
    // now exclusively Step 8's job.
    await patchBooking('confirm', { status: 'confirmed' })
  }

  // ── Indemnity Bond — Send (Step 7b) ──────────────────────────────
  // Separate from patchBooking since it's a dedicated endpoint (creates/
  // refreshes the secure token, emails the link, fires WhatsApp
  // additively) rather than a plain status PATCH — see
  // app/api/admin/bookings/[id]/indemnity/send/route.ts.
  async function doSendIndemnityBond() {
    if (!booking?.id || !key) return
    setSendingIndemnity(true); setActionError(null)
    // International customers (non +91) can't get WhatsApp from the business number
    // (Meta blocks it), so hand over to WhatsApp Web with the message pre-filled.
    // The tab must be opened inside the click, before any await, or the pop-up
    // blocker stops it.
    const isIntl = parseStoredPhone(booking.customer_phone).dialCode !== '91'
    let waTab: Window | null = null
    if (!adminApproveMode && isIntl && waDigits(booking.customer_phone)) {
      try { waTab = window.open('about:blank', '_blank') } catch { waTab = null }
    }
    try {
      // Admin Approve toggle — Founder-reported 2026-09-08 (BDA-2026-0146,
      // Nirav R Gohil): this endpoint is a dedicated route, not a
      // patchBooking() call, so it never received the admin_approve flag
      // at all — the "no customer notification" checkbox had zero effect
      // on the Indemnity Bond email/WhatsApp, which always sent
      // unconditionally regardless of the toggle. Threaded through the
      // same way patchBooking() already does it.
      const r = await fetch(`/api/admin/bookings/${booking.id}/indemnity/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': key },
        body: JSON.stringify({ admin_approve: adminApproveMode }),
      })
      const d = await r.json()
      if (!r.ok) { waTab?.close(); setActionError(d.error ?? 'Failed to send indemnity bond'); return }
      setIndemnityLink(d.secure_link ?? null)
      setBooking(prev => prev ? { ...prev, status: 'indemnity_bond_sent' } : prev)
      setActionSuccess('send_indemnity')
      setTimeout(() => setActionSuccess(null), 6000)
      // Say what really happened. "Sent" must not hide a failed email.
      const dl = d.delivery as { email?: { status: string; detail: string }; whatsapp?: { status: string; detail: string } } | undefined
      let handedToWaWeb = false
      if (waTab) {
        if (dl?.whatsapp?.status !== 'sent' && d.secure_link) {
          const text = [
            `Dear ${lead?.name ?? 'Customer'},`, '',
            `To proceed with your Bagdrop booking ${booking.tracking_id ?? ''}, please verify your identity and sign the Indemnity Bond using your secure link:`, '',
            String(d.secure_link), '',
            'This bond is a declaration that your bags contain no prohibited items. Please check the list of items not allowed before signing:',
            'https://www.bagdrop.co/images/prohibited-items.jpg', '',
            'This link is personal to you. Thank you for choosing Bagdrop.',
          ].join('\n')
          try { void navigator.clipboard?.writeText(text).catch(() => {}) } catch { /* ignore */ }
          waTab.location.href = `https://web.whatsapp.com/send?phone=${waDigits(booking.customer_phone)}&text=${encodeURIComponent(text)}`
          handedToWaWeb = true
        } else {
          waTab.close()
        }
      }
      if (dl && !adminApproveMode && dl.email?.status !== 'sent' && !handedToWaWeb && !d.reused) {
        setActionError(
          `Link created, but the email was NOT delivered (${dl.email?.status}: ${dl.email?.detail}). ` +
          `WhatsApp: ${dl.whatsapp?.status} (${dl.whatsapp?.detail}). ` +
          `Copy the link and send it to the customer yourself: ${d.secure_link ?? ''}`
        )
      }
    } catch {
      waTab?.close()
      setActionError('Network error — please try again')
    } finally {
      setSendingIndemnity(false)
    }
  }

  // Escape hatch for edge cases (e.g. a paper bond collected in person) —
  // advances the workflow without going through the customer's self-serve
  // link. Uses the same generic status PATCH every other step uses.
  async function doMarkIndemnitySignedOffline() {
    await patchBooking('mark_indemnity_signed_offline', { status: 'indemnity_bond_signed' })
  }

  // ── Indemnity Bond — Documents (Step 8, admin review) ────────────
  // The customer's public signing link locks itself the moment they
  // submit (by design — a signed legal document shouldn't be silently
  // re-editable), so this is the only place to view what was actually
  // submitted once that link stops working. Keyed off booking_id
  // directly, independent of the booking's current workflow status.
  async function loadIndemnityDocs() {
    if (!booking?.id || !key) return
    setIndemnityDocsLoading(true)
    try {
      const r = await fetch(`/api/admin/bookings/${booking.id}/indemnity`, {
        headers: { 'x-admin-key': key },
      })
      const d = await r.json()
      if (r.ok) setIndemnityDocs(d as IndemnityDocsResponse)
    } catch {
      // Non-fatal — the card just shows nothing to load.
    } finally {
      setIndemnityDocsLoading(false)
    }
  }

  useEffect(() => {
    if (!booking?.id || !key) return
    // Matches the card's own visibility below — only load while the
    // booking is actually on an indemnity step, not for its entire
    // remaining life (each workflow card shows only its own step's info).
    if (atStatus('indemnity_bond_sent', 'indemnity_bond_signed')) loadIndemnityDocs()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking?.id, booking?.status, key])

  async function doReviewIndemnity(action: 'approve' | 'reject' | 'request_resubmission') {
    if (!booking?.id || !key) return
    setReviewingIndemnity(action); setActionError(null)
    const revTab = (action === 'approve' && !adminApproveMode && isIntlCustomer(booking.customer_phone)) ? openBlankTab() : null
    try {
      const r = await fetch(`/api/admin/bookings/${booking.id}/indemnity/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': key },
        body: JSON.stringify({ action, note: indemnityReviewNote.trim() || undefined }),
      })
      const d = await r.json()
      if (!r.ok) { revTab?.close(); setActionError(d.error ?? 'Failed to update review status'); return }
      if (revTab) {
        const text = buildWorkflowWhatsAppText('indemnity_bond_signed', {
          tracking_id: booking.tracking_id, title: lead?.title ?? null, customer_name: lead?.name ?? null,
          customer_phone: booking.customer_phone,
        })
        goWhatsAppWeb(revTab, waDigits(booking.customer_phone), text)
      }
      setIndemnityReviewNote('')
      await loadIndemnityDocs()
      if (action === 'request_resubmission') {
        setBooking(prev => prev ? { ...prev, status: 'indemnity_bond_sent' } : prev)
      }
    } catch {
      revTab?.close()
      setActionError('Network error — please try again')
    } finally {
      setReviewingIndemnity(null)
    }
  }

  // Invoice generation moved to only after the booking is Completed (see
  // Step 8/9's new gating below — previously this ran right after the
  // indemnity bond was signed, well before pickup/delivery). 'completed'
  // is a locked/terminal status (the completed-booking guard in
  // app/api/admin/bookings/[id]/route.ts rejects any further status
  // change), so once there, invoice generation only ever creates the
  // invoice record — it can no longer also advance status to
  // 'invoice_generated'. For any booking still mid-flow on the *old*
  // sequence (confirmed → indemnity_bond_signed → invoice_generated →
  // invoice_sent → pickup_scheduled) from before this change, the old
  // status-advancing behavior is preserved so it isn't stranded.
  async function doGenerateInvoice() {
    if (!booking?.id) return
    await generateAndSendInvoice(booking.id, false, invoiceRemark)
    if (booking.status === 'completed') {
      setActionSuccess('gen_invoice')
      setTimeout(() => setActionSuccess(null), 4000)
    } else {
      await patchBooking('gen_invoice', { status: 'invoice_generated' })
    }
  }

  // Edit the remark on an already-generated invoice — hits the same
  // PATCH /api/admin/invoices/[id] endpoint the Invoices list's detail
  // panel uses (see app/(admin)/admin/invoices/page.tsx), so a remark can
  // be added/changed here even after the invoice already exists.
  function startEditInvoiceNote() {
    setInvoiceNoteDraft(invoice?.notes ?? '')
    setEditingInvoiceNote(true)
  }
  async function saveInvoiceNote() {
    if (!invoice || !key) return
    setSavingInvoiceNote(true)
    try {
      const r = await fetch(`/api/admin/invoices/${invoice.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': key },
        body: JSON.stringify({ notes: invoiceNoteDraft.trim() || null }),
      })
      if (r.ok) {
        setInvoice(prev => prev ? { ...prev, notes: invoiceNoteDraft.trim() || null } : prev)
        setEditingInvoiceNote(false)
      } else {
        alert('Failed to save remark')
      }
    } catch {
      alert('Network error — please try again')
    } finally {
      setSavingInvoiceNote(false)
    }
  }

  async function doSendInvoice() {
    setResendingEmail(true)
    try {
      if (booking?.id) {
        // If invoice already exists, just resend the email — don't regenerate
        if (invoice) {
          const r = await fetch('/api/admin/invoices', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-admin-key': key },
            body: JSON.stringify({ booking_id: booking.id, send_email: true }),
          })
          const d = await r.json().catch(() => ({}))
          if (r.ok && d.invoice) setInvoice(d.invoice as Invoice)
        } else {
          // No invoice yet — generate + send
          await generateAndSendInvoice(booking.id, true)
        }
      }
    } finally { setResendingEmail(false) }
    if (booking?.status === 'completed') {
      setActionSuccess('send_invoice')
      setTimeout(() => setActionSuccess(null), 4000)
    } else {
      await patchBooking('send_invoice', { status: 'invoice_sent' })
    }
  }

  async function doSchedulePickup()    { await patchBooking('schedule_pickup',    { status: 'pickup_scheduled' }) }
  async function doMarkPickedUp()      { await patchBooking('mark_picked_up',     { status: 'picked_up' }) }
  async function doMarkInTransit()     { await patchBooking('mark_in_transit',    { status: 'in_transit' }) }
  async function doMarkOutForDelivery(){ await patchBooking('mark_out_delivery',  { status: 'out_for_delivery' }) }
  // Non-blocking payment reminder — booking status (delivery lifecycle) and
  // payment_status are tracked independently, and nothing else in this flow
  // requires payment before delivery/completion (e.g. cash-on-delivery is
  // legitimate). This only adds a confirm prompt so it isn't marked
  // delivered/completed without anyone noticing payment is still pending;
  // clicking OK proceeds exactly as before. Does not touch patchBooking,
  // the status transition itself, or any other step in the workflow.
  function paymentNotYetPaid(): boolean {
    // 'not_applicable' = FOC (Free of Charge) booking — Founder spec
    // 2026-09-08: no payment is ever due, so never nag about it here.
    return !!booking && !['paid', 'approved_pending', 'refunded', 'not_applicable'].includes(booking.payment_status ?? 'pending')
  }
  async function doMarkDelivered() {
    if (paymentNotYetPaid() && !window.confirm('Payment for this booking is not marked as Paid yet. Mark as Delivered anyway?')) return
    await patchBooking('mark_delivered', { status: 'delivered' })
  }
  async function doMarkCompleted() {
    if (paymentNotYetPaid() && !window.confirm('Payment for this booking is not marked as Paid yet. Mark as Completed anyway?')) return
    await patchBooking('mark_completed', { status: 'completed' })
  }

  // Airport Delivery only — validated server-side too (service_type gate,
  // required fields, dedup) in app/api/admin/bookings/[id]/route.ts. Sends
  // immediately — no flight-time scheduling window.
  async function doShareDriverDetails() {
    if (!driverName.trim() || !driverPhone.trim()) {
      setActionError('Please assign a driver before sharing driver details with the customer.')
      return
    }
    await patchBooking('share_driver_details', {
      status:       'driver_details_shared',
      driver_name:  driverName.trim(),
      driver_phone: toE164(driverPhone, driverCountryIso2),
      driver_phone_country_code: driverCountryIso2,
      driver_phone_national:     driverPhone.trim(),
    })
  }

  async function doMoveBack() {
    if (!booking) return
    const prev = getPreviousStatus(booking.status, statusOrder)
    if (!prev) return
    const ok = await patchBooking('move_back', {
      status: prev,
      reason: backReason.trim() || 'Status reverted by admin',
    })
    if (ok) { setBackOpen(false); setBackReason('') }
  }

  // Historical / data-migration completion — jumps straight to Completed
  // with zero WhatsApp/email/SMS to the customer. Only for bookings that
  // were actually fulfilled before this workflow existed; see
  // app/api/admin/bookings/[id]/route.ts's mark_historical branch for what
  // this backfills server-side.
  async function doMarkHistoricalComplete() {
    if (!booking) return
    const ok = await patchBooking('mark_historical', {
      status:          'completed',
      mark_historical: true,
      reason:          historicalReason.trim() || undefined,
    })
    if (ok) { setHistoricalOpen(false); setHistoricalReason('') }
  }

  // ── Render ────────────────────────────────────────────────────────

  if (loading) return (
    <div className="flex h-screen items-center justify-center">
      <Loader2 className="h-7 w-7 animate-spin text-orange-400" />
    </div>
  )

  if (error || !lead) return (
    <div className="flex h-screen flex-col items-center justify-center gap-3">
      <AlertCircle className="h-8 w-8 text-red-400" />
      <p className="text-sm text-gray-600">{error || 'Lead not found'}</p>
      <div className="flex items-center gap-4">
        <button onClick={() => loadAll(key || (sessionStorage.getItem('bagdrop_admin_key') ?? ''))} className="rounded-lg bg-orange-500 px-4 py-1.5 text-sm font-semibold text-white hover:bg-orange-600">Retry</button>
        <button onClick={() => router.push('/admin/leads')} className="text-sm text-orange-500 underline">← Back to Leads</button>
      </div>
    </div>
  )

  // Use internal stored data
  const quoteNumber = lead.quote_number ?? lead.zoho_estimate_number ?? lead.lead_number
  const lineItems   = lead.quote_line_items ?? []
  const subtotal    = lead.quote_subtotal   ?? lineItems.reduce((s, i) => s + i.amount, 0)
  const taxTotal    = lead.quote_tax        ?? Math.round(subtotal * 5) / 100
  const grandTotal  = lead.quote_total      ?? (subtotal + taxTotal)
  // Header date — Pickup Date, not the quote's own created/issue date
  // (founder spec, 2026-08-20): matches the same change in QuotePDF.tsx so
  // the live preview and the downloaded PDF always agree.
  const quoteDate   = lead.pickup_date

  // Back button computed values
  const prevStatus = booking ? getPreviousStatus(booking.status, statusOrder) : null
  const canGoBack  = !!(prevStatus && booking && !NO_BACK_STATUSES.has(booking.status))
  const prevLabel  = prevStatus ? (STATUS_LABEL[prevStatus] ?? prevStatus) : ''
  const curLabel   = booking ? (STATUS_LABEL[booking.status] ?? booking.status) : ''

  return (
    <>
      {/* ── Back confirmation modal ── */}
      {backOpen && prevStatus && booking && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => { setBackOpen(false); setBackReason('') }} />
          <div className="relative z-10 w-full max-w-sm rounded-2xl border border-gray-200 bg-white shadow-2xl">
            <div className="border-b border-gray-100 px-5 py-4">
              <div className="flex items-center gap-2">
                <RotateCcw className="h-4 w-4 text-amber-500" />
                <h3 className="text-sm font-bold text-gray-800">Move Back to Previous Step?</h3>
              </div>
              <p className="mt-1 text-xs text-gray-500">This will revert the booking status and log the change.</p>
            </div>
            <div className="px-5 py-4 space-y-3">
              <div className="flex items-center gap-3 rounded-lg bg-gray-50 px-3 py-2.5">
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_COLOR[booking.status] ?? 'bg-gray-100 text-gray-600'}`}>{curLabel}</span>
                <span className="text-xs text-gray-400">→</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_COLOR[prevStatus] ?? 'bg-gray-100 text-gray-600'}`}>{prevLabel}</span>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-600">Reason (optional)</label>
                <input
                  type="text"
                  autoFocus
                  value={backReason}
                  onChange={e => setBackReason(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && doMoveBack()}
                  placeholder="e.g. Customer requested change"
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-amber-400"
                />
              </div>
              {actionError && acting === null && (
                <p className="text-xs text-red-600 font-medium">{actionError}</p>
              )}
            </div>
            <div className="flex gap-2 border-t border-gray-100 px-5 py-4">
              <button
                onClick={doMoveBack}
                disabled={!!acting}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-600 disabled:opacity-40"
              >
                {acting === 'move_back' ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                {acting === 'move_back' ? 'Reverting…' : 'Confirm Revert'}
              </button>
              <button
                onClick={() => { setBackOpen(false); setBackReason('') }}
                className="rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Mark as Completed (No Notifications) confirmation modal ── */}
      {historicalOpen && booking && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => { setHistoricalOpen(false); setHistoricalReason('') }} />
          <div className="relative z-10 w-full max-w-sm rounded-2xl border border-gray-200 bg-white shadow-2xl">
            <div className="border-b border-gray-100 px-5 py-4">
              <div className="flex items-center gap-2">
                <CheckCircle className="h-4 w-4 text-gray-500" />
                <h3 className="text-sm font-bold text-gray-800">Mark as Completed — Historical Booking?</h3>
              </div>
              <p className="mt-1 text-xs text-gray-500">
                Only use this for bookings already delivered before the workflow existed. The status jumps straight to Completed, every skipped step is logged internally, and <strong>no WhatsApp, email, or SMS is sent</strong> to the customer.
              </p>
            </div>
            <div className="px-5 py-4 space-y-3">
              <div className="flex items-center gap-3 rounded-lg bg-gray-50 px-3 py-2.5">
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_COLOR[booking.status] ?? 'bg-gray-100 text-gray-600'}`}>{curLabel}</span>
                <span className="text-xs text-gray-400">→</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_COLOR['completed'] ?? 'bg-gray-100 text-gray-600'}`}>Completed</span>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-600">Note (optional, internal only)</label>
                <input
                  type="text"
                  autoFocus
                  value={historicalReason}
                  onChange={e => setHistoricalReason(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && doMarkHistoricalComplete()}
                  placeholder="e.g. Delivered in July, migrated from old records"
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-gray-400"
                />
              </div>
              {actionError && acting === null && (
                <p className="text-xs text-red-600 font-medium">{actionError}</p>
              )}
            </div>
            <div className="flex gap-2 border-t border-gray-100 px-5 py-4">
              <button
                onClick={doMarkHistoricalComplete}
                disabled={!!acting}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-gray-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-40"
              >
                {acting === 'mark_historical' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
                {acting === 'mark_historical' ? 'Completing…' : 'Confirm — No Notifications'}
              </button>
              <button
                onClick={() => { setHistoricalOpen(false); setHistoricalReason('') }}
                className="rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Print-only styles ── */}
      <style>{`
        @media print {
          @page { size: A4; margin: 12mm; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .no-print { display: none !important; }
          .print-page { box-shadow: none !important; margin: 0 !important; }
        }
      `}</style>

      {/* ── Top bar (no-print) ── */}
      <div className="no-print sticky top-0 z-20 flex items-center justify-between border-b border-gray-200 bg-white px-5 py-3">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push('/admin/leads')}
            className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800">
            <ArrowLeft className="h-4 w-4" /> Leads
          </button>
          <ChevronRight className="h-3.5 w-3.5 text-gray-300" />
          <span className="text-sm font-semibold text-gray-800">{quoteNumber}</span>
          {isReturnLeg && (
            <>
              <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-bold uppercase text-purple-700">Return Journey</span>
              <button onClick={() => router.push(`/admin/quotes/view/${lead_id}`)}
                className="text-xs font-semibold text-purple-600 underline">View onward quotation</button>
            </>
          )}
          {booking?.status && (
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_COLOR[booking.status] ?? 'bg-gray-100 text-gray-600'}`}>
              {STATUS_LABEL[booking.status] ?? booking.status}
            </span>
          )}
          {lead.is_test && (
            <span className="flex items-center gap-1 rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-semibold text-purple-700">
              <FlaskConical className="h-3 w-3" /> Test Mode
            </span>
          )}
          {/* Pending/Received payment toggle removed from this header per
              request — same reasoning as the Leads table (see
              app/(admin)/admin/leads/page.tsx): payment status is now only
              managed through the Booking Workflow / payment verification
              flow below, not as an inline click-to-toggle badge up here.
              lead.payment_status itself is untouched. */}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={doToggleTestMode}
            disabled={togglingTestMode}
            title={lead.is_test
              ? 'Test Mode is ON — no real email/WhatsApp sends for this lead or its booking'
              : 'Mark this inquiry as Test Mode — no real email/WhatsApp will be sent for it'}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:opacity-60 ${
              lead.is_test
                ? 'border-purple-300 bg-purple-50 text-purple-700 hover:bg-purple-100'
                : 'border-gray-200 text-gray-700 hover:bg-gray-50'
            }`}
          >
            {togglingTestMode
              ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Updating…</>
              : <><FlaskConical className="h-3.5 w-3.5" /> {lead.is_test ? 'Test Mode: ON' : 'Mark as Test'}</>
            }
          </button>
          <button onClick={() => window.print()}
            className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50">
            <Printer className="h-3.5 w-3.5" /> Print
          </button>
          <button onClick={downloadPDF} disabled={downloading}
            className="flex items-center gap-1.5 rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-600 disabled:opacity-60">
            {downloading
              ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Generating…</>
              : <><Download className="h-3.5 w-3.5" /> Download PDF</>
            }
          </button>
          {/* Restore a cancelled / soft-deleted inquiry + its booking. No customer notification is sent. */}
          {booking?.status === 'cancelled' && (
            <button
              onClick={async () => {
                if (!key || !lead || !booking) return
                if (!confirm(`Restore ${lead.name}'s booking ${booking.tracking_id}? It will be un-cancelled (no message is sent to the customer).`)) return
                setActing('restore_booking')
                try {
                  // 1) Un-delete the lead if it was soft-deleted (also un-cancels its auto-cancelled booking).
                  await fetch(`/api/admin/leads/${lead.id}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json', 'x-admin-key': key },
                    body: JSON.stringify({ deleted_at: null }),
                  }).catch(() => {})
                  // 2) Re-check the booking; if it is still cancelled, move it back to its previous status.
                  const br = await fetch(`/api/admin/bookings/${booking.id}?key=${encodeURIComponent(key)}`, { cache: 'no-store' })
                  const bj = await br.json().catch(() => ({}))
                  const cur = bj.booking ?? bj
                  if (cur?.status === 'cancelled') {
                    const hist = (Array.isArray(cur.status_history) ? cur.status_history : []) as { from?: string; to?: string }[]
                    const lastCancel = [...hist].reverse().find(h => h.to === 'cancelled' && h.from && h.from !== 'cancelled')
                    const target = lastCancel?.from || 'quote_created'
                    const pr = await fetch(`/api/admin/bookings/${booking.id}?key=${encodeURIComponent(key)}`, {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ status: target, admin_approve: true, reason: 'Restored by admin (was cancelled)' }),
                    })
                    const pj = await pr.json().catch(() => ({}))
                    if (!pr.ok) { alert(pj.error ?? 'Failed to restore booking'); return }
                  }
                  await loadAll(key)
                } finally {
                  setActing(null)
                }
              }}
              disabled={acting === 'restore_booking'}
              title="Restore this cancelled booking (no customer notification)"
              className="flex items-center gap-1.5 rounded-lg border border-green-300 bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-700 hover:bg-green-100 disabled:opacity-50 transition-colors">
              {acting === 'restore_booking' ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Restoring…</> : <>↩ Restore Booking</>}
            </button>
          )}
          {/* Delete this quote only — clears the quote_* fields on the lead
              row (mirrors the "Remove return quote" pattern further down
              this page). Never touches the lead/inquiry itself: no DELETE
              call is made, and lead.name/phone/email/lead_number etc. are
              untouched. Only shown once a quote actually exists. */}
          {lead.quote_number && (
            <button
              onClick={async () => {
                if (!key || !lead) return
                if (!confirm(
                  `Delete quote ${lead.quote_number}? This only clears the quote data on this lead — the customer inquiry (${lead.lead_number}, ${lead.name}) will NOT be deleted. This cannot be undone.`
                )) return
                setActing('delete_quote')
                try {
                  const res = await fetch(`/api/admin/leads/${lead.id}`, {
                    method:  'PATCH',
                    headers: { 'Content-Type': 'application/json', 'x-admin-key': key },
                    body: JSON.stringify({
                      quote_number: null, quote_line_items: null, quote_total: null,
                      quote_subtotal: null, quote_tax: null,
                      quote_discount_pct: null, quote_discount_amt: null,
                      quote_date: null, quote_sent_at: null, quote_expiry_date: null,
                      quote_notes: null, quote_terms: null, quote_subject: null,
                      salesperson_name: null, agent_name: null,
                      zoho_estimate_id: null, zoho_estimate_number: null,
                    }),
                  })
                  const j = await res.json().catch(() => ({}))
                  if (!res.ok) { alert(j.error ?? 'Failed to delete quote'); return }
                  router.push('/admin/quotes')
                } finally {
                  setActing(null)
                }
              }}
              disabled={acting === 'delete_quote'}
              title="Delete this quote (keeps the inquiry)"
              className="flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 transition-colors">
              {acting === 'delete_quote'
                ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Deleting…</>
                : <><Trash2 className="h-3.5 w-3.5" /> Delete Quote</>
              }
            </button>
          )}
        </div>
      </div>

      <div className="min-h-screen bg-gray-100 pb-12 pt-6">

        {/* ═══════════════════════════════════════════════════════════
            PRINTABLE QUOTE DOCUMENT
        ════════════════════════════════════════════════════════════ */}
        <div className="print-page mx-auto max-w-3xl overflow-hidden rounded-lg bg-white shadow-lg">

          {/* Orange header — padding trimmed 28px->16px and logo shrunk
              57x84 -> 40x59 (same aspect ratio) to match the shorter header
              now used in the downloaded PDF (QuotePDF.tsx), which needed
              the extra room to stop the quote overflowing onto a second
              page. Kept the full logo lockup, just smaller — not cropped
              back to icon-only. */}
          <div style={{ background: '#f97316', padding: '16px 36px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo-full-white.png"
                alt="Bagdrop"
                style={{ width: '40px', height: '59px', display: 'block' }}
              />
              <div style={{ fontSize: '10px', fontWeight: 600, color: 'rgba(255,255,255,0.92)', marginTop: '6px', letterSpacing: '1px', textTransform: 'uppercase' }}>
                India&apos;s First Digital Baggage Infrastructure
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '10px', fontWeight: 700, color: 'rgba(255,255,255,0.8)', letterSpacing: '2px', textTransform: 'uppercase' }}>
                Estimate
              </div>
              <div style={{ fontSize: '13px', fontWeight: 700, color: 'rgba(255,255,255,0.9)', marginTop: '2px', letterSpacing: '0.4px' }}>
                {quoteNumber}
              </div>
              <div style={{ fontSize: '24px', fontWeight: 900, color: '#fff', marginTop: '4px' }}>
                {fmtDate(quoteDate)}
              </div>
              {lead.quote_expiry_date && (
                <div style={{ fontSize: '10px', color: 'rgba(255,255,255,0.85)', marginTop: '3px' }}>
                  Valid till {fmtDate(lead.quote_expiry_date)}
                </div>
              )}
            </div>
          </div>

          {/* Meta strip */}
          <div style={{ background: '#fff7ed', borderBottom: '1px solid #fed7aa', padding: '10px 36px', display: 'flex', gap: '28px', flexWrap: 'wrap', fontSize: '11px' }}>
            {[
              { label: 'GSTIN',    value: '24AAACC9320N2ZL' },
              { label: 'SAC Code', value: '996511' },
              { label: 'Lead #',   value: lead.lead_number },
              ...(lead.salesperson_name ? [{ label: 'Salesperson', value: lead.salesperson_name }] : []),
              ...(lead.agent_name       ? [{ label: 'Agent',       value: lead.agent_name       }] : []),
            ].map(f => (
              <div key={f.label}>
                <div style={{ fontWeight: 700, color: '#9a3412', textTransform: 'uppercase', letterSpacing: '0.8px', fontSize: '9.5px' }}>{f.label}</div>
                <div style={{ fontWeight: 600, color: '#111', marginTop: '2px', fontSize: '11.5px' }}>{f.value}</div>
              </div>
            ))}
          </div>

          {/* Customer + Journey */}
          <div style={{ padding: '24px 36px 0', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>

            <div style={{ background: '#f9fafb', borderRadius: '10px', padding: '14px 16px', borderLeft: '3px solid #f97316' }}>
              <div style={{ fontSize: '9.5px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: '#4b5563', marginBottom: '8px' }}>Bill To</div>
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#111' }}>
                {lead.customer_type === 'business' && lead.business_name ? lead.business_name : (formatCustomerName(lead.title, lead.name) || lead.name)}
              </div>
              {lead.customer_type === 'business' && lead.business_name && (
                <div style={{ fontSize: '12.5px', color: '#4b5563', marginTop: '2px' }}>{formatCustomerName(lead.title, lead.name) || lead.name}</div>
              )}
              <div style={{ fontSize: '12.5px', color: '#4b5563', marginTop: '3px' }}>{lead.phone}</div>
              {lead.email && <div style={{ fontSize: '11.5px', color: '#4b5563', marginTop: '2px' }}>{lead.email}</div>}
            </div>

            <div style={{ background: '#f9fafb', borderRadius: '10px', padding: '14px 16px', borderLeft: '3px solid #111' }}>
              <div style={{ fontSize: '9.5px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: '#4b5563', marginBottom: '8px' }}>Journey Details</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: '9.5px', color: '#4b5563', textTransform: 'uppercase' }}>From</div>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#111', textTransform: 'uppercase' }}>{lead.from_city ?? '—'}</div>
                </div>
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <div style={{ flex: 1, height: '1px', background: '#d1d5db' }} />
                  {/* Luggage/trolley-bag icon — matches QuotePDF.tsx's Journey
                      Details icon (was a plane emoji). */}
                  <svg width="14" height="14" viewBox="0 0 24 24" style={{ marginLeft: '2px', marginRight: '2px', flexShrink: 0 }}>
                    <rect x="5" y="8" width="14" height="13" rx="2" stroke="#4b5563" strokeWidth="1.6" fill="none" />
                    <rect x="9.5" y="4" width="5" height="4.5" rx="1" stroke="#4b5563" strokeWidth="1.6" fill="none" />
                    <line x1="9.5" y1="8" x2="9.5" y2="21" stroke="#4b5563" strokeWidth="1" />
                    <line x1="14.5" y1="8" x2="14.5" y2="21" stroke="#4b5563" strokeWidth="1" />
                    <line x1="8" y1="23" x2="8" y2="24" stroke="#4b5563" strokeWidth="1.6" />
                    <line x1="16" y1="23" x2="16" y2="24" stroke="#4b5563" strokeWidth="1.6" />
                  </svg>
                  <div style={{ flex: 1, height: '1px', background: '#d1d5db' }} />
                </div>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: '9.5px', color: '#4b5563', textTransform: 'uppercase' }}>To</div>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#111', textTransform: 'uppercase' }}>{lead.to_city ?? '—'}</div>
                </div>
              </div>
              {/* Pickup/Delivery span the full width (gridColumn: '1 / -1')
                  with whiteSpace:'nowrap' so long month names (September/
                  November/December) never wrap onto a second line — Time/
                  Bags keep the original 2-up layout. Extra spacing after
                  the label (wordSpacing + a couple of literal spaces) adds
                  the requested gap before the date value. */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', fontSize: '11.5px', color: '#4b5563' }}>
                <div style={{ gridColumn: '1 / -1', whiteSpace: 'nowrap' }}><span style={{ color: '#4b5563' }}>Pickup:   </span><strong>{fmtDate(lead.pickup_date)}</strong></div>
                {lead.pickup_time && <div><span style={{ color: '#4b5563' }}>Time: </span><strong>{lead.pickup_time}</strong></div>}
                <div style={{ gridColumn: '1 / -1', whiteSpace: 'nowrap' }}><span style={{ color: '#4b5563' }}>Delivery:   </span><strong>{fmtDate(lead.delivery_date)}</strong></div>
                <div><span style={{ color: '#4b5563' }}>Bags: </span><strong>{lead.bags_count ?? '—'}</strong></div>
                {lead.flight_number && (
                  <div style={{ gridColumn: '1 / -1' }}>
                    <span style={{ color: '#4b5563' }}>Flight: </span>
                    <strong>{lead.flight_number}{lead.pnr ? ` / ${lead.pnr}` : ''}</strong>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Addresses */}
          {(lead.pickup_address || lead.drop_address) && (
            <div style={{ padding: '12px 36px 0', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', fontSize: '11.5px' }}>
              {lead.pickup_address && (
                <div style={{ background: '#f9fafb', borderRadius: '8px', padding: '10px 12px' }}>
                  <div style={{ fontSize: '9.5px', fontWeight: 700, textTransform: 'uppercase', color: '#4b5563', marginBottom: '5px' }}>Pickup Address</div>
                  {/* Address value made much more prominent per founder
                      feedback — was 11px/regular/#374151, now 15px/Bold/
                      dark so it stands out clearly. */}
                  <div style={{ fontSize: '15px', fontWeight: 700, color: '#111827' }}>{lead.pickup_address}</div>
                </div>
              )}
              {lead.drop_address && (
                <div style={{ background: '#f9fafb', borderRadius: '8px', padding: '10px 12px' }}>
                  <div style={{ fontSize: '9.5px', fontWeight: 700, textTransform: 'uppercase', color: '#4b5563', marginBottom: '5px' }}>Delivery Address</div>
                  <div style={{ fontSize: '15px', fontWeight: 700, color: '#111827' }}>{lead.drop_address}</div>
                </div>
              )}
            </div>
          )}

          {/* Pick Up Date/Time — directly below Pickup/Delivery Address.
              Dynamic from the actual booking (lead.pickup_date/
              lead.pickup_time), never hardcoded. Time run through
              fmtTimeLabel since it's stored as a 24-hour "HH:MM" value and
              needs converting to a readable 12-hour label. Uses the same
              default doc palette as every other card — no blue. */}
          {lead.pickup_date && (
            <div style={{ margin: '12px 36px 0', background: '#f9fafb', borderRadius: '8px', padding: '10px 14px', borderLeft: '3px solid #f97316', display: 'flex', gap: '20px', flexWrap: 'wrap', fontSize: '11.5px' }}>
              <div style={{ color: '#4b5563' }}>PICK UP DATE: <strong style={{ color: '#111827' }}>{fmtDate(lead.pickup_date)}</strong></div>
              {lead.pickup_time && (
                <div style={{ color: '#4b5563' }}>TIME: <strong style={{ color: '#111827' }}>{fmtTimeLabel(lead.pickup_time)}</strong></div>
              )}
            </div>
          )}

          {/* Line Items Table */}
          <div style={{ padding: '20px 36px 0' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
              <thead>
                <tr style={{ background: '#111827', color: '#fff' }}>
                  <th style={{ padding: '10px 14px', textAlign: 'left', fontWeight: 700, borderRadius: '6px 0 0 0' }}>#</th>
                  <th style={{ padding: '10px 14px', textAlign: 'left', fontWeight: 700 }}>Description</th>
                  <th style={{ padding: '10px 14px', textAlign: 'center', fontWeight: 700 }}>Qty</th>
                  <th style={{ padding: '10px 14px', textAlign: 'right', fontWeight: 700 }}>Rate</th>
                  <th style={{ padding: '10px 14px', textAlign: 'center', fontWeight: 700 }}>Tax</th>
                  <th style={{ padding: '10px 14px', textAlign: 'right', fontWeight: 700, borderRadius: '0 6px 0 0' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {lineItems.length > 0 ? lineItems.map((li, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid #f3f4f6' }}>
                    <td style={{ padding: '12px 14px', color: '#4b5563' }}>{idx + 1}</td>
                    <td style={{ padding: '12px 14px' }}>
                      <div style={{ fontWeight: 700, color: '#111' }}>{li.name}</div>
                      {li.description && <div style={{ fontSize: '11.5px', color: '#4b5563', marginTop: '2px' }}>{li.description}</div>}
                    </td>
                    <td style={{ padding: '12px 14px', textAlign: 'center', color: '#374151' }}>{li.quantity}</td>
                    <td style={{ padding: '12px 14px', textAlign: 'right', color: '#374151' }}>{fmtRs(li.rate)}</td>
                    <td style={{ padding: '12px 14px', textAlign: 'center', color: '#4b5563', fontSize: '11.5px' }}>
                      GST {li.tax_pct ?? 5}%
                    </td>
                    <td style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 700, color: '#111' }}>{fmtRs(li.amount)}</td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan={6} style={{ padding: '20px 14px', textAlign: 'center', color: '#4b5563', fontSize: '12.5px' }}>
                      No line items — generate a quote first.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Totals + Payment */}
          <div style={{ padding: '16px 36px 24px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', alignItems: 'start' }}>

            {/* Payment details */}
            <div style={{ background: '#f9fafb', borderRadius: '10px', padding: '14px 16px' }}>
              <div style={{ fontSize: '9.5px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: '#4b5563', marginBottom: '8px' }}>Payment Details</div>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                <div style={{ flex: 1, fontSize: '11.5px', color: '#374151', lineHeight: '1.8' }}>
                  <div><span style={{ color: '#4b5563' }}>Bank: </span>Indian Overseas Bank</div>
                  <div><span style={{ color: '#4b5563' }}>A/C No: </span><strong>171702000001297</strong></div>
                  <div><span style={{ color: '#4b5563' }}>IFSC: </span>IOBA0001717 · Gotri Road Branch</div>
                  <div style={{ marginTop: '6px', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '6px', padding: '6px 10px' }}>
                    <span style={{ color: '#9a3412', fontWeight: 700 }}>UPI: </span>
                    <strong style={{ color: '#111' }}>BAGDROP1717@IOB</strong>
                  </div>
                </div>
                <div style={{ textAlign: 'center', flexShrink: 0 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="https://api.qrserver.com/v1/create-qr-code/?size=80x80&data=upi%3A%2F%2Fpay%3Fpa%3DBAGDROP1717%40IOB%26pn%3DBagdrop%26cu%3DINR"
                    alt="UPI QR"
                    style={{ width: '76px', height: '76px', display: 'block', borderRadius: '4px', border: '1px solid #e5e7eb' }}
                  />
                  <div style={{ fontSize: '8.5px', color: '#4b5563', marginTop: '3px' }}>Scan to Pay</div>
                </div>
              </div>
            </div>

            {/* Totals */}
            <div>
              <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', color: '#4b5563', marginBottom: '6px' }}>
                  <span>Sub Total</span><span>{fmtRs(subtotal)}</span>
                </div>
                {(lead.quote_discount_amt ?? 0) > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', color: '#dc2626', fontWeight: 700, marginBottom: '6px' }}>
                    <span>
                      {lead.quote_discount_pct
                        ? `Discount (${lead.quote_discount_pct}%)`
                        : 'Discount'}
                    </span>
                    <span>− {fmtRs(lead.quote_discount_amt!)}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', color: '#4b5563', marginBottom: '6px' }}>
                  <span>CGST @ 2.5%</span><span>{fmtRs(taxTotal / 2)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', color: '#4b5563', marginBottom: '8px' }}>
                  <span>SGST @ 2.5%</span><span>{fmtRs(taxTotal / 2)}</span>
                </div>
                {lineItems.some(i => i.tax_pct === 0) && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', color: '#4b5563', marginBottom: '8px' }}>
                    <span>Insurance (no GST)</span><span>{fmtRs(lineItems.filter(i => i.tax_pct === 0).reduce((n, i) => n + i.amount, 0))}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '2px solid #111', paddingTop: '10px' }}>
                  <span style={{ fontSize: '14px', fontWeight: 800, color: '#111' }}>Total Amount</span>
                  <span style={{ fontSize: '18px', fontWeight: 900, color: '#f97316' }}>{fmtRs(grandTotal)}</span>
                </div>
              </div>
              {grandTotal > 0 && (
                <div style={{ marginTop: '10px', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '8px', padding: '8px 12px' }}>
                  <div style={{ fontSize: '9.5px', fontWeight: 700, color: '#9a3412', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '3px' }}>Amount in Words</div>
                  <div style={{ fontSize: '11.5px', fontWeight: 600, color: '#111', fontStyle: 'italic' }}>{toWords(grandTotal)}</div>
                </div>
              )}
            </div>
          </div>

          {/* Subject Text — shows the quote's actual Subject field
              (quote_subject from the New Quote form), unchanged
              functionality; only the label was renamed from "Notes". */}
          {lead.quote_subject && (
            <div style={{ margin: '0 36px 16px', background: '#f9fafb', borderRadius: '8px', padding: '12px 14px', borderLeft: '3px solid #f97316' }}>
              <div style={{ fontSize: '9.5px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: '#4b5563', marginBottom: '4px' }}>Subject Text</div>
              <div style={{ fontSize: '12.5px', color: '#374151' }}>{lead.quote_subject}</div>
            </div>
          )}

          {/* Customer Note — same "accepted but never rendered" bug as
              QuotePDF.tsx (fixed there 2026-09-10), just in this separate
              on-screen HTML preview. This preview and QuotePDF.tsx are two
              independent renderers of the same quote (this one drawn with
              plain HTML/CSS for the browser, QuotePDF.tsx with react-pdf
              primitives for the actual PDF) — a fix in one was never going
              to show up in the other. Same box style as Subject Text,
              placed right after it, only shown when a note was entered. */}
          {lead.quote_notes && (
            <div style={{ margin: '0 36px 16px', background: '#f9fafb', borderRadius: '8px', padding: '12px 14px', borderLeft: '3px solid #f97316' }}>
              <div style={{ fontSize: '9.5px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: '#4b5563', marginBottom: '4px' }}>Customer Note</div>
              <div style={{ fontSize: '12.5px', color: '#374151' }}>{lead.quote_notes}</div>
            </div>
          )}

          {/* Delivery Timeline (always shown; mirrors QuotePDF.tsx) */}
          <div style={{ margin: '0 36px 16px', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '8px', padding: '12px 14px', borderLeft: '3px solid #f97316' }}>
            <div style={{ fontSize: '9.5px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: '#9a3412', marginBottom: '4px' }}>Delivery Timeline</div>
            <div style={{ fontSize: '12.5px', color: '#374151' }}>
              Delivery to all locations takes a minimum of <b>{DELIVERY_DAYS}</b>. The timeline is counted from the date we receive your bags, so it depends on when they are handed over to us.
            </div>
          </div>

          {/* Terms */}
          <div style={{ margin: '0 36px', borderTop: '1px solid #f3f4f6', paddingTop: '14px', paddingBottom: '20px' }}>
            <div style={{ fontSize: '10.5px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: '#374151', marginBottom: '8px' }}>Terms &amp; Conditions</div>
            {lead.quote_terms ? (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 20px', fontSize: '10.5px', color: '#4b5563', lineHeight: '1.5' }}>
                {[...lead.quote_terms.split('\n').filter(Boolean), ...(/airline fails to deliver/i.test(lead.quote_terms) ? [] : [AIRLINE_NON_DELIVERY_TERM])].map((line, i) => {
                  // Saved terms text is already numbered ("1. Booking Confirmation : ...") —
                  // strip the leading "1." / "1)" so it doesn't double up with the badge below.
                  const text = normalizeCancelTerm(line.replace(/^\s*\d+[.)]\s*/, ''))
                  const isCancel = isCancelTerm(text)
                  return (
                    <div key={i} style={{ display: 'flex', gap: '5px', ...(isCancel ? { background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '6px', padding: '4px 8px', color: '#9a3412' } : {}) }}>
                      <span style={{ color: '#f97316', fontWeight: 700, flexShrink: 0 }}>{i + 1}.</span>
                      <span>{boldParts(text).map((p, j) => p.bold ? <b key={j} style={{ fontWeight: 800 }}>{p.text}</b> : <span key={j}>{p.text}</span>)}</span>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 20px', fontSize: '10.5px', color: '#4b5563', lineHeight: '1.5' }}>
                {QUOTE_TERMS.map((t, i) => (
                  <div key={i} style={{ display: 'flex', gap: '5px', ...(isCancelTerm(t) ? { background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '6px', padding: '4px 8px', color: '#9a3412' } : {}) }}>
                    <span style={{ color: '#f97316', fontWeight: 700, flexShrink: 0 }}>{i + 1}.</span>
                    <span>{boldParts(t).map((p, j) => p.bold ? <b key={j} style={{ fontWeight: 800 }}>{p.text}</b> : <span key={j}>{p.text}</span>)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Footer */}
          <div style={{ margin: '0 36px', borderTop: '1px solid #f3f4f6', padding: '14px 0 28px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <div style={{ fontSize: '10.5px', color: '#4b5563', lineHeight: '1.6' }}>
              <div style={{ fontWeight: 700, color: '#374151', fontSize: '11.5px', marginBottom: '2px' }}>BAGDROP LOGISTICS SOLUTIONS PVT. LTD.</div>
              <div>TF-302, Ananta Stallion, Gotri Sevasi Road, Vadodara – 391101</div>
              <div>GSTIN: 24AAACC9320N2ZL · CIN: U63090GJ2023PTC142601</div>
              <div>📞 63 5711 5711 / 63 5733 5733 · ✉ info@bagdrop.co · 🌐 www.bagdrop.co</div>
            </div>
            {/* width: 'max-content' — sizes this column to its widest line
                ("For Bagdrop Logistics Solutions Pvt. Ltd."), so the
                signature image (centered via margin auto) and the
                border-top rule (width 100%) both line up against that same
                width instead of a guessed fixed px value that used to be
                narrower than the text beneath it. */}
            <div style={{ textAlign: 'center', width: 'max-content' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/signature-stamp.png" alt="Authorized Signatory" style={{ width: '54px', height: '54px', margin: '0 auto', display: 'block' }} />
              <div style={{ width: '100%', borderTop: '1px solid #374151', paddingTop: '6px', fontSize: '10.5px', color: '#374151', fontWeight: 600, whiteSpace: 'nowrap' }}>
                Authorized Signatory
              </div>
              <div style={{ fontSize: '9.5px', color: '#4b5563', marginTop: '2px', whiteSpace: 'nowrap' }}>
                For Bagdrop Logistics Solutions Pvt. Ltd.
              </div>
            </div>
          </div>
        </div>

        {/* ═══════════════════════════════════════════════════════════
            WORKFLOW PANEL (no-print)
        ════════════════════════════════════════════════════════════ */}
        {booking && <FamilyGuestsCard bookingId={booking.id} />}
        {booking && <IdentityCard bookingId={booking.id} />}
        {booking && key && <BookingDocumentsPanel adminKey={key} bookingId={booking.id} />}
        {booking && (
          <div className="no-print mx-auto mt-6 w-full max-w-6xl px-6">
            <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">

              {/* Header */}
              <div className="border-b border-gray-100 px-6 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-gray-800">Booking Workflow</h2>
                    <p className="mt-0.5 text-xs text-gray-500">
                      {booking.tracking_id} · {booking.customer_email ?? lead.email ?? lead.phone}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {/* Admin Approve — applies to every status-changing button
                        below (Confirm Booking, Schedule Pickup, Picked Up, In
                        Transit, Out for Delivery, Delivered, Completed, etc.)
                        while checked: moves the booking forward without
                        emailing/WhatsApp-ing the customer, e.g. because they
                        were already told separately. Toggle it on right
                        before clicking whichever step button you need —
                        it stays on until you turn it off again. */}
                    <label title="While checked, the next workflow action you click updates status/history only — no customer WhatsApp/email is sent for it."
                      className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-semibold text-gray-500 cursor-pointer select-none hover:border-gray-300">
                      <input type="checkbox" checked={adminApproveMode} onChange={e => setAdminApproveMode(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-gray-300 text-orange-500 focus:ring-orange-400" />
                      Admin Approve (no customer notification)
                    </label>
                    {!NO_BACK_STATUSES.has(booking.status) && (
                      <button
                        onClick={() => setHistoricalOpen(true)}
                        title="For bookings already delivered before this workflow existed — skips straight to Completed with no customer notifications"
                        className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-semibold text-gray-500 hover:border-gray-300 hover:text-gray-700 transition-colors"
                      >
                        <CheckCircle className="h-3.5 w-3.5" />
                        Mark as Completed (No Notifications)
                      </button>
                    )}
                    {canGoBack && (
                      <button
                        onClick={() => setBackOpen(true)}
                        className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-100 transition-colors"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Previous Step
                      </button>
                    )}
                    {/* BagDrop Operational Baggage Tag System (Phase 1) —
                        tags only actually generate once status reaches
                        Confirmed (enforced server-side); the page itself
                        shows a clear message if it's opened earlier. */}
                    <button
                      onClick={() => window.open(`/admin/bookings/${booking.id}/bag-tags`, '_blank')}
                      title="Generate/print BagDrop operational bag tags — available once this booking is Confirmed"
                      className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-semibold text-gray-500 hover:border-gray-300 hover:text-gray-700 transition-colors"
                    >
                      Bag Tags
                    </button>
                    <span className={`rounded-full px-3 py-1 text-xs font-bold ${STATUS_COLOR[booking.status] ?? 'bg-gray-100 text-gray-600'}`}>
                      {STATUS_LABEL[booking.status] ?? booking.status}
                    </span>
                  </div>
                </div>
              </div>

              {/* Progress strip — every step is visible at once: equal-width
                  columns, connectors drawn between neighbouring columns.
                  No horizontal scroll, so no step is cut off. */}
              <div className="px-6 py-4">
                <div className="grid gap-y-5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                  {steps.map((step, idx) => {
                    const done    = stepIsAtOrPast(step.key) && !stepIsCurrent(step.key)
                    const current = stepIsCurrent(step.key)
                    const endOfRow = idx % cols === cols - 1
                    return (
                      <div key={step.key} className="relative flex flex-col items-center px-1">
                        {idx < steps.length - 1 && !endOfRow && (
                          <div className={`absolute left-1/2 top-3 h-0.5 w-full ${stepIsAtOrPast(steps[idx + 1].key) ? 'bg-green-400' : 'bg-gray-200'}`} />
                        )}
                        <div className={`relative z-10 flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold transition-colors ${
                          done    ? 'bg-green-500 text-white' :
                          current ? 'bg-orange-500 text-white ring-2 ring-orange-200' :
                                    'bg-gray-100 text-gray-400'
                        }`}>
                          {done ? '✓' : idx + 1}
                        </div>
                        <span className={`mt-1.5 text-center text-[12px] leading-snug ${
                          done ? 'text-green-600 font-semibold' :
                          current ? 'text-orange-600 font-bold' :
                          'text-gray-500'
                        }`}>
                          {step.label}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* ── Action Cards — one per step, gated by sequence ── */}
              <div className="border-t border-gray-100 px-6 pb-6 pt-4 space-y-3">
                <p className="text-xs font-bold uppercase tracking-widest text-gray-400">Next Action</p>

                {/* Error / success messages */}
                {actionError && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700">
                    {actionError}
                    <button onClick={() => setActionError(null)} className="ml-3 text-red-400 hover:text-red-600">✕</button>
                  </div>
                )}

                {/* ── Step 3: Send Quote ── */}
                {atStatus('quote_created', 'inquiry') && (
                  <div className="rounded-xl border border-purple-100 bg-purple-50 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-purple-600">📄 Step 3 — Send Quote to Customer</p>
                    <p className="text-sm text-purple-700">
                      The quote has been created. Send it to the customer via WhatsApp or Email.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {/* WhatsApp Quote — generates the PDF, uploads it,
                          then opens WhatsApp with a pre-filled message that
                          includes the download link (see
                          doSendQuoteWhatsApp — WhatsApp Web's compose link
                          can't attach a real file, only text). */}
                      <button
                        onClick={() => doSendQuoteWhatsApp()}
                        disabled={!!acting || sendingQuoteWhatsApp}
                        className="flex items-center gap-2 rounded-lg bg-green-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-40 transition-colors">
                        {sendingQuoteWhatsApp
                          ? <Loader2 className="h-4 w-4 animate-spin" />
                          : <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>}
                        {sendingQuoteWhatsApp ? 'Preparing…' : 'Send Quote via WhatsApp'}
                      </button>

                      {/* Email Quote */}
                      <button onClick={doSendQuote} disabled={!!acting}
                        className="flex items-center gap-2 rounded-lg bg-purple-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-purple-700 disabled:opacity-40 transition-colors">
                        {acting === 'send_quote' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                        {acting === 'send_quote' ? 'Sending...' : 'Send Quote Email →'}
                      </button>

                      {/* Mark as sent (bypass) */}
                      <button
                        onClick={() => patchBooking('send_quote', { status: 'quote_sent' })}
                        disabled={!!acting}
                        className="flex items-center gap-2 rounded-lg border border-purple-200 bg-white px-4 py-2.5 text-sm font-semibold text-purple-700 hover:bg-purple-50 disabled:opacity-40 transition-colors">
                        ✓ Already Sent — Mark as Sent
                      </button>
                    </div>
                    {actionSuccess === 'send_quote' && <p className="text-xs text-green-600 font-semibold">✅ Status updated to Quote Sent.</p>}
                  </div>
                )}

                {/* ── Step 4: Quote Response ── */}
                {atStatus('quote_sent') && (
                  <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-blue-600">📬 Step 4 — Record Customer Response</p>
                    <p className="text-sm text-blue-700">Quote has been sent. Record whether the customer accepted or rejected it.</p>
                    {/* API re-send of the quote template + PDF. Status is NOT changed. */}
                    <button type="button" onClick={() => doSendQuoteWhatsApp(true)} disabled={!!acting || sendingQuoteWhatsApp}
                      className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-green-700 disabled:opacity-40 transition-colors">
                      {sendingQuoteWhatsApp ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageCircle className="h-4 w-4" />}
                      {sendingQuoteWhatsApp ? 'Preparing…' : 'Send / Resend Quote on WhatsApp'}
                    </button>
                    {!showRejectForm ? (
                      <div className="flex flex-wrap gap-2">
                        <button onClick={doMarkQuoteAccepted} disabled={!!acting}
                          className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-40 transition-colors">
                          {acting === 'accept_quote' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
                          Quote Accepted ✓
                        </button>
                        <button onClick={() => setShowRejectForm(true)} disabled={!!acting}
                          className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-40 transition-colors">
                          Quote Rejected ✕
                        </button>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-red-100 bg-red-50 p-4 space-y-3">
                        <p className="text-xs font-bold text-red-500">Record Rejection Reason</p>
                        <select value={rejectReason} onChange={e => setRejectReason(e.target.value)}
                          className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-red-400">
                          <option value="">Select reason…</option>
                          {['Price too high','Chose another provider','Trust issue','Service not required','Timeline not suitable','Changed travel plans','No response from customer','Other'].map(r => (
                            <option key={r}>{r}</option>
                          ))}
                        </select>
                        <textarea rows={2} value={rejectComment} onChange={e => setRejectComment(e.target.value)}
                          placeholder="Optional comment…"
                          className="w-full resize-none rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-red-400" />
                        <div className="flex gap-2">
                          <button onClick={doMarkQuoteRejected} disabled={!!acting || !rejectReason}
                            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-40">
                            {acting === 'reject_quote' ? '…' : 'Confirm Rejection'}
                          </button>
                          <button onClick={() => setShowRejectForm(false)}
                            className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                    {actionSuccess === 'accept_quote' && <p className="text-xs text-green-600 font-semibold">✅ Quote accepted. Status updated.</p>}
                    {actionSuccess === 'reject_quote' && <p className="text-xs text-red-600 font-semibold">✕ Quote rejected and recorded.</p>}

                    {/* Sales Follow-up & Reminder System — stops the
                        automated "Customer Follow-up Required" WhatsApp/
                        email reminder for this lead without recording an
                        accept/reject outcome (e.g. customer called and
                        said they're still deciding). Purely additive. */}
                    <div className="border-t border-blue-100 pt-3">
                      {lead?.customer_responded_at ? (
                        <p className="text-xs font-semibold text-gray-500">
                          🟢 Customer responded {new Date(lead.customer_responded_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} — follow-up reminders stopped.
                        </p>
                      ) : (
                        <button onClick={doMarkCustomerResponded} disabled={!!acting}
                          className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40 transition-colors">
                          {acting === 'mark_responded' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                          Mark Customer Responded (stop follow-up reminders)
                        </button>
                      )}
                      {actionSuccess === 'mark_responded' && <p className="mt-1 text-xs text-green-600 font-semibold">✅ Recorded — follow-up reminders stopped for this lead.</p>}
                    </div>
                  </div>
                )}

                {/* ── Step 5: Send Payment Request ── */}
                {atStatus('accepted') && (() => {
                  const amt = Number(booking.total_amount ?? 0)
                  const upi = upiId || 'BAGDROP1717@IOB'
                  const upiLink = amt > 0 ? `upi://pay?pa=${upi}&pn=Bagdrop&am=${amt}&cu=INR&tn=${booking.tracking_id}` : ''
                  const qrUrl = upiLink ? `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(upiLink)}` : null
                  return (
                    <div className="rounded-xl border border-amber-100 bg-amber-50 p-4 space-y-3">
                      <p className="text-xs font-bold uppercase tracking-widest text-amber-600">💳 Step 5 — Send Payment Request</p>
                      <div className="flex flex-wrap gap-4">
                        {qrUrl && (
                          <div className="flex flex-col items-center gap-1 shrink-0">
                            <img src={qrUrl} alt="UPI QR" width={100} height={100} className="rounded-xl border border-amber-200" />
                            <p className="text-[10px] font-mono text-gray-500">{upi}</p>
                            <p className="text-sm font-bold text-gray-800">₹{amt.toLocaleString('en-IN')}</p>
                          </div>
                        )}
                        <div className="flex-1 space-y-2 min-w-[200px]">
                          <button onClick={doSendPaymentRequest} disabled={!!acting}
                            className="flex w-full items-center justify-center gap-2 rounded-lg bg-green-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-40 transition-colors">
                            {acting === 'send_payment' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                            {acting === 'send_payment' ? 'Sending...' : 'Send Payment Request via WhatsApp →'}
                          </button>
                          <p className="text-[10px] text-amber-600">Updates status to Payment Requested + opens WhatsApp with UPI link.</p>
                        </div>
                      </div>
                      {actionSuccess === 'send_payment' && <p className="text-xs text-green-600 font-semibold">✅ Payment request sent. Status: Payment Requested.</p>}
                    </div>
                  )
                })()}

                {/* ── Step 6: Mark Payment Received (or Admin Approve) ── */}
                {atStatus('payment_pending') && (
                  <div className="rounded-xl border border-yellow-100 bg-yellow-50 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-yellow-600">💰 Step 6 — Confirm Payment Received</p>
                    <p className="text-sm text-yellow-700">Awaiting customer payment. Once received, choose UPI or Cash, add the UTR / receipt no. and confirm.</p>
                    {convertibleUploadPayment && (
                      <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-700">
                        An approved payment-proof upload of {fmtRs(convertibleUploadPayment.amount)} is already on file for this booking.
                        Confirming below will apply that same payment — it won&apos;t create a second entry.
                      </p>
                    )}
                    {showPaymentInput ? (
                      <div className="space-y-2">
                        <div className="flex gap-2">
                          {([['upi', '📱 UPI / Online'], ['cash', '💵 Cash (paid at office)']] as const).map(([m, label]) => (
                            <button key={m} type="button" onClick={() => setPaymentMethod(m)}
                              className={`rounded-lg border px-3 py-2 text-sm font-semibold transition-colors ${paymentMethod === m ? 'border-green-600 bg-green-600 text-white' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}>
                              {label}
                            </button>
                          ))}
                        </div>
                        <input type="text" placeholder={paymentMethod === 'cash' ? 'Cash receipt no. / received by (optional)' : 'UTR / Payment Reference (optional)'}
                          value={paymentRef} onChange={e => setPaymentRef(e.target.value)}
                          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-green-400" />
                        <div className="flex gap-2">
                          <button onClick={doMarkPaymentReceived} disabled={!!acting || submittingPayment}
                            className="flex items-center gap-2 rounded-lg bg-green-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-40">
                            {(acting === 'mark_payment' || submittingPayment) ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
                            {(acting === 'mark_payment' || submittingPayment) ? 'Processing...' : 'Confirm Payment Received ✓'}
                          </button>
                          <button onClick={() => setShowPaymentInput(false)}
                            className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <button onClick={() => setShowPaymentInput(true)} disabled={!!acting}
                          className="flex items-center gap-2 rounded-lg bg-green-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-40 transition-colors">
                          <CheckCircle className="h-4 w-4" /> Mark Payment Received →
                        </button>
                        <button onClick={doAdminApprove} disabled={!!acting}
                          className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-100 px-4 py-2.5 text-sm font-semibold text-amber-800 hover:bg-amber-200 disabled:opacity-40 transition-colors">
                          {acting === 'admin_approve' ? <Loader2 className="h-4 w-4 animate-spin" /> : '🏦'}
                          Admin Approve — Pay Later (VIP / Credit)
                        </button>
                      </div>
                    )}
                    {actionSuccess === 'mark_payment' && <p className="text-xs text-green-600 font-semibold">✅ Payment confirmed.</p>}
                    {actionSuccess === 'admin_approve' && <p className="text-xs text-amber-700 font-semibold">🏦 Admin approved (pay later).</p>}
                  </div>
                )}

                {/* ── Payment Proof Upload + Verification (spec items 1–3) ──
                     Shown once payment is received/admin-approved. Upload
                     never marks the payment approved by itself — it just
                     notifies Accounts and puts it in Pending Verification. ── */}
                {atStatus('payment_received', 'payment_approved') && (
                  <div className="rounded-xl border border-teal-100 bg-teal-50 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-teal-600">🧾 Payment Proof &amp; Verification</p>

                    {booking.payment_verification_status === 'pending_verification' && (
                      <div className="rounded-lg border border-amber-300 bg-amber-100 px-3 py-2.5 space-y-2">
                        <p className="text-sm font-semibold text-amber-800">⏳ Payment Verification Pending</p>
                        <p className="text-xs text-amber-700">Accounts (anil@bagdrop.co / WhatsApp) has been notified. Waiting for them to check and approve.</p>
                        <div className="flex gap-2">
                          <button onClick={() => doVerifyPayment('approve')} disabled={!!verifyingProof}
                            className="flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-40">
                            {verifyingProof === 'approve' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle className="h-3.5 w-3.5" />}
                            Approve Payment
                          </button>
                          <button onClick={() => doVerifyPayment('reject')} disabled={!!verifyingProof}
                            className="flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-40">
                            {verifyingProof === 'reject' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : '✕'}
                            Reject
                          </button>
                        </div>
                      </div>
                    )}

                    {booking.payment_verification_status === 'verified' && (
                      <p className="text-sm font-semibold text-green-700">✅ Payment verified and approved by Accounts.</p>
                    )}

                    {(!booking.payment_verification_status || booking.payment_verification_status === 'rejected') && (
                      <div className="space-y-2">
                        {booking.payment_verification_status === 'rejected' && (
                          <p className="text-xs font-semibold text-red-600">Previous proof was rejected — upload a new one below.</p>
                        )}
                        <p className="text-xs text-teal-700">Upload the customer&apos;s payment screenshots or PDF receipts. If they paid in two parts, choose both files together or one after the other. This notifies Accounts to check and approve it — it does not mark the payment approved on its own.</p>
                        <ScreenshotPicker files={proofFiles} onChange={setProofFiles} disabled={uploadingProof} />
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="text-xs font-semibold text-teal-800">
                            Amount received (₹)
                          </label>
                          <input type="number" min="0" step="0.01"
                            value={proofAmount}
                            onChange={e => setProofAmount(e.target.value)}
                            placeholder={String(outstandingAmount)}
                            className="w-32 rounded-lg border border-teal-200 px-2 py-1 text-xs text-gray-700" />
                          <span className="text-[11px] text-teal-600">Outstanding: ₹{outstandingAmount.toLocaleString('en-IN')} — defaults to this if left blank</span>
                        </div>
                        <button onClick={doUploadPaymentProof} disabled={proofFiles.length === 0 || uploadingProof}
                          className="flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-40">
                          {uploadingProof ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
                          {uploadingProof ? 'Uploading...' : proofFiles.length > 1 ? `Upload ${proofFiles.length} Proofs` : 'Upload Proof'}
                        </button>
                      </div>
                    )}

                    {!showAddProofs && proofMsg && <p className="text-xs font-semibold text-green-700">{proofMsg}</p>}
                    {!showAddProofs && proofErr && <p className="text-xs font-semibold text-red-600">{proofErr}</p>}
                  </div>
                )}

                {/* ── Payment screenshots on file ── stays available after the first upload and
                     for the rest of the booking, so a second half can be added later. ── */}
                {showAddProofs && (
                  <div className="rounded-xl border border-teal-100 bg-teal-50 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-teal-600">📎 Payment screenshots{savedProofs.length > 0 ? ` (${savedProofs.length})` : ''}</p>
                    <SavedScreenshots files={savedProofs} />
                    <p className="text-xs text-teal-700">Second payment received later? Add its screenshot here. The earlier ones stay. This doesn&apos;t change the amount or message anyone.</p>
                    <ScreenshotPicker files={proofFiles} onChange={setProofFiles} disabled={uploadingProof} />
                    {proofFiles.length > 0 && (
                      <button onClick={doAddMoreProofs} disabled={uploadingProof}
                        className="flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-40">
                        {uploadingProof ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
                        {uploadingProof ? 'Uploading...' : `Add ${proofFiles.length} screenshot${proofFiles.length > 1 ? 's' : ''}`}
                      </button>
                    )}
                    {proofMsg && <p className="text-xs font-semibold text-green-700">{proofMsg}</p>}
                    {proofErr && <p className="text-xs font-semibold text-red-600">{proofErr}</p>}
                  </div>
                )}

                {/* ── Step 7: Confirm Booking ── (after payment_received or payment_approved) */}
                {(atStatus('payment_received', 'payment_approved') && !atOrPast('confirmed')) && (
                  <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-blue-600">
                      {booking.status === 'payment_approved' ? '🏦 Admin Approved' : '✅ Payment Received'} — Step 7: Confirm Booking
                    </p>
                    <p className="text-sm text-blue-700">Confirm the booking to proceed to invoicing and operations.</p>
                    <button onClick={doConfirmBooking} disabled={!!acting}
                      className="flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-40 transition-colors">
                      {acting === 'confirm' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
                      {acting === 'confirm' ? 'Processing...' : 'Confirm Booking →'}
                    </button>
                    {actionSuccess === 'confirm' && <p className="text-xs text-green-600 font-semibold">🎉 Booking confirmed! Proceed to send the indemnity bond below.</p>}
                  </div>
                )}

                {/* ── Step 7b: Send Indemnity Bond ──
                     Reuses the existing signed indemnity-bond PDF (never
                     redesigned) — the customer completes it on a secure,
                     OTP-verified link at www.bagdrop.co/indemnity/[token]. ── */}
                {atStatus('confirmed') && (
                  <div className="rounded-xl border border-amber-100 bg-amber-50 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-amber-600">📝 Step 7b — Send Indemnity Bond</p>
                    <p className="text-sm text-amber-700">
                      Send the customer a secure link to review, verify their identity via OTP, and digitally sign
                      the indemnity bond before we schedule pickup.
                    </p>
                    <button onClick={doSendIndemnityBond} disabled={sendingIndemnity}
                      className="flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-600 disabled:opacity-40 transition-colors">
                      {sendingIndemnity ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      {sendingIndemnity ? 'Sending...' : 'Send Indemnity Bond →'}
                    </button>
                    {actionSuccess === 'send_indemnity' && (
                      <div className="rounded-lg border border-green-200 bg-white px-3 py-2 text-xs text-green-700 space-y-1">
                        <p className="font-semibold">✅ Indemnity bond link sent via email{booking.customer_phone ? ' + WhatsApp' : ''}.</p>
                        {indemnityLink && <p className="break-all font-mono text-gray-500">{indemnityLink}</p>}
                      </div>
                    )}
                    {actionError && <p className="text-xs font-semibold text-red-600">{actionError}</p>}
                  </div>
                )}

                {/* ── Step 7c: Indemnity Bond Signed & Submitted ──
                     Completed by the CUSTOMER on the public link, not by an
                     admin click — this card is a status/waiting view, plus
                     a resend option and an offline-override escape hatch. ── */}
                {atStatus('indemnity_bond_sent') && (
                  <div className="rounded-xl border border-lime-100 bg-lime-50 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-lime-700 flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5" /> Step 7c — Awaiting Signed Indemnity Bond
                    </p>
                    <p className="text-sm text-lime-800">
                      Waiting for the customer to verify their identity and sign the indemnity bond via the link sent.
                      This step advances automatically once they submit — no action needed unless the link expired.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button onClick={doSendIndemnityBond} disabled={sendingIndemnity}
                        className="flex items-center gap-2 rounded-lg border border-lime-300 bg-white px-4 py-2 text-xs font-semibold text-lime-700 hover:bg-lime-100 disabled:opacity-40 transition-colors">
                        {sendingIndemnity ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                        Resend Link
                      </button>
                      <button onClick={doMarkIndemnitySignedOffline} disabled={!!acting}
                        className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40 transition-colors">
                        {acting === 'mark_indemnity_signed_offline' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : '✍️'}
                        Mark Signed (Offline / Paper Bond)
                      </button>
                    </div>
                    {actionSuccess === 'send_indemnity' && indemnityLink && (
                      <p className="break-all rounded-lg border border-green-200 bg-white px-3 py-2 text-xs font-mono text-gray-500">{indemnityLink}</p>
                    )}
                  </div>
                )}

                {/* ── Indemnity Bond Documents (admin review) ──
                     Shown only while the booking is actually on an
                     indemnity step (Sent or Signed) — same single-card-
                     per-step convention as every other card here. Once
                     the booking moves on to Invoice/Pickup/Delivery this
                     card hides too; by then it's already been reviewed. ── */}
                {(() => {
                  if (!atStatus('indemnity_bond_sent', 'indemnity_bond_signed')) return null
                  const bond = indemnityDocs?.bond
                  const urls = indemnityDocs?.urls
                  return (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                      <p className="text-xs font-bold uppercase tracking-widest text-slate-600 flex items-center gap-1.5">
                        <ShieldCheck className="h-3.5 w-3.5" /> Indemnity Bond Documents
                      </p>

                      {indemnityDocsLoading && !bond && (
                        <p className="flex items-center gap-2 text-xs text-slate-500">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading…
                        </p>
                      )}

                      {!indemnityDocsLoading && !bond && (
                        <p className="text-xs text-slate-500">Not submitted yet.</p>
                      )}

                      {bond && (
                        <>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className={
                              'rounded-full px-2.5 py-1 font-semibold ' +
                              (bond.document_status === 'approved' ? 'bg-green-100 text-green-700'
                                : bond.document_status === 'rejected' ? 'bg-red-100 text-red-700'
                                : bond.document_status === 'resubmission_requested' ? 'bg-amber-100 text-amber-700'
                                : 'bg-gray-100 text-gray-600')
                            }>
                              {bond.document_status.replace(/_/g, ' ')}
                            </span>
                            <span className="text-slate-500">
                              {bond.submitted_at ? `Submitted ${fmtDateTime(bond.submitted_at)}` : 'Not yet submitted'}
                            </span>
                            <span className="text-slate-500">
                              · OTP {bond.otp_verified ? `verified ${fmtDateTime(bond.otp_verified_at)}` : 'step not required'}
                            </span>
                          </div>

                          {(bond.aadhaar_number || bond.passport_number || bond.licence_number) && (
                            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-600 sm:grid-cols-3">
                              {bond.aadhaar_number  && <span><span className="text-slate-400">Aadhaar:</span> {bond.aadhaar_number}</span>}
                              {bond.passport_number && <span><span className="text-slate-400">Passport:</span> {bond.passport_number}</span>}
                              {bond.licence_number  && <span><span className="text-slate-400">Licence:</span> {bond.licence_number}</span>}
                            </div>
                          )}

                          {bond.submitted_at && (
                            <div className="flex flex-wrap gap-2">
                              {bond.has_signed_pdf && urls?.signed_bond_url && (
                                <a href={urls.signed_bond_url} target="_blank" rel="noopener noreferrer"
                                  className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                                  <FileText className="h-3.5 w-3.5" /> Signed Bond
                                </a>
                              )}
                              {bond.has_aadhaar_doc && urls?.aadhaar_url && (
                                <a href={urls.aadhaar_url} target="_blank" rel="noopener noreferrer"
                                  className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                                  <FileText className="h-3.5 w-3.5" /> Aadhaar
                                </a>
                              )}
                              {bond.has_passport_doc && urls?.passport_url && (
                                <a href={urls.passport_url} target="_blank" rel="noopener noreferrer"
                                  className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                                  <FileText className="h-3.5 w-3.5" /> Passport
                                </a>
                              )}
                              {bond.has_flight_ticket_doc && urls?.flight_ticket_url && (
                                <a href={urls.flight_ticket_url} target="_blank" rel="noopener noreferrer"
                                  className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                                  <FileText className="h-3.5 w-3.5" /> Flight Ticket
                                </a>
                              )}
                              {bond.has_extra_doc && urls?.extra_doc_url && (
                                <a href={urls.extra_doc_url} target="_blank" rel="noopener noreferrer"
                                  className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                                  <FileText className="h-3.5 w-3.5" /> Extra Doc
                                </a>
                              )}
                              <button onClick={loadIndemnityDocs} disabled={indemnityDocsLoading}
                                className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 disabled:opacity-40">
                                {indemnityDocsLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                                Refresh links
                              </button>
                            </div>
                          )}

                          {bond.review_note && (
                            <p className="text-xs text-slate-500">Last review note: {bond.review_note}</p>
                          )}

                          {bond.submitted_at && bond.document_status !== 'approved' && (
                            <div className="space-y-2 border-t border-slate-200 pt-3">
                              <input type="text" value={indemnityReviewNote} onChange={e => setIndemnityReviewNote(e.target.value)}
                                placeholder="Optional note (shown to customer for reject/resubmission)"
                                className="w-full rounded border border-gray-300 bg-white px-2.5 py-1.5 text-xs focus:border-orange-400 focus:outline-none" />
                              <div className="flex flex-wrap gap-2">
                                <button onClick={() => doReviewIndemnity('approve')} disabled={!!reviewingIndemnity}
                                  className="flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-40">
                                  {reviewingIndemnity === 'approve' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle className="h-3.5 w-3.5" />}
                                  Approve
                                </button>
                                <button onClick={() => doReviewIndemnity('reject')} disabled={!!reviewingIndemnity}
                                  className="flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-40">
                                  {reviewingIndemnity === 'reject' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : '✕'}
                                  Reject
                                </button>
                                <button onClick={() => doReviewIndemnity('request_resubmission')} disabled={!!reviewingIndemnity}
                                  className="flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-50 disabled:opacity-40">
                                  {reviewingIndemnity === 'request_resubmission' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                                  Request Resubmission
                                </button>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )
                })()}

                {/* ── Step 10: Schedule Pickup ──
                     Previously gated on 'invoice_sent' (after Steps 8/9,
                     which used to run right here). Invoicing now happens
                     only after Completed (see the new Step 17 near the
                     bottom), so this moves straight from the signed
                     indemnity bond to scheduling pickup. */}
                {atStatus('indemnity_bond_signed') && (
                  <div className="rounded-xl border border-orange-100 bg-orange-50 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-orange-600">📅 Step 10 — Schedule Pickup</p>
                    <p className="text-sm text-orange-700">Indemnity bond signed. Coordinate with customer to schedule bag pickup. Invoicing happens later, once this booking is Completed.</p>
                    <button onClick={doSchedulePickup} disabled={!!acting}
                      className="flex items-center gap-2 rounded-lg bg-orange-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-40 transition-colors">
                      {acting === 'schedule_pickup' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clock className="h-4 w-4" />}
                      {acting === 'schedule_pickup' ? 'Updating...' : 'Mark Pickup Scheduled →'}
                    </button>
                    {actionSuccess === 'schedule_pickup' && <p className="text-xs text-green-600 font-semibold">✅ Pickup scheduled.</p>}
                  </div>
                )}

                {/* ── Step 11: Bags Picked Up ── */}
                {atStatus('pickup_scheduled') && (
                  <div className="rounded-xl border border-violet-100 bg-violet-50 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-violet-600">📦 Step 11 — Bags Picked Up</p>
                    <p className="text-sm text-violet-700">Pickup scheduled. Confirm once your team collects the bags.</p>
                    <button onClick={doMarkPickedUp} disabled={!!acting}
                      className="flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-40 transition-colors">
                      {acting === 'mark_picked_up' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Package className="h-4 w-4" />}
                      {acting === 'mark_picked_up' ? 'Updating...' : 'Mark Bags Picked Up →'}
                    </button>
                    {actionSuccess === 'mark_picked_up' && <p className="text-xs text-green-600 font-semibold">✅ Bags picked up.</p>}
                  </div>
                )}

                {/* ── Step 12: In Transit ── */}
                {atStatus('picked_up') && (
                  <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-blue-600">🚛 Step 12 — In Transit</p>
                    <p className="text-sm text-blue-700">Bags collected. Mark in transit once shipment is on the way.</p>
                    <button onClick={doMarkInTransit} disabled={!!acting}
                      className="flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-40 transition-colors">
                      {acting === 'mark_in_transit' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Truck className="h-4 w-4" />}
                      {acting === 'mark_in_transit' ? 'Updating...' : 'Mark In Transit →'}
                    </button>
                    {actionSuccess === 'mark_in_transit' && <p className="text-xs text-green-600 font-semibold">✅ In transit.</p>}
                  </div>
                )}

                {/* ── Step 13: Out for Delivery ── */}
                {atStatus('in_transit') && (
                  <div className="rounded-xl border border-cyan-100 bg-cyan-50 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-cyan-600">🛵 Step 13 — Out for Delivery</p>
                    <p className="text-sm text-cyan-700">Shipment in transit. Mark out for delivery when agent is on the way.</p>
                    <button onClick={doMarkOutForDelivery} disabled={!!acting}
                      className="flex items-center gap-2 rounded-lg bg-cyan-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-cyan-700 disabled:opacity-40 transition-colors">
                      {acting === 'mark_out_delivery' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Truck className="h-4 w-4" />}
                      {acting === 'mark_out_delivery' ? 'Updating...' : 'Mark Out for Delivery →'}
                    </button>
                    {actionSuccess === 'mark_out_delivery' && <p className="text-xs text-green-600 font-semibold">✅ Out for delivery.</p>}
                  </div>
                )}

                {/* ── Step 13b: Driver Assignment & Share — destination-airport
                     service types only (Doorstep→Airport, Airport→Airport) ──
                     Single step, gated to Out for Delivery only — matches every
                     other step card's exclusivity. Two phases inside the one card:
                     enter driver name/mobile and save (+ optionally share
                     immediately), or once assigned, a read-only summary with just
                     a Share button. Never shows before Out for Delivery, and stops
                     showing once driver details have actually been sent (Step 14
                     — Mark Delivered — takes over from there). ── */}
                {atStatus('out_for_delivery') && showDriverDetailsStep && !booking.driver_details_sent_at && (
                  <div className="rounded-xl border border-indigo-100 bg-indigo-50 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-indigo-600">
                      🚕 Step 13b — {driverAssigned ? 'Share Driver Details' : 'Driver Assignment'}
                      {driverAssigned && <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-bold text-green-700">Assigned</span>}
                    </p>

                    {driverAssigned ? (
                      <>
                        <div className="rounded-lg border border-indigo-200 bg-white px-4 py-3 text-sm text-gray-700 space-y-1">
                          <p><span className="font-semibold text-gray-500">Driver:</span> {driverName} · {toE164(driverPhone, driverCountryIso2) || driverPhone}</p>
                        </div>
                        <button onClick={doShareDriverDetails} disabled={!!acting}
                          className="flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 transition-colors">
                          {acting === 'share_driver_details' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                          {acting === 'share_driver_details' ? 'Sending...' : 'Share Driver Details →'}
                        </button>
                      </>
                    ) : (
                      <>
                        <p className="text-sm text-indigo-700">
                          Out for delivery. Enter the driver assigned to this booking. The customer-facing
                          message is only sent when you click <strong>Save &amp; Share</strong> — never automatically.
                        </p>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <input type="text" placeholder="Driver Name *"
                            value={driverName} onChange={e => setDriverName(e.target.value)}
                            className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-indigo-400" />
                          <PhoneInput
                            countryIso2={driverCountryIso2}
                            nationalNumber={driverPhone}
                            onCountryChange={setDriverCountryIso2}
                            onNumberChange={setDriverPhone}
                            placeholder="Driver Mobile Number *"
                          />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button onClick={doSaveDriverDetails} disabled={savingDriver || !!acting}
                            className="flex items-center gap-2 rounded-lg border border-indigo-300 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-40 transition-colors">
                            {savingDriver ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                            {savingDriver ? 'Saving...' : 'Save Driver Details'}
                          </button>
                          <button onClick={doShareDriverDetails} disabled={!!acting}
                            className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 transition-colors">
                            {acting === 'share_driver_details' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                            {acting === 'share_driver_details' ? 'Sending...' : 'Save & Share Driver Details →'}
                          </button>
                        </div>
                      </>
                    )}
                    {driverSaveMsg && <p className="text-xs text-green-600 font-semibold">✅ {driverSaveMsg}</p>}
                    {actionSuccess === 'share_driver_details' && (
                      <p className="text-xs text-green-600 font-semibold">✅ Driver details sent.</p>
                    )}
                  </div>
                )}

                {/* ── Step 14: Delivered ──
                     Non-destination-airport service types: unlocks straight from Out for Delivery, exactly as before.
                     Destination-airport service types: unlocks after Driver Details Shared — OR if the booking is
                     back at Out for Delivery but driver_details_sent_at is already set (e.g. an
                     admin used Previous Step after a successful send). Without that second case,
                     re-visiting Out for Delivery after already sending leaves NO card visible at
                     all, since the Driver Assignment/Share card also hides once already sent. ── */}
                {((atStatus('out_for_delivery') && !showDriverDetailsStep) ||
                  atStatus('driver_details_shared') ||
                  (atStatus('out_for_delivery') && showDriverDetailsStep && !!booking.driver_details_sent_at)) && (
                  <div className="rounded-xl border border-green-100 bg-green-50 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-green-600">✅ Step 14 — Mark Delivered</p>
                    <p className="text-sm text-green-700">Delivery agent on the way. Mark delivered once bags reach the customer.</p>
                    <button onClick={doMarkDelivered} disabled={!!acting}
                      className="flex items-center gap-2 rounded-lg bg-green-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-40 transition-colors">
                      {acting === 'mark_delivered' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
                      {acting === 'mark_delivered' ? 'Updating...' : 'Mark Delivered ✓'}
                    </button>
                    {actionSuccess === 'mark_delivered' && <p className="text-xs text-green-600 font-semibold">🎉 Delivered!</p>}
                  </div>
                )}

                {/* ── Step 15: Create Trip Sheet ── */}
                {atStatus('delivered') && (
                  <div className="rounded-xl border border-orange-100 bg-orange-50 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-orange-600">📋 Step 15 — Create Trip Sheet</p>
                    <p className="text-sm text-orange-700">Bags delivered. Log delivery expenses in a trip sheet.</p>
                    <a href="/admin/trip-sheets/new"
                      className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-600 transition-colors">
                      <Truck className="h-4 w-4" /> Create Trip Sheet →
                    </a>
                  </div>
                )}

                {/* ── Step 16: Mark Completed ── */}
                {atStatus('trip_created', 'delivered') && (
                  <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-gray-500">🏁 Step 16 — Close Booking</p>
                    <p className="text-sm text-gray-600">Trip sheet created. Mark booking as completed to close it.</p>
                    <button onClick={doMarkCompleted} disabled={!!acting}
                      className="flex items-center gap-2 rounded-lg bg-gray-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-40 transition-colors">
                      {acting === 'mark_completed' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
                      {acting === 'mark_completed' ? 'Closing...' : 'Mark Completed ✓'}
                    </button>
                    {actionSuccess === 'mark_completed' && <p className="text-xs text-green-600 font-semibold">✅ Booking completed and closed.</p>}
                  </div>
                )}

                {/* ── Customer WhatsApp update for the CURRENT step ──
                     Same mechanism as the Quote Sent action (the one that
                     reaches customers): opens WhatsApp Web with the step's
                     message pre-filled; the admin presses Send there. Never
                     changes booking status — that stays a separate button. */}
                {isWorkflowWhatsAppStep(booking.status) && booking.customer_phone && (
                  <div className="flex flex-wrap items-center gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3">
                    <button type="button"
                      onClick={async () => {
                        if (!waDigits(booking.customer_phone)) { setActionError('No valid WhatsApp number on this booking.'); return }
                        setActionError(null)
                        const r = await fetch(`/api/admin/bookings/${booking.id}?key=${encodeURIComponent(key)}`, {
                          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ resend_whatsapp: true, status: booking.status }),
                        })
                        const d = await r.json().catch(() => ({}))
                        if (!r.ok) setActionError(d.error ?? 'Resend failed')
                        else if (d.whatsapp?.attempted && !d.whatsapp.success && String(d.whatsapp.error ?? '').startsWith('meta (international)')) setActionError('This customer has an international number — automatic WhatsApp is not available. Please send it manually from your WhatsApp.')
                        else if (d.whatsapp?.attempted && !d.whatsapp.success) setActionError(`WhatsApp failed: ${d.whatsapp.error ?? 'unknown error'}`)
                        else if (d.whatsapp?.notice) setActionError(d.whatsapp.notice)
                        else { setActionSuccess('resend_wa'); setTimeout(() => setActionSuccess(null), 4000) }
                      }}
                      className="flex items-center gap-1.5 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-green-700 transition-colors">
                      <MessageCircle className="h-4 w-4" />
                      Re-send “{WORKFLOW_WHATSAPP_LABEL[booking.status as keyof typeof WORKFLOW_WHATSAPP_LABEL]}” on WhatsApp
                    </button>
                    <p className="text-[11px] text-green-700">{actionSuccess === 'resend_wa' ? '✅ WhatsApp sent to the customer.' : 'Sends the approved WhatsApp template directly. Status is not changed.'}</p>
                  </div>
                )}

                {/* ── All done ── */}
                {booking.status === 'completed' && (
                  <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-center">
                    <p className="text-base font-bold text-green-700">🎉 Booking Completed</p>
                    <p className="mt-1 text-sm text-green-600">This booking has been successfully completed and closed.</p>
                    {/* Review — Completed bookings only, per founder spec
                        (2026-08-22). Purely an extra manual action: never
                        changes booking.status, payment status, or triggers
                        any existing workflow. See ReviewPanel.tsx. */}
                    <div className="mt-3 flex justify-center">
                      <ReviewPanel
                        adminKey={key}
                        target={{
                          bookingId: booking.id,
                          bookingStatus: booking.status,
                          title: lead.title,
                          name: lead.name,
                          phone: booking.customer_phone,
                          email: booking.customer_email,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* ── Step 17: Generate Invoice (moved here — only after Completed) ──
                     'completed' is locked, so doGenerateInvoice/doSendInvoice
                     no longer try to advance status from here — see their
                     definitions above. Everything else about how an invoice
                     is built, numbered, and emailed is unchanged. */}
                {atStatus('completed') && !invoice && (
                  <div className="rounded-xl border border-violet-100 bg-violet-50 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-violet-600">🧾 Step 17 — Generate Invoice</p>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-violet-700">Remark (optional)</label>
                      <textarea
                        value={invoiceRemark}
                        onChange={e => setInvoiceRemark(e.target.value)}
                        rows={2}
                        placeholder="Optional note to show on this invoice…"
                        className="w-full rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm placeholder:text-gray-400 focus:border-violet-400 focus:outline-none focus:ring-1 focus:ring-violet-400"
                      />
                    </div>
                    <button onClick={doGenerateInvoice} disabled={!!acting || genInvoice}
                      className="flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-40 transition-colors">
                      {(acting === 'gen_invoice' || genInvoice) ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
                      {(acting === 'gen_invoice' || genInvoice) ? 'Generating...' : 'Generate Invoice →'}
                    </button>
                    {actionSuccess === 'gen_invoice' && <p className="text-xs text-green-600 font-semibold">✅ Invoice generated.</p>}
                  </div>
                )}
                {atStatus('completed') && !!invoice && (
                  <div className="rounded-xl border border-violet-100 bg-violet-50 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-violet-600">📧 Send Invoice to Customer</p>
                    <p className="text-sm text-violet-700">
                      Invoice {invoice.invoice_number} is ready. Send/resend it to the customer.
                    </p>
                    <button onClick={doSendInvoice} disabled={!!acting || resendingEmail}
                      className="flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-40 transition-colors">
                      {(acting === 'send_invoice' || resendingEmail) ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      {(acting === 'send_invoice' || resendingEmail) ? 'Sending...' : 'Send Invoice to Customer →'}
                    </button>
                    {actionSuccess === 'send_invoice' && <p className="text-xs text-green-600 font-semibold">✅ Invoice emailed to customer.</p>}
                  </div>
                )}

                {/* ── Rejected / Closed ── */}
                {atStatus('rejected', 'closed') && (
                  <div className="rounded-xl border border-red-100 bg-red-50 p-4">
                    <p className="text-sm font-bold text-red-600">
                      {booking.status === 'rejected' ? '✕ Quote Rejected' : 'Inquiry Closed'}
                    </p>
                    {booking.rejection_reason && (
                      <p className="mt-1 text-sm text-red-700"><span className="font-semibold">Reason: </span>{booking.rejection_reason}</p>
                    )}
                    {booking.rejection_comment && (
                      <p className="text-sm text-red-600"><span className="font-semibold">Comment: </span>{booking.rejection_comment}</p>
                    )}
                  </div>
                )}
              </div>

              {/* Quick info footer */}
              <div className="border-t border-gray-100 bg-gray-50 px-6 py-3">
                <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-gray-500">
                  <span><Clock className="mr-1 inline h-3 w-3" />Created {fmtDateTime(lead.created_at)}</span>
                  {!!bookingTotal && <span>Total: <strong className="text-orange-600">{fmtRs(bookingTotal)}</strong></span>}
                  {/* Outstanding Amount — booking total minus approved
                      ('paid') payments only, recomputed live from the
                      payments ledger (see the paidTotal effect above). */}
                  {/* Paid — spec §10 dashboard display (Total/Paid/Balance/
                      Payment Status all visible together). Same paidTotal
                      the Outstanding figure below is derived from. */}
                  {paidTotal > 0 && (
                    <span>Paid: <strong className="text-green-600">{fmtRs(paidTotal)}</strong></span>
                  )}
                  {/* Overpaid vs this quotation (legacy combined-journey payment): offer a one-click correction
                      when exactly one paid payment explains the excess. */}
                  {!!bookingTotal && paidTotal - bookingTotal > 0.5 && overpayFix && (
                    <button
                      onClick={async () => {
                        if (!confirm(`This payment is ₹${overpayFix.amount.toLocaleString('en-IN')} but the quotation total is ₹${bookingTotal.toLocaleString('en-IN')}. Correct the payment to ₹${(overpayFix.amount - (paidTotal - bookingTotal)).toLocaleString('en-IN')}?`)) return
                        await fetch(`/api/admin/payments/${overpayFix.id}?key=${encodeURIComponent(key)}`, {
                          method: 'PATCH', headers: { 'Content-Type': 'application/json', 'x-admin-key': key },
                          body: JSON.stringify({ amount: overpayFix.amount - (paidTotal - bookingTotal) }),
                        })
                        setPaymentRefreshTick(t => t + 1)
                      }}
                      className="rounded-md bg-red-50 px-2 py-0.5 font-semibold text-red-700 hover:bg-red-100">
                      Paid exceeds quotation — correct to ₹{bookingTotal.toLocaleString('en-IN')}
                    </button>
                  )}
                  {!!bookingTotal && (
                    <span>Outstanding: <strong className={outstandingAmount > 0 ? 'text-amber-600' : 'text-green-600'}>{fmtRs(outstandingAmount)}</strong></span>
                  )}
                  {/* Payment Follow Up — manual outstanding-payment reminder,
                      separate from the booking workflow. Availability is
                      driven purely by outstandingAmount > 0 — deliberately
                      NOT gated on booking.status, so it stays available for
                      Completed/Delivered bookings with a balance still due
                      (reference/partner clients especially). Disappears the
                      moment the balance reaches ₹0 (see the outstandingAmount
                      gate here and the defensive re-check inside the
                      component itself). */}
                  {outstandingAmount > 0 && (
                    <span className="inline-flex items-center">
                      <PaymentFollowUpPanel
                        adminKey={key}
                        compact
                        target={{
                          bookingId: booking.id,
                          refLabel: booking.tracking_id,
                          title: lead.title,
                          name: lead.name,
                          phone: booking.customer_phone,
                          email: booking.customer_email,
                          pickupLocation: lead.pickup_address || lead.from_city,
                          deliveryLocation: lead.drop_address || lead.to_city,
                          invoiceNumber: invoice?.invoice_number ?? null,
                          totalAmount: bookingTotal || Number(booking.total_amount) || 0,
                          paidAmount: paidTotal,
                          outstandingAmount,
                        }}
                      />
                    </span>
                  )}
                  {booking.payment_status && !editingPaymentStatus && (() => {
                    const pm = PAYMENT_STATUS_LABELS[booking.payment_status] ?? { label: booking.payment_status, color: 'text-gray-700' }
                    return (
                      <span>Payment: <strong className={pm.color}>{pm.label}</strong>{' '}
                        <button
                          onClick={() => { setPaymentStatusDraft(booking.payment_status ?? 'pending'); setEditingPaymentStatus(true) }}
                          className="text-[11px] font-medium text-blue-600 underline decoration-dotted underline-offset-2 hover:text-blue-800"
                          title="Correct payment status (does not change booking/workflow stage)"
                        >
                          correct
                        </button>
                      </span>
                    )
                  })()}
                  {editingPaymentStatus && (
                    <span className="inline-flex items-center gap-1.5">
                      Payment:
                      <select
                        value={paymentStatusDraft}
                        onChange={e => setPaymentStatusDraft(e.target.value)}
                        className="rounded border border-gray-300 px-1.5 py-0.5 text-xs"
                      >
                        <option value="pending">Payment Pending</option>
                        <option value="partially_paid">Partially Paid</option>
                        <option value="pending_verification">Under Verification</option>
                        <option value="approved_pending">VIP / Admin Approved (Unpaid)</option>
                        <option value="paid">Paid</option>
                        <option value="refunded">Refunded</option>
                        <option value="not_applicable">Not Applicable (FOC)</option>
                      </select>
                      <button onClick={doCorrectPaymentStatus} disabled={savingPaymentStatus}
                        className="rounded bg-blue-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-blue-700 disabled:opacity-50">
                        {savingPaymentStatus ? 'Saving…' : 'Save'}
                      </button>
                      <button onClick={() => setEditingPaymentStatus(false)} disabled={savingPaymentStatus}
                        className="text-[11px] text-gray-500 hover:text-gray-700">
                        Cancel
                      </button>
                    </span>
                  )}
                  {booking.payment_reference && <span>Ref: <strong className="font-mono text-gray-700">{booking.payment_reference}</strong></span>}
                  <span>Booking: <strong className="font-mono text-gray-700">{booking.tracking_id}</strong></span>
                </div>
              </div>
            </div>

            {/* ── Invoice Card ──
                 Shown once an invoice exists — now generated at the new
                 Step 17 (after Completed) rather than Invoice Generated /
                 Invoice Sent, which invoice generation no longer visits in
                 the primary flow. invoice_generated/invoice_sent are kept
                 here too for any booking still on the old sequence from
                 before this change. The genInvoice loading spinner is an
                 exception: it needs to show the moment generation starts,
                 before the server has responded, so that one case bypasses
                 the status gate entirely. ── */}
            {((genInvoice) || (invoice && atStatus('invoice_generated', 'invoice_sent', 'completed'))) && (
              <div className="no-print mx-auto mt-4 max-w-3xl overflow-hidden rounded-xl border border-green-200 bg-white shadow-sm">
                <div className="flex items-center gap-3 border-b border-green-100 bg-green-50 px-6 py-3">
                  <FileText className="h-4 w-4 text-green-600" />
                  <span className="text-sm font-bold text-green-700">Tax Invoice</span>
                  {invoice?.sent_email && (
                    <span className="ml-auto flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-700">
                      <CheckCircle className="h-3 w-3" /> Emailed to customer
                    </span>
                  )}
                </div>

                {genInvoice ? (
                  <div className="flex items-center gap-2 px-6 py-5 text-sm text-gray-500">
                    <Loader2 className="h-4 w-4 animate-spin text-orange-400" />
                    Generating invoice &amp; sending email to customer…
                  </div>
                ) : invoice ? (
                  <div className="px-6 py-5">
                    {/* Invoice meta */}
                    <div className="mb-4 grid grid-cols-3 gap-4 text-sm">
                      <div>
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Invoice No.</p>
                        <p className="font-mono font-bold text-orange-600 text-base">{invoice.invoice_number}</p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Date</p>
                        <p className="font-medium text-gray-800">{fmtDate(invoice.invoice_date)}</p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Amount</p>
                        <p className="font-bold text-green-700 text-base">{fmtRs(invoice.total_amount)}</p>
                      </div>
                    </div>

                    {/* GST breakdown */}
                    <div className="mb-4 rounded-lg border border-gray-100 bg-gray-50 px-4 py-3 text-xs">
                      <div className="flex justify-between text-gray-500 mb-1">
                        <span>Base Amount</span><span>{fmtRs(invoice.base_amount)}</span>
                      </div>
                      <div className="flex justify-between text-gray-500 mb-1">
                        <span>CGST 2.5%</span><span>{fmtRs(invoice.cgst)}</span>
                      </div>
                      <div className="flex justify-between text-gray-500 mb-2">
                        <span>SGST 2.5%</span><span>{fmtRs(invoice.sgst)}</span>
                      </div>
                      <div className="flex justify-between font-bold text-gray-800 border-t border-gray-200 pt-2">
                        <span>Total</span><span className="text-green-700">{fmtRs(invoice.total_amount)}</span>
                      </div>
                    </div>

                    {/* Remark — invoices.notes. Optional, admin-editable
                        (founder spec, 2026-08-21). Also shown on the
                        printed invoice PDF (InvoicePDF.tsx renders `notes`). */}
                    <div className="mb-4 rounded-lg border border-gray-100 bg-gray-50 px-4 py-3">
                      <div className="mb-1 flex items-center justify-between">
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Remark</p>
                        {!editingInvoiceNote && (
                          <button onClick={startEditInvoiceNote}
                            className="flex items-center gap-1 text-xs font-medium text-orange-600 hover:underline">
                            <Pencil className="h-3 w-3" /> {invoice.notes ? 'Edit' : 'Add remark'}
                          </button>
                        )}
                      </div>
                      {editingInvoiceNote ? (
                        <div className="space-y-2">
                          <textarea
                            value={invoiceNoteDraft}
                            onChange={e => setInvoiceNoteDraft(e.target.value)}
                            rows={2}
                            placeholder="Optional note shown on this invoice…"
                            className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm placeholder:text-gray-400 focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-400"
                          />
                          <div className="flex items-center gap-2">
                            <button onClick={saveInvoiceNote} disabled={savingInvoiceNote}
                              className="rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-600 disabled:opacity-60">
                              {savingInvoiceNote ? 'Saving…' : 'Save'}
                            </button>
                            <button onClick={() => setEditingInvoiceNote(false)} disabled={savingInvoiceNote}
                              className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50">
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-sm text-gray-700">{invoice.notes || <span className="text-gray-300">No remark added.</span>}</p>
                      )}
                    </div>

                    {/* Action buttons */}
                    <div className="flex flex-wrap gap-3">
                      {/* Download PDF */}
                      <a
                        href={`/admin/invoices/${invoice.id}/print?key=${encodeURIComponent(key)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600 transition-colors"
                      >
                        <Download className="h-4 w-4" /> Download Invoice PDF
                      </a>

                      {/* Open in Invoices module */}
                      <a
                        href={`/admin/invoices?search=${invoice.invoice_number}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 transition-colors"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> View in Invoices
                      </a>

                      {/* Resend email */}
                      {invoice.customer_email && (
                        <button
                          onClick={resendInvoiceEmail}
                          disabled={resendingEmail}
                          className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50 transition-colors"
                        >
                          {resendingEmail
                            ? <><Loader2 className="h-4 w-4 animate-spin" /> Sending…</>
                            : <><Mail className="h-4 w-4" /> Resend to {invoice.customer_email}</>
                          }
                        </button>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            )}

            {/* Generate invoice manually if not yet created and payment received */}
            {!invoice && !genInvoice && booking && ['payment_pending', 'payment_approved', 'confirmed', 'indemnity_bond_sent', 'indemnity_bond_signed', 'completed', 'delivered'].includes(booking.status) && (
              <div className="no-print mx-auto mt-4 max-w-3xl rounded-xl border border-dashed border-gray-200 bg-white px-6 py-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-gray-700">No invoice generated yet</p>
                    <p className="text-xs text-gray-400 mt-0.5">Generate and email an invoice to the customer</p>
                  </div>
                  <button
                    onClick={() => booking?.id && generateAndSendInvoice(booking.id, !!booking.customer_email)}
                    disabled={genInvoice}
                    className="flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-50 transition-colors"
                  >
                    <FileText className="h-4 w-4" /> Generate Invoice
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {!booking && !loading && (
          <div className="no-print mx-auto mt-6 max-w-3xl rounded-xl border border-amber-200 bg-amber-50 px-6 py-5 text-center shadow-sm">
            <p className="text-sm font-semibold text-amber-800">No booking linked to this lead yet.</p>
            <p className="mt-1 text-xs text-amber-600">This lead has a quote but no booking record in the system. Click below to create one.</p>
            <button
              onClick={async () => {
                if (!key || !lead) return
                const res = await fetch('/api/admin/repair/create-booking-for-lead', {
                  method:  'POST',
                  headers: { 'Content-Type': 'application/json', 'x-admin-key': key },
                  body:    JSON.stringify({ lead_id: lead.id }),
                })
                const j = await res.json().catch(() => ({}))
                if (!res.ok) { alert(j.error ?? 'Failed to create booking'); return }
                // Reload to show the booking workflow
                loadAll(key)
              }}
              className="mt-3 inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 transition-colors"
            >
              <Package className="h-4 w-4" /> Create &amp; Link Booking
            </button>
          </div>
        )}

        {/* ── Add Return Quote CTA (no-print) ── */}
        {/* Shown once this lead has a primary quote but no return quote yet
            — was previously no way to reach this from here at all
            (2026-08-31 bug report: no return-trip option once a lead is
            already quoted). Routes to the same Add Return Quote mode as
            the Leads tab's "Return Quote" link — see app/(admin)/admin/
            quotes/new/page.tsx's addReturnOnly, guarded server-side in
            generate-quote/route.ts so it can only ever write
            return_quote_* fields, never touch this primary quote. */}
        {lead.quote_number && !lead.return_quote_number && (
          <div className="no-print mx-auto mt-4 max-w-3xl rounded-xl border border-purple-200 bg-purple-50 px-6 py-4 text-center shadow-sm">
            <p className="text-sm text-purple-800">Need to quote a return journey for this same customer?</p>
            <button
              onClick={() => router.push(`/admin/quotes/new?lead_id=${lead.id}&add_return=true`)}
              className="mt-2 inline-flex items-center gap-2 rounded-lg bg-purple-600 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-700 transition-colors"
            >
              <Package className="h-4 w-4" /> Add Return Quote
            </button>
          </div>
        )}

        {/* ── Return Quote Card (no-print) ── */}
        {lead.return_quote_number && (
          <div className="no-print mx-auto mt-4 max-w-3xl overflow-hidden rounded-xl border border-purple-200 bg-white shadow-sm">
            <div className="flex items-center gap-3 border-b border-purple-100 bg-purple-50 px-6 py-3">
              <Package className="h-4 w-4 text-purple-600" />
              <span className="text-sm font-bold text-purple-700">Return Journey Quote</span>
              <span className="ml-1 rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-semibold text-purple-700 font-mono">
                {lead.return_quote_number}
              </span>
              {/* Independent return-quote status — see
                  RETURN_QUOTE_STATUS_MIGRATION.sql. Separate from the
                  primary quote's "Quote Sent"/"Quote Accepted" badge
                  (driven by bookings.status) shown elsewhere on this page. */}
              <span className={
                'rounded-full px-2.5 py-0.5 text-xs font-semibold ' + (
                  lead.return_quote_status === 'accepted' ? 'bg-green-100 text-green-700' :
                  lead.return_quote_status === 'rejected' ? 'bg-red-100 text-red-700' :
                  lead.return_quote_status === 'sent'     ? 'bg-blue-100 text-blue-700' :
                  'bg-gray-100 text-gray-500'
                )
              }>
                {lead.return_quote_status === 'accepted' ? 'Return Accepted' :
                 lead.return_quote_status === 'rejected' ? 'Return Rejected' :
                 lead.return_quote_status === 'sent'     ? 'Return Sent' :
                 'Not Sent Yet'}
              </span>
              <span className="ml-auto text-xs text-purple-500">{fmtDate(lead.return_quote_date)}</span>
              <button onClick={() => router.push(`/admin/quotes/view/${lead.id}?leg=return`)}
                className="ml-2 rounded-lg border border-purple-200 bg-white px-2 py-1 text-xs font-semibold text-purple-700 hover:bg-purple-100">
                Open return quotation →
              </button>
              <button
                onClick={async () => {
                  if (!key || !lead) return
                  if (!confirm('Remove this return-journey quote? This does not change the primary (outward) quote — use this when a return quote was created by mistake, e.g. a one-way booking that had "Generate Quote" clicked twice. This also cancels the return-leg booking that was auto-created for it, so it stops showing on the Dashboard.')) return
                  setActing('remove_return_quote')
                  try {
                    // Cancel the phantom return-leg booking FIRST (if one
                    // exists) — this is what was showing up on the Dashboard
                    // as e.g. "BDA-2026-0082-R" for a lead that's really
                    // one-way. Does not touch the primary/onward booking.
                    const returnBookingId = lead.return_booking_id
                    if (returnBookingId) {
                      await fetch(`/api/admin/bookings/${returnBookingId}?key=${encodeURIComponent(key)}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ status: 'cancelled', reason: 'Return quote removed — created in error for a one-way lead' }),
                      }).catch(() => {})
                    }
                    const res = await fetch(`/api/admin/leads/${lead.id}`, {
                      method:  'PATCH',
                      headers: { 'Content-Type': 'application/json', 'x-admin-key': key },
                      body: JSON.stringify({
                        return_quote_number: null, return_quote_line_items: null,
                        return_quote_total: null, return_quote_subtotal: null,
                        return_quote_tax: null, return_quote_date: null,
                        return_from_city: null, return_to_city: null,
                        return_bags_count: null, return_discount_amt: null,
                        return_discount_pct: null, return_quote_notes: null,
                        return_pickup_address: null, return_pickup_date: null,
                        return_delivery_date: null, return_delivery_time: null,
                        return_quote_status: null, return_quote_sent_at: null,
                        return_quote_accepted_at: null, return_quote_rejected_at: null,
                        return_rejection_reason: null, return_rejection_comment: null,
                        return_booking_id: null,
                      }),
                    })
                    const j = await res.json().catch(() => ({}))
                    if (!res.ok) { alert(j.error ?? 'Failed to remove return quote'); return }
                    loadAll(key)
                  } finally {
                    setActing(null)
                  }
                }}
                disabled={acting === 'remove_return_quote'}
                title="Remove return quote"
                className="ml-2 inline-flex items-center gap-1 rounded-lg border border-purple-200 px-2 py-1 text-xs font-semibold text-purple-500 hover:bg-purple-100 hover:text-purple-700 disabled:opacity-50 transition-colors"
              >
                {acting === 'remove_return_quote' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              </button>
            </div>
            <div className="px-6 py-5">
              {/* Route info */}
              <div className="mb-4 grid grid-cols-3 gap-4 text-sm">
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Route</p>
                  <p className="font-medium text-gray-800">
                    {lead.return_from_city ?? '—'} → {lead.return_to_city ?? '—'}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Bags</p>
                  <p className="font-medium text-gray-800">{lead.return_bags_count ?? '—'}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Total</p>
                  <p className="font-bold text-purple-700 text-base">{fmtRs(lead.return_quote_total ?? 0)}</p>
                </div>
              </div>

              {/* Line items */}
              {(lead.return_quote_line_items ?? []).length > 0 && (
                <div className="mb-4 overflow-x-auto rounded-lg border border-gray-100">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-100">
                        <th className="px-3 py-2 text-left font-semibold text-gray-500 uppercase tracking-wide">Item</th>
                        <th className="px-3 py-2 text-right font-semibold text-gray-500 uppercase tracking-wide w-16">Qty</th>
                        <th className="px-3 py-2 text-right font-semibold text-gray-500 uppercase tracking-wide w-24">Rate</th>
                        <th className="px-3 py-2 text-right font-semibold text-gray-500 uppercase tracking-wide w-24">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(lead.return_quote_line_items ?? []).map((item, i) => (
                        <tr key={i} className="border-b border-gray-50 last:border-0">
                          <td className="px-3 py-2 text-gray-800 font-medium">{item.name}</td>
                          <td className="px-3 py-2 text-right text-gray-600">{item.quantity}</td>
                          <td className="px-3 py-2 text-right text-gray-600">{fmtRs(item.rate)}</td>
                          <td className="px-3 py-2 text-right font-semibold text-gray-800">{fmtRs(item.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Totals */}
              <div className="rounded-lg border border-gray-100 bg-gray-50 px-4 py-3 text-xs">
                <div className="flex justify-between text-gray-500 mb-1">
                  <span>Sub Total</span><span>{fmtRs(lead.return_quote_subtotal ?? 0)}</span>
                </div>
                {(lead.return_discount_amt ?? 0) > 0 && (
                  <div className="flex justify-between text-red-600 font-bold mb-1">
                    <span>{lead.return_discount_pct ? `Discount (${lead.return_discount_pct}%)` : 'Discount'}</span>
                    <span>− {fmtRs(lead.return_discount_amt!)}</span>
                  </div>
                )}
                <div className="flex justify-between text-gray-500 mb-1">
                  <span>CGST 2.5%</span><span>{fmtRs((lead.return_quote_tax ?? 0) / 2)}</span>
                </div>
                <div className="flex justify-between text-gray-500 mb-2">
                  <span>SGST 2.5%</span><span>{fmtRs((lead.return_quote_tax ?? 0) / 2)}</span>
                </div>
                <div className="flex justify-between border-t border-gray-200 pt-2">
                  <span className="font-bold text-gray-800 text-sm">Total</span>
                  <span className="font-bold text-purple-700 text-base">{fmtRs(lead.return_quote_total ?? 0)}</span>
                </div>
              </div>

              {lead.return_quote_notes && (
                <p className="mt-3 text-xs text-gray-500 italic">{lead.return_quote_notes}</p>
              )}

              {/* ── Independent Return Quote actions — Founder spec
                  2026-09-22 ("Separate Onward and Return Quotations").
                  Send/Accept/Reject here only ever touch
                  leads.return_quote_* — never bookings.status, never the
                  primary quote's own Sent/Accepted/Rejected state above. ── */}
              <div className="mt-4 rounded-lg border border-purple-100 bg-purple-50/50 px-4 py-3">
                <p className="mb-2 text-xs font-bold uppercase tracking-widest text-purple-500">Return Quote Actions</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={doSendReturnQuoteWhatsApp}
                    disabled={!!returnQuoteActing || sendingReturnQuoteWhatsApp}
                    className="flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-2 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-50 transition-colors"
                  >
                    {sendingReturnQuoteWhatsApp ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MessageCircle className="h-3.5 w-3.5" />}
                    {sendingReturnQuoteWhatsApp ? 'Generating PDF…' : lead.return_quote_status ? 'Resend Return Quote' : 'Send Return Quote via WhatsApp'}
                  </button>
                  <button
                    onClick={async () => {
                      if (!lead || !key) return
                      try {
                        const r = await fetch(`/api/admin/leads/${lead.id}/quote-pdf?key=${encodeURIComponent(key)}&leg=return`, {
                          method: 'POST', headers: { 'x-admin-key': key },
                        })
                        const d = await r.json().catch(() => ({}))
                        if (r.ok && d.url) window.open(d.url, '_blank')
                        else setReturnQuoteError(d.error ?? 'Failed to generate return quote PDF')
                      } catch {
                        setReturnQuoteError('Failed to generate return quote PDF')
                      }
                    }}
                    className="flex items-center gap-1.5 rounded-lg border border-purple-200 bg-white px-3 py-2 text-xs font-semibold text-purple-600 hover:bg-purple-50 transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" /> Download Return PDF
                  </button>
                  {lead.return_quote_status === 'sent' && (
                    <>
                      <button
                        onClick={doMarkReturnQuoteAccepted}
                        disabled={!!returnQuoteActing}
                        className="flex items-center gap-1.5 rounded-lg bg-green-100 px-3 py-2 text-xs font-semibold text-green-700 hover:bg-green-200 disabled:opacity-50 transition-colors"
                      >
                        Return Accepted ✓
                      </button>
                      <button
                        onClick={doMarkReturnQuoteRejected}
                        disabled={!!returnQuoteActing}
                        className="flex items-center gap-1.5 rounded-lg bg-red-100 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-200 disabled:opacity-50 transition-colors"
                      >
                        Return Rejected ✕
                      </button>
                    </>
                  )}
                </div>
                {returnQuoteError && <p className="mt-2 text-xs font-semibold text-red-600">{returnQuoteError}</p>}
                {lead.return_rejection_comment && lead.return_quote_status === 'rejected' && (
                  <p className="mt-2 text-xs text-red-500">Reason: {lead.return_rejection_comment}</p>
                )}
              </div>

            </div>
          </div>
        )}
      </div>
    </>
  )
}
