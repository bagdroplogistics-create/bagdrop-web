'use client'

import { adminButtonClass } from '@/components/admin/ui/button'
import { useEffect, useState, useCallback, useRef, Suspense, Fragment } from 'react'
import { waDigits, buildQuoteSentText } from '@/lib/workflow-whatsapp'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  Users, Plus, Search, RefreshCw, ChevronDown,
  Phone, Pencil, Trash2, X, Save, Upload, Plane,
  Package, Calendar, Clock, CheckCircle, ExternalLink, MapPin, ArrowUpDown, History,
  Printer, Mail, MessageCircle, FlaskConical, Calculator, AlertTriangle, Download, Loader2,
} from 'lucide-react'
import Link from 'next/link'
import { PhoneInput } from '@/components/ui/phone-input'
import { parseStoredPhone, toE164 } from '@/lib/phone-format'
import { TITLE_OPTIONS, DEFAULT_TITLE, formatCustomerName } from '@/lib/constants'
import { SOURCE_LABELS, sourceFilterOptions, sourceCreateOptions } from '@/lib/lead-source'
import FollowUpPanel from '@/components/admin/FollowUpPanel'
import FieldTeamCell from '@/components/admin/FieldTeamCell'
import { OPERATIONAL_STATUSES } from '@/lib/staff-jobs'
import { dateInputBounds, deliveryDateProblem, deliveryInputBounds } from '@/lib/date-guard'

// ── Types ────────────────────────────────────────────────────────
interface Lead {
  id:                   string
  title?:               string | null
  name:                 string
  phone:                string
  email:                string | null
  source:               string
  partner_name?:        string | null
  service_interest:     string | null
  service_type:         string | null
  from_city:            string | null
  to_city:              string | null
  travel_date:          string | null
  pickup_date:          string | null
  delivery_date:        string | null
  pickup_time:          string | null
  bags_count:           number
  pnr:                  string | null
  flight_number:        string | null
  flight_time:          string | null
  flight_ticket_url:    string | null
  pickup_address:       string | null
  drop_address:         string | null
  booking_id:           string | null
  lead_number:          string | null
  status:               string
  // Read-only, computed server-side in GET /api/admin/leads — the linked
  // booking's real current status once a quote exists, otherwise equal to
  // `status`. Never present on POST/PATCH payloads; display-only.
  effective_status?:    string
  // Read-only, computed server-side in GET /api/admin/leads (2026-08-25) —
  // true only once the linked booking has reached Payment Received/
  // Approved or later (same definition as the Dashboard's "Total Confirmed
  // Bookings" KPI). Use this, not a BOOKING_STATUS_CONFIG lookup, for
  // anything that means "is this lead actually Confirmed" — effective_status
  // above can hold an early, pre-payment status too.
  is_confirmed?:         boolean
  notes:                string | null
  assigned_to:          string | null
  created_at:           string
  zoho_estimate_id:     string | null
  zoho_estimate_number: string | null
  quote_discount_pct:   number | null
  quote_discount_amt:   number | null
  payment_status:       string | null
  // FOC (Free of Charge) billing type — Founder spec 2026-09-08.
  billing_type?:        'paid' | 'foc' | null
  updated_at?:          string | null
  acknowledgment_sent_at?: string | null
  // Test Mode — Founder spec 2026-09-22 ("keep this only as a test inquiry,
  // don't send any messages for this inquiry"). Same is_test column Group
  // Booking's "Test Mode" checkbox writes at creation time; toggleable here
  // for any lead (including one already created via the public website
  // form, which has no such checkbox). See lib/lead-acknowledgment.ts.
  is_test?:             boolean | null
  communication_log?:   CommunicationLogEntry[] | null
  // Sales Follow-up & Reminder System — see
  // lib/sales-followup-reminders.ts / app/api/admin/sales-followup-summary/route.ts.
  quote_number?:           string | null
  quote_date?:             string | null
  // Final quotation amount for the primary quote (leads.quote_total —
  // already returned by GET /api/admin/leads' `select('*')`, just not
  // previously read on this page). Used by the new "Quote Amount" column
  // and the Send Quote via Email/WhatsApp row actions below. Deliberately
  // NOT return_quote_total — the Leads table only ever surfaces the
  // primary quote (see the 2026-08-31 "Return Quote button intentionally
  // REMOVED from this table" comment further down), so Quote Amount
  // mirrors that same scope.
  quote_total?:            number | null
  // Set only once a Return Journey quote has been generated for this lead
  // (see app/api/admin/zoho/generate-quote/route.ts's is_return_quote
  // auto-detect — calling that route again for a lead that already has
  // quote_number writes here instead of overwriting the primary quote).
  // Used purely to decide whether to show "+ Return Quote" below.
  return_quote_number?:    string | null
  return_quote_total?:     number | null
  return_quote_status?:    string | null
  return_from_city?:       string | null
  return_to_city?:         string | null
  return_bags_count?:      number | null
  return_pickup_date?:     string | null
  return_booking_id?:      string | null
  customer_responded_at?:  string | null
  deleted_at?:             string | null
  // Auto Estimate Quote (Founder spec, 2026-10-02) — see
  // lib/estimate-quote.ts / supabase/migrations/20261002_lead_auto_estimate.sql.
  // 'generated' = live auto-estimate, shown as a distinct ESTIMATE badge
  // below (never confused with quote_total, the real Final Quote amount).
  // 'converted' = a real Final Quote now exists; quote_total takes over and
  // this is no longer shown. null = no route match / no bag count yet.
  estimate_status?:        'generated' | 'converted' | null
  estimate_total?:         number | null
  // v2 (Founder spec, 2026-10-03) — every inquiry now gets an estimate,
  // known route or not. estimate_number is the permanent EST-YYYY-NNNN
  // identifier (never the same series as quote_number); is_unknown_route
  // drives the extra "UNKNOWN ROUTE" sub-badge below.
  estimate_number?:          string | null
  estimate_is_unknown_route?: boolean | null
  estimate_needs_review?:     boolean | null
  // Automatic Quote Generation (Founder spec, 2026-10-03, follow-up) —
  // the auto-generated quote is now a REAL quote_number (QT-), created via
  // lib/auto-quote.ts. These two flags are purely informational: they
  // never change pricing/workflow, just drive the small "Review" marker
  // below for a quote that used the ₹10,000/2-bag unknown-route fallback.
  quote_auto_generated?:     boolean | null
  quote_needs_review?:       boolean | null
}

interface CommunicationLogEntry {
  type:      string
  channel:   'email' | 'whatsapp' | string
  status:    'sent' | 'failed' | 'skipped' | string
  timestamp: string
  detail:    string | null
}

// ── Config ───────────────────────────────────────────────────────
const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  new:       { label: 'New',       color: '#2563eb', bg: '#dbeafe' },
  contacted: { label: 'Contacted', color: '#d97706', bg: '#fef3c7' },
  qualified: { label: 'Qualified', color: '#7c3aed', bg: '#ede9fe' },
  converted: { label: 'Completed', color: '#16a34a', bg: '#dcfce7' },
  lost:      { label: 'Lost',      color: '#dc2626', bg: '#fee2e2' },
  // Not a real leads.status value — it's the linked booking's real status
  // (bookings.status = 'confirmed'), surfaced here as a read-only display
  // status (see `effective_status` in GET /api/admin/leads). Included in
  // this lookup table so the badge/filter dropdown can render it, but kept
  // OUT of EDITABLE_LEAD_STATUSES below since it can never be set directly
  // on a lead.
  confirmed: { label: 'Confirmed', color: '#0e7490', bg: '#cffafe' },
  // Same treatment as 'confirmed' above — not a real leads.status value,
  // it's the linked booking's real status (bookings.status = 'cancelled',
  // set via the Dashboard's Cancel Booking action, 2026-08-31). Adding it
  // here is what makes "Cancelled" appear as a Status filter option below
  // (the dropdown is built by iterating this object) and lets a cancelled
  // lead's badge fall back to this if BOOKING_STATUS_CONFIG's own
  // 'cancelled' entry is ever bypassed. See GET /api/admin/leads' matching
  // `status === 'cancelled'` branch for how the filter actually queries —
  // cancelled inquiries stay visible in the table (never deleted), just
  // findable via this filter, per founder spec: "Cancelled inquiries should
  // remain visible in the Leads table when the Admin selects Status →
  // Cancelled."
  cancelled: { label: 'Cancelled', color: '#dc2626', bg: '#fee2e2' },
}

// The lead-funnel statuses an admin can actually set via the Edit Quote
// modal. 'confirmed' is deliberately excluded — see the comment above.
const EDITABLE_LEAD_STATUSES = ['new', 'contacted', 'qualified', 'converted', 'lost']

// Real bookings.status labels/colors — mirrors STATUS_CONFIG in
// app/(admin)/admin/page.tsx (minus icons) and must stay in sync with it.
// A Confirmed lead's badge shows one of these (via `effective_status` from
// GET /api/admin/leads), e.g. "Invoice Sent" or "Pickup Scheduled", so the
// Leads tab shows exactly where each inquiry currently sits in the
// pipeline — the same detail the Dashboard's bookings table shows —
// instead of collapsing everything under a single "Confirmed" label.
const BOOKING_STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  inquiry:               { label: 'New Inquiry',         color: '#92400e', bg: '#fef3c7' },
  quote_created:         { label: 'Quote Created',       color: '#4f46e5', bg: '#eef2ff' },
  quote_sent:            { label: 'Quote Sent',          color: '#6d28d9', bg: '#ede9fe' },
  accepted:              { label: 'Quote Accepted',      color: '#0891b2', bg: '#cffafe' },
  rejected:              { label: 'Quote Rejected',      color: '#dc2626', bg: '#fee2e2' },
  closed:                { label: 'Inquiry Closed',      color: '#6b7280', bg: '#f3f4f6' },
  payment_pending:       { label: 'Payment Requested',   color: '#d97706', bg: '#fef3c7' },
  payment_received:      { label: 'Payment Received',    color: '#059669', bg: '#d1fae5' },
  // Deliberately NOT the same green as Payment Received — this status
  // means the booking was let through without an actual payment (VIP /
  // Admin Approve — Pay Later). Amber matches the Payments tab's own
  // "Approved (Unpaid)" badge for the same underlying payment_status
  // value ('approved_pending'), so Accounts can tell at a glance which
  // customers have actually paid (founder spec, 2026-08-20).
  payment_approved:      { label: 'Admin Approved (VIP)', color: '#d97706', bg: '#fef3c7' },
  confirmed:             { label: 'Booking Confirmed',   color: '#2563eb', bg: '#dbeafe' },
  invoice_generated:     { label: 'Invoice Generated',   color: '#7c3aed', bg: '#ede9fe' },
  invoice_sent:          { label: 'Invoice Sent',        color: '#6d28d9', bg: '#ede9fe' },
  pickup_scheduled:      { label: 'Pickup Scheduled',    color: '#7c3aed', bg: '#ede9fe' },
  picked_up:             { label: 'Bags Picked Up',      color: '#7c3aed', bg: '#ede9fe' },
  in_transit:            { label: 'In Transit',          color: '#0891b2', bg: '#cffafe' },
  out_for_delivery:      { label: 'Out for Delivery',    color: '#ea580c', bg: '#ffedd5' },
  driver_details_shared: { label: 'Driver Details Shared', color: '#0369a1', bg: '#e0f2fe' },
  indemnity_bond_sent:   { label: 'Indemnity Bond Sent', color: '#b45309', bg: '#fef3c7' },
  // 2026-08-24 fix — was missing (same class of bug as the ACTIVE_STATUSES
  // gap fixed earlier today): a booking at exactly this status fell through
  // to the displayStatus fallback (`{ label: displayStatus, ... }`), which
  // is why the badge rendered the raw enum text "indemnity_bond_signed"
  // instead of a real label, and the "Confirmed" sub-label above it (which
  // keys off this same lookup succeeding) didn't show either.
  indemnity_bond_signed: { label: 'Indemnity Bond Signed', color: '#65a30d', bg: '#ecfccb' },
  delivered:             { label: 'Delivered',           color: '#16a34a', bg: '#dcfce7' },
  trip_created:          { label: 'Trip Sheet Created',  color: '#0891b2', bg: '#cffafe' },
  completed:             { label: 'Completed',           color: '#14532d', bg: '#bbf7d0' },
  cancelled:             { label: 'Cancelled',           color: '#dc2626', bg: '#fee2e2' },
}

// SOURCE_LABELS now lives in lib/lead-source.ts — shared with the
// Dashboard (app/(admin)/admin/page.tsx) so both surfaces resolve a
// lead/booking's source to the exact same label. See that file's module
// comment for the 2026-08-24 root-cause writeup (Dashboard used to guess
// source from tracking_id prefix instead of reading the real value).

const SERVICE_TYPES = [
  { value: 'airport-to-doorstep', label: 'Airport → Doorstep', needsFlight: true },
  { value: 'doorstep-to-airport', label: 'Doorstep → Airport', needsFlight: true },
  { value: 'doorstep-to-doorstep', label: 'Doorstep → Doorstep', needsFlight: false },
  { value: 'airport-to-airport',   label: 'Airport → Airport',   needsFlight: false },
]

// 06:00 AM → 11:30 PM → 12:00 AM → 05:30 AM in 30-minute steps (12-hour AM/PM)
// value = 24-h string stored in DB; label = display string
function _to12h(h24: number, m: number) {
  const p = h24 < 12 ? 'AM' : 'PM'
  const h = h24 === 0 ? 12 : h24 > 12 ? h24 - 12 : h24
  return `${String(h).padStart(2, '0')}:${m === 0 ? '00' : '30'} ${p}`
}
const PICKUP_TIME_SLOTS: { value: string; label: string }[] = [
  // 06:00 (index 12) → 23:30 (index 47)
  ...Array.from({ length: 36 }, (_, i) => {
    const idx = i + 12; const h = Math.floor(idx / 2); const m = idx % 2 === 0 ? 0 : 30
    return { value: `${String(h).padStart(2,'0')}:${m===0?'00':'30'}`, label: _to12h(h, m) }
  }),
  // 00:00 (index 0) → 05:30 (index 11)
  ...Array.from({ length: 12 }, (_, i) => {
    const h = Math.floor(i / 2); const m = i % 2 === 0 ? 0 : 30
    return { value: `${String(h).padStart(2,'0')}:${m===0?'00':'30'}`, label: _to12h(h, m) }
  }),
]

function needsFlightInfo(serviceType: string) {
  return SERVICE_TYPES.find(s => s.value === serviceType)?.needsFlight ?? false
}

// ── Helpers ──────────────────────────────────────────────────────
const sel = 'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-400 bg-white'

function formatDate(d: string | null) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] ?? { label: status, color: '#6b7280', bg: '#f3f4f6' }
  return (
    <span style={{ color: cfg.color, background: cfg.bg }}
      className="inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold">
      {cfg.label}
    </span>
  )
}

function Field({ label, value, onChange, placeholder, type = 'text', required, bounds, error }: {
  label: string; value: string
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void
  placeholder?: string; type?: string; required?: boolean
  bounds?: { min: string; max: string }; error?: string | null
}) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-semibold text-gray-600">
        {label}{required && <span className="ml-0.5 text-orange-500">*</span>}
      </label>
      <input type={type} {...(type === 'date' ? bounds ?? dateInputBounds() : {})} value={value} onChange={onChange} placeholder={placeholder} required={required}
        className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-400" />
      {error && <p role="alert" className="mt-1 text-xs text-red-500">{error}</p>}
    </div>
  )
}

// ── Section Divider ──────────────────────────────────────────────
function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="col-span-2 space-y-3">
      <div className="flex items-center gap-2 border-b border-gray-100 pb-2 pt-1">
        <span className="text-orange-500">{icon}</span>
        <p className="text-xs font-bold uppercase tracking-wider text-gray-500">{title}</p>
      </div>
      <div className="grid grid-cols-2 gap-4">
        {children}
      </div>
    </div>
  )
}

// ── Lead Form Interface ──────────────────────────────────────────
interface LeadForm {
  title: string; name: string; phone: string; countryIso2: string; email: string; source: string
  service_interest: string; from_city: string; to_city: string
  // Address fields
  pickup_address: string; drop_address: string
  // New date/time fields
  travel_date: string; pickup_date: string; delivery_date: string; pickup_time: string
  bags_count: string
  // Flight fields (conditional)
  pnr: string; flight_number: string; flight_time: string; flight_ticket_url: string
  // Status / notes
  status: string; notes: string
  // Backdated Inquiry (founder request, 2026-09-05) — new-lead-only, see
  // save()'s branch below and lib/backdated-inquiry.ts's module comment
  // for why this needs its own endpoint rather than a flag on the normal
  // create call.
  backdate: boolean; inquiry_date: string
}

const EMPTY_FORM: LeadForm = {
  title: DEFAULT_TITLE, name: '', phone: '', countryIso2: 'IN', email: '', source: 'manual',
  service_interest: '', from_city: '', to_city: '',
  pickup_address: '', drop_address: '',
  travel_date: '', pickup_date: '', delivery_date: '', pickup_time: '',
  bags_count: '1',
  pnr: '', flight_number: '', flight_time: '', flight_ticket_url: '',
  status: 'new', notes: '',
  backdate: false, inquiry_date: '',
}

// ── Lead Modal ───────────────────────────────────────────────────
function LeadModal({
  lead, adminKey, onSaved, onClose,
}: {
  lead?: Lead | null; adminKey: string; onSaved: () => void; onClose: () => void
}) {
  const router  = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  // Re-parses the stored E.164 string so the correct flag/dial code shows
  // automatically instead of always resetting to India — previously this
  // stripped the country code entirely and hardcoded +91.
  const initialPhone = lead ? parseStoredPhone(lead.phone) : null

  const [form, setForm] = useState<LeadForm>(
    lead
      ? {
          title:             (lead.title && TITLE_OPTIONS.includes(lead.title as never) ? lead.title : DEFAULT_TITLE) as string,
          name:              lead.name,
          phone:             initialPhone!.nationalNumber,
          countryIso2:       initialPhone!.iso2,
          email:             lead.email ?? '',
          source:            lead.source,
          service_interest:  lead.service_interest ?? lead.service_type ?? '',
          from_city:         lead.from_city ?? '',
          to_city:           lead.to_city ?? '',
          pickup_address:    lead.pickup_address ?? '',
          drop_address:      lead.drop_address ?? '',
          travel_date:       lead.travel_date?.slice(0, 10) ?? '',
          pickup_date:       lead.pickup_date?.slice(0, 10) ?? '',
          delivery_date:     lead.delivery_date?.slice(0, 10) ?? '',
          pickup_time:       lead.pickup_time ?? '',
          bags_count:        String(lead.bags_count),
          pnr:               lead.pnr ?? '',
          flight_number:     lead.flight_number ?? '',
          flight_time:       lead.flight_time?.slice(0, 16) ?? '',
          flight_ticket_url: lead.flight_ticket_url ?? '',
          status:            lead.status,
          notes:             lead.notes ?? '',
          backdate:          false,
          inquiry_date:      '',
        }
      : { ...EMPTY_FORM }
  )
  const [saving, setSaving]     = useState(false)
  const [err, setErr]           = useState('')
  const [saved, setSaved]       = useState<{ lead_number: string; tracking_id: string | null } | null>(null)
  const [savedLeadId, setSavedLeadId] = useState<string | null>(null)
  const [pnrMode, setPnrMode]   = useState<'text' | 'file'>('text')
  const [fileName, setFileName] = useState('')
  const [dupWarning, setDupWarning] = useState<{ lead_number: string; name: string; id: string } | null>(null)

  // ── Route price auto-calculation ─────────────────────────────────
  const [routePrice, setRoutePrice] = useState<{
    found: boolean; total?: number; subtotal?: number; from_city?: string; to_city?: string; bags?: number
  } | null>(null)
  const [priceLoading, setPriceLoading] = useState(false)

  useEffect(() => {
    if (!form.from_city || !form.to_city || !adminKey) { setRoutePrice(null); return }
    const timer = setTimeout(async () => {
      setPriceLoading(true)
      try {
        const qs  = new URLSearchParams({ key: adminKey, from: form.from_city, to: form.to_city, bags: form.bags_count })
        const res = await fetch(`/api/admin/route-pricing/calculate?${qs}`)
        if (res.ok) setRoutePrice(await res.json())
        else        setRoutePrice(null)
      } catch { setRoutePrice(null) }
      setPriceLoading(false)
    }, 600)
    return () => clearTimeout(timer)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.from_city, form.to_city, form.bags_count, adminKey])

  const set = (k: keyof LeadForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }))

  const requiresFlight = needsFlightInfo(form.service_interest)

  // Validation
  function validate() {
    if (!form.name.trim())                       return 'Customer name is required'
    if (!form.phone.trim())                      return 'Phone number is required'
    if (!form.pickup_date)                       return 'Pickup date is required'
    if (!form.delivery_date)                     return 'Delivery date is required'
    if (!form.pickup_time)                       return 'Pickup time slot is required'
    if (!Number(form.bags_count) || Number(form.bags_count) < 1) return 'Number of bags must be at least 1'
    if (form.backdate && !form.inquiry_date)     return 'Inquiry Date is required when backdating this inquiry'
    if (form.backdate && form.inquiry_date > new Date().toISOString().slice(0, 10))
      return 'Inquiry Date cannot be in the future'
    return null
  }

  async function save(forceDuplicate = false) {
    const validationErr = validate()
    if (validationErr) { setErr(validationErr); return }
    setSaving(true); setErr(''); setDupWarning(null)

    // Backdated Inquiry (2026-09-05) — entirely separate endpoint, only
    // ever reachable for a brand-new lead (the toggle never renders while
    // editing). Every other save path below is completely unchanged.
    const backdating = !lead && form.backdate
    const url    = backdating ? '/api/admin/leads/backdated' : lead ? `/api/admin/leads/${lead.id}` : '/api/admin/leads'
    const method = lead ? 'PATCH' : 'POST'
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
      body: JSON.stringify({
        ...form,
        // Full international number for the existing single-column DB field
        // (e.g. +919876543210, +14155550100) plus the two parts split out
        // separately — see INTERNATIONAL_PHONE_MIGRATION.sql.
        phone:               toE164(form.phone, form.countryIso2),
        phone_country_code:  form.countryIso2,
        phone_national:      form.phone,
        service_type:   form.service_interest,
        bags_count:     Number(form.bags_count) || 1,
        pickup_address: form.pickup_address.trim() || null,
        drop_address:   form.drop_address.trim() || null,
        // Clear flight fields if service type doesn't need them
        pnr:               requiresFlight ? (form.pnr.trim() || null) : null,
        flight_number:     requiresFlight ? (form.flight_number.trim() || null) : null,
        flight_time:       requiresFlight ? (form.flight_time || null) : null,
        flight_ticket_url: requiresFlight ? (form.flight_ticket_url.trim() || null) : null,
        // Duplicate override
        ...(forceDuplicate ? { force_duplicate: true } : {}),
        // Backdated Inquiry — see the url/method branch above.
        ...(backdating ? { inquiry_date: form.inquiry_date } : {}),
      }),
    })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) {
      // Duplicate phone detected — show inline warning instead of error
      if (res.status === 409 && j.code === 'DUPLICATE_PHONE' && j.duplicate_lead) {
        setDupWarning(j.duplicate_lead)
        setSaving(false)
        return
      }
      // Backdated Inquiry number collision (see lib/backdated-inquiry.ts) —
      // name the specific conflicting record so the admin isn't left
      // guessing why the "obvious" next number didn't work.
      if (backdating && res.status === 409 && j.conflict) {
        setErr(`${j.message} (conflicting record: ${j.conflicting_record?.number} — ${j.conflicting_record?.customer_name ?? 'unknown customer'})`)
        setSaving(false)
        return
      }
      setErr(j.error ?? 'Save failed')
      setSaving(false)
      return
    }
    // For new leads: show confirmation then redirect to quote form
    if (!lead && j.lead_number) {
      const newLeadId = j.lead?.id ?? null
      setSaved({ lead_number: j.lead_number, tracking_id: null })
      setSavedLeadId(newLeadId)
      setSaving(false)
      // Auto-navigate to quote form after 1.5s
      if (newLeadId) {
        setTimeout(() => router.push(`/admin/quotes/new?lead_id=${newLeadId}`), 1500)
      } else {
        setTimeout(() => onSaved(), 3000)
      }
      return
    }
    onSaved()
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setFileName(file.name)
    // Store filename as reference — actual file upload would need a separate upload endpoint
    setForm(f => ({ ...f, flight_ticket_url: file.name }))
  }

  // ── Success screen (after new lead created) ──────────────────────
  if (saved) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-2xl text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-green-100">
            <CheckCircle className="h-8 w-8 text-green-600" />
          </div>
          <h2 className="text-xl font-bold text-gray-900 mb-1">Lead Saved!</h2>
          <p className="text-sm text-gray-500 mb-4">
            <span className="font-mono font-bold text-blue-700">{saved.lead_number}</span>
            <br />Opening quote form…
          </p>
          <div className="flex items-center justify-center gap-2 mb-5">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-orange-400 border-t-transparent" />
            <span className="text-sm text-gray-400">Redirecting to quote builder</span>
          </div>
          {savedLeadId && (
            <button
              onClick={() => router.push(`/admin/quotes/new?lead_id=${savedLeadId}`)}
              className="w-full rounded-lg bg-orange-500 py-2.5 text-sm font-semibold text-white hover:bg-orange-600 transition-colors">
              Open Quote Form Now →
            </button>
          )}
          <button onClick={onSaved} className="mt-2 w-full rounded-lg border border-gray-200 py-2 text-sm text-gray-500 hover:bg-gray-50 transition-colors">
            Back to Leads
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 pt-8">
      <div className="w-full max-w-4xl rounded-2xl bg-white shadow-2xl">

        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-gray-900">{lead ? 'Edit Quote' : 'New Quote'}</h2>
            {lead && <p className="text-xs text-gray-400">ID: {lead.id.slice(0, 8)}…</p>}
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-4 px-6 py-5">

          {/* ── Customer Info ── */}
          <Section icon={<Users className="h-4 w-4" />} title="Customer Information">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                Title<span className="ml-0.5 text-orange-500">*</span>
              </label>
              <select
                value={form.title} onChange={set('title')} required
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-400"
              >
                {TITLE_OPTIONS.map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <Field label="Full Name" required value={form.name}  onChange={set('name')}  placeholder="Amit Shah" />
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                Phone<span className="ml-0.5 text-orange-500">*</span>
              </label>
              <PhoneInput
                countryIso2={form.countryIso2}
                nationalNumber={form.phone}
                onCountryChange={iso2 => setForm(f => ({ ...f, countryIso2: iso2 }))}
                onNumberChange={digits => setForm(f => ({ ...f, phone: digits }))}
                placeholder="9876543210"
                required
              />
            </div>
            <Field label="Email" value={form.email} onChange={set('email')} placeholder="amit@email.com" type="email" />
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">Source</label>
              <select value={form.source} onChange={set('source')} className={sel}>
                {sourceCreateOptions().map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                {form.source && !sourceCreateOptions().some(o => o.value === form.source) && (
                  <option value={form.source}>{SOURCE_LABELS[form.source] ?? form.source}</option>
                )}
              </select>
            </div>

            {/* ── Backdated Inquiry (admin only, new leads only) ──────────
                Founder request 2026-09-05: manually record an inquiry that
                really happened in a past month. When enabled, save()
                routes to POST /api/admin/leads/backdated instead of the
                normal create call — everything else about this form is
                unchanged, and this section never renders while editing an
                existing lead. */}
            {!lead && (
              <div className="col-span-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <label className="flex items-center gap-2 text-xs font-semibold text-amber-800">
                  <input type="checkbox" checked={form.backdate}
                    onChange={e => setForm(f => ({ ...f, backdate: e.target.checked }))}
                    className="h-3.5 w-3.5 rounded border-amber-300" />
                  Backdate this inquiry — it really happened on a past date
                </label>
                {form.backdate && (
                  <div className="mt-2">
                    <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                      Inquiry Date<span className="ml-0.5 text-orange-500">*</span>
                    </label>
                    <input type="date" value={form.inquiry_date}
                      max={new Date().toISOString().slice(0, 10)}
                      onChange={e => setForm(f => ({ ...f, inquiry_date: e.target.value }))}
                      className={sel} />
                    <p className="mt-1.5 text-[11px] leading-snug text-amber-700">
                      Continues that month&apos;s own tracking-ID sequence and counts toward that month&apos;s stats — not today&apos;s.
                      Only works if no inquiry has been created yet for the number right after that month&apos;s last one; you&apos;ll see a
                      clear error naming the conflicting record if it&apos;s already taken.
                    </p>
                  </div>
                )}
              </div>
            )}
          </Section>

          {/* ── Service Details ── */}
          <Section icon={<Package className="h-4 w-4" />} title="Service Details">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                Service Type
              </label>
              <select value={form.service_interest} onChange={set('service_interest')} className={sel}>
                <option value="">— Select service type —</option>
                {SERVICE_TYPES.map(s => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">Status</label>
              <select value={form.status} onChange={set('status')} className={sel}>
                {EDITABLE_LEAD_STATUSES.map(v => <option key={v} value={v}>{STATUS_CONFIG[v].label}</option>)}
              </select>
            </div>
            <Field label="From City" value={form.from_city} onChange={set('from_city')} placeholder="Mumbai" />
            <Field label="To City"   value={form.to_city}   onChange={set('to_city')}   placeholder="Delhi" />
          </Section>

          {/* ── Address Details ── */}
          <Section icon={<MapPin className="h-4 w-4" />} title="Address Details">
            <div className="col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">Pickup Address</label>
              <input type="text" value={form.pickup_address} onChange={set('pickup_address')}
                placeholder="e.g. 42, Marine Drive, Mumbai 400002"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-400" />
            </div>
            <div className="col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">Drop Address</label>
              <input type="text" value={form.drop_address} onChange={set('drop_address')}
                placeholder="e.g. 15, Alkapuri, Vadodara 390007"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-400" />
            </div>
          </Section>

          {/* ── Schedule & Bags ── */}
          <Section icon={<Calendar className="h-4 w-4" />} title="Schedule & Bags">
            {requiresFlight && (
              <Field label="Travel Date (Optional)" value={form.travel_date} onChange={set('travel_date')} type="date" />
            )}
            <Field label="Pickup Date"   value={form.pickup_date}   onChange={set('pickup_date')}   type="date" />
            <Field label="Delivery Date" value={form.delivery_date} onChange={set('delivery_date')} type="date"
              bounds={deliveryInputBounds(form.pickup_date)} error={deliveryDateProblem({ pickup: form.pickup_date, delivery: form.delivery_date })} />
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">Pickup Time Slot</label>
              <select value={form.pickup_time} onChange={set('pickup_time')} className={sel}>
                <option value="">— Select time —</option>
                {PICKUP_TIME_SLOTS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                Number of Bags
                <span className="ml-1.5 font-normal text-gray-400 normal-case">(Up to 30 kg per bag)</span>
              </label>
              <div className="flex items-center gap-2">
                <button type="button"
                  onClick={() => setForm(f => ({ ...f, bags_count: String(Math.max(1, Number(f.bags_count) - 1)) }))}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors font-bold text-lg">−</button>
                <span className="w-10 text-center text-sm font-bold text-gray-900">{form.bags_count}</span>
                <button type="button"
                  onClick={() => setForm(f => ({ ...f, bags_count: String(Number(f.bags_count) + 1) }))}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors font-bold text-lg">+</button>
              </div>
            </div>
          </Section>

          {/* ── Route Price Estimate ── */}
          {(routePrice || priceLoading) && (
            <div className="col-span-2">
              {priceLoading ? (
                <div className="flex items-center gap-2 rounded-xl border border-gray-100 bg-gray-50 px-4 py-3 text-xs text-gray-400">
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-orange-400 border-t-transparent" />
                  Calculating route price…
                </div>
              ) : routePrice?.found ? (
                <div className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-3">
                  <p className="text-xs font-bold uppercase tracking-wider text-orange-500 mb-1.5">
                    Suggested Price — {form.from_city} → {form.to_city} · {form.bags_count} bag{Number(form.bags_count) !== 1 ? 's' : ''}
                  </p>
                  <div className="flex items-baseline gap-3">
                    <span className="text-2xl font-black text-orange-600">
                      ₹{routePrice.total?.toLocaleString('en-IN')}
                    </span>
                    <span className="text-xs text-orange-400">incl. 5% GST</span>
                    <span className="ml-auto text-xs text-orange-400">
                      Base ₹{routePrice.subtotal?.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              ) : routePrice && !routePrice.found ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-700">
                  <span className="font-semibold">No pricing configured</span> for {form.from_city} → {form.to_city}.
                  {' '}<a href="/admin/route-pricing" target="_blank" rel="noreferrer" className="underline font-semibold">Add it in Route Pricing →</a>
                </div>
              ) : null}
            </div>
          )}

          {/* ── Flight Info (conditional, all optional) ── */}
          {needsFlightInfo(form.service_interest) && (
            <Section icon={<Plane className="h-4 w-4" />} title="Flight Information (Optional — fill later if not available)">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-gray-600">PNR / Ticket</label>
                <div className="flex gap-2 mb-2">
                  <button type="button"
                    onClick={() => setPnrMode('text')}
                    className={`rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${pnrMode === 'text' ? 'border-orange-400 bg-orange-50 text-orange-600' : 'border-gray-200 text-gray-500 hover:bg-gray-50'}`}>
                    Enter PNR
                  </button>
                  <button type="button"
                    onClick={() => setPnrMode('file')}
                    className={`rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${pnrMode === 'file' ? 'border-orange-400 bg-orange-50 text-orange-600' : 'border-gray-200 text-gray-500 hover:bg-gray-50'}`}>
                    <Upload className="inline h-3 w-3 mr-1" />Upload Ticket
                  </button>
                </div>
                {pnrMode === 'text' ? (
                  <input type="text" value={form.pnr} onChange={set('pnr')} placeholder="6-char PNR"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-400" />
                ) : (
                  <div className="flex items-center justify-center rounded-lg border-2 border-dashed border-gray-200 bg-gray-50 px-3 py-4 text-xs text-gray-400">
                    <Upload className="mr-1.5 h-4 w-4" /> Click to upload ticket PDF/image
                  </div>
                )}
              </div>
              <Field label="Flight Number" value={form.flight_number} onChange={set('flight_number')} placeholder="6E 234" />
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-gray-600">Flight Date &amp; Time</label>
                <div className="flex gap-2">
                  <input type="date" value={form.flight_time?.slice(0, 10) ?? ''}
                    onChange={e => {
                      const timePart = form.flight_time?.slice(11, 16) ?? ''
                      set('flight_time')({ target: { value: timePart ? `${e.target.value}T${timePart}` : e.target.value } } as React.ChangeEvent<HTMLInputElement>)
                    }}
                    className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-400" />
                  <select value={form.flight_time?.slice(11, 16) ?? ''}
                    onChange={e => {
                      const datePart = form.flight_time?.slice(0, 10) ?? ''
                      set('flight_time')({ target: { value: datePart ? `${datePart}T${e.target.value}` : e.target.value } } as React.ChangeEvent<HTMLInputElement>)
                    }}
                    className="w-28 shrink-0 rounded-lg border border-gray-200 px-2 py-2 text-sm focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-400">
                    <option value="">-- Time --</option>
                    {PICKUP_TIME_SLOTS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </div>
              </div>
            </Section>
          )}

          {/* ── Notes (full width) ── */}
          <div className="col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-gray-600">Notes / Special Instructions</label>
            <textarea rows={2} value={form.notes} onChange={set('notes')}
              placeholder="Any special instructions, weight details, fragile items…"
              className="w-full resize-none rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-400" />
          </div>

          {/* ── Communication Log (read-only, full width) ── */}
          {lead && lead.communication_log && lead.communication_log.length > 0 && (
            <div className="col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                Communication Log
              </label>
              <div className="rounded-lg border border-gray-200 divide-y divide-gray-100 overflow-hidden">
                {lead.communication_log.map((entry, i) => {
                  const statusStyle =
                    entry.status === 'sent'    ? { color: '#16a34a', bg: '#f0fdf4', label: 'Sent' } :
                    entry.status === 'failed'  ? { color: '#dc2626', bg: '#fef2f2', label: 'Failed' } :
                                                  { color: '#6b7280', bg: '#f9fafb', label: 'Skipped' }
                  const channelLabel = entry.channel === 'whatsapp' ? 'WhatsApp' : entry.channel === 'email' ? 'Email' : entry.channel
                  return (
                    <div key={i} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-semibold text-gray-700 whitespace-nowrap">{channelLabel}</span>
                        <span className="text-gray-400">·</span>
                        <span className="text-gray-500 truncate">
                          {new Date(entry.timestamp).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </span>
                        {entry.detail && entry.status === 'failed' && (
                          <span className="text-red-500 truncate" title={entry.detail}>— {entry.detail}</span>
                        )}
                      </div>
                      <span style={{ color: statusStyle.color, background: statusStyle.bg }}
                        className="shrink-0 rounded-full px-2 py-0.5 font-semibold whitespace-nowrap">
                        {statusStyle.label}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        
        {err && (
          <div className="mx-6 mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-600">{err}</div>
        )}

        {/* Existing website/contact-form inquiry warning (2026-08-25) —
            re-enabled server-side guard on POST /api/admin/leads (see
            lib/duplicate-inquiry-check.ts), narrower than the old blanket
            duplicate-phone check: only fires for a still-open, unquoted
            inquiry that itself came from Website/Contact Form/Mobile App. */}
        {dupWarning && (
          <div className="mx-6 mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3">
            <p className="text-sm font-semibold text-amber-800">⚠️ Existing Website Inquiry Found</p>
            <p className="mt-0.5 text-xs text-amber-700">
              This customer already has an inquiry received from the website: <span className="font-semibold">{dupWarning.lead_number}</span> ({dupWarning.name}).
              Please create the quote from the existing inquiry instead of creating a new one.
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <button
                onClick={() => { setDupWarning(null); router.push(`/admin/quotes/new?lead_id=${dupWarning.id}`) }}
                className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 transition-colors"
              >
                Open Existing Inquiry →
              </button>
              <button
                onClick={() => save(true)}
                disabled={saving}
                className="rounded-md border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-50 transition-colors"
              >
                Create Anyway
              </button>
              <button
                onClick={() => setDupWarning(null)}
                className="text-xs text-amber-600 underline hover:text-amber-800"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 border-t border-gray-100 px-6 py-4">
          <button onClick={onClose}
            className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors">
            Cancel
          </button>
          <button onClick={() => save()} disabled={saving}
            className="flex items-center gap-2 rounded-lg bg-orange-500 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-orange-600 disabled:opacity-50 transition-colors">
            {saving
              ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
              : <Save className="h-3.5 w-3.5" />}
            {saving ? 'Saving…' : lead ? 'Save Changes' : 'Create Quote'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Sort helpers ─────────────────────────────────────────────────
const LEAD_SORT_OPTIONS = [
  { value: 'newest',    label: 'Newest First' },
  { value: 'oldest',   label: 'Oldest First' },
  { value: 'date_desc',label: 'Date (Newest → Oldest)' },
  { value: 'date_asc', label: 'Date (Oldest → Newest)' },
  { value: 'updated',  label: 'Recently Updated' },
  { value: 'name_asc', label: 'Customer Name (A–Z)' },
  { value: 'name_desc',label: 'Customer Name (Z–A)' },
]

// ── Sales Follow-up & Reminder System — client-side badge/filter helpers ──
// Mirrors the stop-conditions in lib/sales-followup-reminders.ts, minus
// the linked-booking-status check (the leads list endpoint doesn't join
// bookings) — a reasonable approximation for display purposes only. The
// cron job's own send-time check is always the authoritative one. Uses a
// fixed 24h threshold to match the system default (Settings currently has
// no dedicated UI to change this — see sales_followup_*_hours keys).
const FOLLOWUP_THRESHOLD_MS = 24 * 3600000

function isQuotePending(l: Lead): boolean {
  return !l.quote_number && l.status !== 'lost'
}
function isFollowupPending(l: Lead): boolean {
  return !!l.quote_number && !l.customer_responded_at && l.status !== 'lost'
}
function isOverdueQuote(l: Lead): boolean {
  return isQuotePending(l) && (Date.now() - new Date(l.created_at).getTime() >= FOLLOWUP_THRESHOLD_MS)
}
function isOverdueFollowup(l: Lead): boolean {
  return isFollowupPending(l) && !!l.quote_date && (Date.now() - new Date(l.quote_date).getTime() >= FOLLOWUP_THRESHOLD_MS)
}
function followupDueWithinDays(l: Lead, daysFromNow: number): boolean {
  if (!isFollowupPending(l) || !l.quote_date) return false
  const dueAt = new Date(l.quote_date).getTime() + FOLLOWUP_THRESHOLD_MS
  if (dueAt < Date.now()) return false // already overdue, not "due today/tomorrow"
  const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0); dayStart.setDate(dayStart.getDate() + daysFromNow)
  const dayEnd = new Date(dayStart); dayEnd.setDate(dayEnd.getDate() + 1)
  return dueAt >= dayStart.getTime() && dueAt < dayEnd.getTime()
}

function matchesFollowupFilter(l: Lead, param: string | null): boolean {
  switch (param) {
    case 'quotes_pending':      return isQuotePending(l)
    case 'followup_pending':    return isFollowupPending(l)
    case 'overdue_quotes':      return isOverdueQuote(l)
    case 'overdue_followups':   return isOverdueFollowup(l)
    case 'today_followups':     return followupDueWithinDays(l, 0)
    case 'tomorrow_followups':  return followupDueWithinDays(l, 1)
    default:                    return true
  }
}

function sortLeads(arr: Lead[], sortBy: string): Lead[] {
  return [...arr].sort((a, b) => {
    switch (sortBy) {
      case 'oldest':    return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      case 'date_desc': return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      case 'date_asc':  return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      case 'updated':   return new Date(b.updated_at ?? b.created_at).getTime() - new Date(a.updated_at ?? a.created_at).getTime()
      case 'name_asc':  return (a.name ?? '').localeCompare(b.name ?? '')
      case 'name_desc': return (b.name ?? '').localeCompare(a.name ?? '')
      default:          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime() // newest
    }
  })
}

// ── Main Page ─────────────────────────────────────────────────────
function LeadsPageInner() {
  const router   = useRouter()
  const searchParams = useSearchParams()
  // Sales Follow-up & Reminder System — set from the Dashboard's "Sales
  // Follow-up" cards (?followup=quotes_pending etc.). Purely a client-side
  // filter over the already-fetched leads list — no new backend query.
  const followupParam = searchParams.get('followup')
  // Dashboard "Manage in Leads" direct-open — ?open_booking_id=... and/or
  // ?open_lead_id=... (app/(admin)/admin/page.tsx). Read once on mount;
  // handleOpenParam below fetches the exact target lead (bypassing every
  // filter) and forces the view to make it visible, then strips these
  // params from the URL so they don't stick around on refresh/back-nav.
  const openBookingId = searchParams.get('open_booking_id')
  const openLeadId    = searchParams.get('open_lead_id')
  const [adminKey, setAdminKey] = useState('')
  const [authed, setAuthed]     = useState(false)
  const [leads, setLeads]       = useState<Lead[]>([])
  const [loading, setLoading]   = useState(true)
  const [loadingAll, setLoadingAll] = useState(false)   // full list still loading behind the quick first paint
  const [search, setSearch]     = useState('')
  // Debounced copy of `search` that actually drives the API call — one request
  // per pause in typing instead of one per keystroke.
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [loadError, setLoadError] = useState<string | null>(null)
  // Monotonic id of the latest request: a slow, older response must never
  // overwrite the results of a newer search/filter (the "sometimes it shows,
  // sometimes it doesn't" bug).
  const leadsReqId = useRef(0)
  const leadsAbort = useRef<AbortController | null>(null)
  const [filter, setFilter]     = useState('all')
  const [sourceFilter, setSourceFilter] = useState('all')
  const [sort, setSort]         = useState('newest')
  // Pagination — same pattern as the Dashboard table (app/(admin)/admin/
  // page.tsx): client-side paging over the already-fetched, filtered/sorted
  // list, with a page-size selector and Prev/Numbered/Next controls.
  const [page, setPage]         = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [showTestLeads, setShowTestLeads] = useState(false) // Test Mode inquiries are hidden unless opted in
  // Total matching rows reported by the server (true server-side pagination).
  const [totalCount, setTotalCount] = useState(0)
  const [modal, setModal]             = useState<{ open: boolean; lead: Lead | null }>({ open: false, lead: null })
  const [deleting, setDeleting]       = useState<string | null>(null)
  const [togglingTest, setTogglingTest] = useState<string | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<Lead | null>(null)
  // Read-only Communication Log viewer (2026-09-01 — founder reported an
  // acknowledgment WhatsApp not arriving for an international-number lead
  // and needed to see the actual send status/error). LeadModal already
  // renders lead.communication_log (see its own JSX further down this
  // file), but LeadModal is only ever opened with `lead: null` — for
  // CREATING a brand-new lead — from the empty-state "Add First Quote"
  // button. There was no way to open it for an EXISTING lead at all, and
  // deliberately not fixed by wiring the existing pencil/edit icon to it:
  // that icon already routes every lead (quoted or not) to
  // /admin/quotes/new?edit=true, a separate specialized editor — reusing
  // LeadModal (a full create/edit form) for an already-quoted lead risks
  // the exact same two-conflicting-edit-paths problem already fixed once
  // this session for Return Quote. This is a small, separate, READ-ONLY
  // viewer instead — no form fields, nothing it can write, zero risk of
  // clobbering anything the quote editor owns.
  const [logLead, setLogLead] = useState<Lead | null>(null)
  // Manual "Resend Acknowledgment (WhatsApp)" — added 2026-09-01 alongside
  // the Fast2SMS Meta-format migration, so an admin can re-send the
  // WhatsApp acknowledgment for a lead whose original automatic attempt
  // failed (e.g. an international number rejected by the old endpoint).
  // See app/api/admin/leads/[id]/resend-acknowledgment/route.ts for why
  // this can't just re-trigger the normal acknowledgment flow.
  const [resending, setResending] = useState(false)
  const resendAcknowledgment = async () => {
    if (!logLead || !adminKey || resending) return
    setResending(true)
    try {
      const res = await fetch(`/api/admin/leads/${logLead.id}/resend-acknowledgment`, {
        method: 'POST',
        headers: { 'x-admin-key': adminKey },
      })
      const data = await res.json().catch(() => ({}))
      if (data.entry) {
        // Reflect the new log entry immediately, in both the open modal
        // and the underlying leads list, without a full refetch.
        setLogLead(prev => prev ? { ...prev, communication_log: [...(prev.communication_log ?? []), data.entry] } : prev)
        setLeads(prev => prev.map(l => l.id === logLead.id
          ? { ...l, communication_log: [...(l.communication_log ?? []), data.entry] }
          : l))
      }
      if (!res.ok || !data.success) {
        alert(`Resend failed: ${data.error ?? 'Unknown error'}`)
      }
    } catch (err) {
      alert(`Resend failed: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setResending(false)
    }
  }
  const [showDeleted, setShowDeleted] = useState(false)
  // Backfill Automatic Estimate Quotes (one-time, 2026-10-03) — see
  // app/api/admin/leads/backfill-estimates/route.ts's module comment.
  const [backfillingEstimates, setBackfillingEstimates] = useState(false)
  async function backfillEstimates() {
    setBackfillingEstimates(true)
    try {
      const res = await fetch('/api/admin/leads/backfill-estimates', {
        method: 'POST',
        headers: { 'x-admin-key': adminKey },
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(d.error ?? 'Backfill failed')
      } else {
        alert(`Checked ${d.leads_checked} open lead(s). ${d.now_have_a_quote} lead(s) now have an auto-generated Quote.`)
        fetchLeads()
      }
    } catch {
      alert('Network error — request never reached the server')
    } finally {
      setBackfillingEstimates(false)
    }
  }
  const [highlightId, setHighlightId] = useState<string | null>(null)
  const [dlId, setDlId] = useState<string | null>(null)

  // Warm the quote page: fetch its data on hover so opening it is instant
  // (the quote page reads this short-lived cache, then refreshes in background).
  const prefetchQuote = useCallback((id: string) => {
    try {
      const k = 'bagdrop_quote_pre:' + id
      const raw = sessionStorage.getItem(k)
      if (raw && Date.now() - JSON.parse(raw).t < 60000) return
      fetch(`/api/admin/leads/${id}?include=booking,invoice`, { headers: { 'x-admin-key': adminKey } })
        .then(r => r.ok ? r.json() : null)
        .then(d => { if (d?.lead) sessionStorage.setItem(k, JSON.stringify({ t: Date.now(), d })) })
        .catch(() => {})
      router.prefetch(`/admin/quotes/view/${id}`)
    } catch { /* ignore */ }
  }, [adminKey, router])

  // Direct quote PDF download from the table (no need to open the quote).
  async function downloadQuotePdf(id: string, leg: 'onward' | 'return') {
    const tag = id + ':' + leg
    if (dlId) return
    setDlId(tag)
    try {
      const r = await fetch(`/api/admin/leads/${id}/quote-pdf${leg === 'return' ? '?leg=return' : ''}`, {
        method: 'POST', headers: { 'x-admin-key': adminKey },
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d.url) { alert(d.error ?? 'Could not create the quote PDF.'); return }
      try {
        const blob = await (await fetch(d.url)).blob()
        const u = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = u; a.download = d.filename ?? 'quote.pdf'
        document.body.appendChild(a); a.click(); a.remove()
        setTimeout(() => URL.revokeObjectURL(u), 2000)
      } catch { window.open(d.url, '_blank') }
    } finally { setDlId(null) }
  }
  const handledOpenParam = useRef(false)
  const scrolledToId     = useRef<string | null>(null)

  useEffect(() => {
    const key = sessionStorage.getItem('bagdrop_admin_key') ?? ''
    if (!key) { router.replace('/admin/login'); return }
    setAdminKey(key)
    setAuthed(true)
    const savedSort = sessionStorage.getItem('bagdrop_leads_sort')
    if (savedSort) setSort(savedSort)
  }, [router])

  function handleSortChange(val: string) {
    setSort(val)
    sessionStorage.setItem('bagdrop_leads_sort', val)
  }

  useEffect(() => {
    // Clearing the box applies instantly; typing waits 300ms.
    if (search.trim() === '') { setDebouncedSearch(''); return }
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  const fetchLeadsAll = useCallback(async () => {
    if (!adminKey) return
    const reqId = ++leadsReqId.current
    leadsAbort.current?.abort()
    const ctrl = new AbortController()
    leadsAbort.current = ctrl
    setLoadError(null)
    // Everything after the key/limit: filters, search, source. Also the cache key.
    let filt = ''
    if (showDeleted) {
      // Show only soft-deleted leads
      filt += '&deleted=true'
    } else if (filter !== 'all') {
      filt += '&status=' + filter
    }
    // Do NOT filter by exclude_status=cancelled — a lead is always visible
    // regardless of its linked booking's status.
    if (debouncedSearch) filt += '&search=' + encodeURIComponent(debouncedSearch)
    if (sourceFilter !== 'all') filt += '&source=' + encodeURIComponent(sourceFilter)

    // Speed: (1) show the last list for these filters instantly from this tab's session cache,
    // refreshing in the background; (2) with no cache, show the newest 60 right away and load the
    // full list behind it. The full response below always replaces both.
    const cacheKey = 'bagdrop_leads_cache:' + filt
    let hadCache = false
    if (!showDeleted) {
      try {
        const raw = sessionStorage.getItem(cacheKey)
        if (raw) { setLeads(JSON.parse(raw)); hadCache = true }
      } catch { /* ignore a bad cache */ }
    }
    setLoading(!hadCache)
    setLoadingAll(true)
    const auth = '?key=' + adminKey + '&slim=1' + (showTestLeads ? '&include_test=true' : '')
    try {
      if (!hadCache && !showDeleted) {
        try {
          const r1 = await fetch('/api/admin/leads' + auth + '&limit=60' + filt, { signal: ctrl.signal, cache: 'no-store' })
          if (reqId !== leadsReqId.current) return
          if (r1.ok) {
            const b1 = await r1.json()
            if (reqId !== leadsReqId.current) return
            setLeads(b1.leads ?? [])
            setLoading(false)
          }
        } catch (e) {
          if ((e as { name?: string })?.name === 'AbortError') return
          /* first-paint is best effort; the full request below still runs */
        }
      }
      // limit=5000 — the server paginates (default 50); this page paginates
      // client-side over the full filtered set.
      // Speed: with no status filter the server can page cheaply, so fetch 1000-row pages — the first
      // page paints immediately (newest 1000) and the remaining pages load IN PARALLEL instead of one
      // giant request. (A status filter makes the server scan everything per call, so it stays one request.)
      const pageable = filter === 'all' && !showDeleted
      const res = await fetch('/api/admin/leads' + auth + (pageable ? '&limit=1000&page=1' : '&limit=5000') + filt, { signal: ctrl.signal, cache: 'no-store' })
      if (reqId !== leadsReqId.current) return            // superseded by a newer request
      if (res.ok) {
        const body = await res.json()
        if (reqId !== leadsReqId.current) return
        let all: unknown[] = body.leads ?? []
        setLeads(all as typeof leads)
        const total: number = typeof body.total === 'number' ? body.total : all.length
        if (pageable && total > all.length) {
          const pages = Math.ceil(total / 1000)
          const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) =>
            fetch('/api/admin/leads' + auth + '&limit=1000&page=' + (i + 2) + filt, { signal: ctrl.signal, cache: 'no-store' })
              .then(r => (r.ok ? r.json() : { leads: [] }))
              .then(b => (b.leads ?? []) as unknown[])))
          if (reqId !== leadsReqId.current) return
          all = all.concat(...rest)
          setLeads(all as typeof leads)
        }
        if (!showDeleted) {
          try { sessionStorage.setItem(cacheKey, JSON.stringify(all)) } catch { /* storage full: skip */ }
        }
      } else {
        const body = await res.json().catch(() => ({}))
        if (reqId !== leadsReqId.current) return
        // Previously a failed response silently left the OLD list on screen.
        setLoadError(body?.error ?? `Could not load leads (HTTP ${res.status}).`)
      }
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') return
      if (reqId !== leadsReqId.current) return
      setLoadError('Network error while loading leads.')
    } finally {
      if (reqId === leadsReqId.current) { setLoading(false); setLoadingAll(false) }
    }
  }, [adminKey, filter, debouncedSearch, showDeleted, sourceFilter, showTestLeads])

  // ── True server-side pagination (default view) ────────────────────────
  // Whenever the deleted view and the follow-up filters are not active,
  // the server pages, sorts and counts in the database, so only ONE page of
  // rows (20/50/100) is ever fetched no matter how many leads exist. Status
  // filters (derived from the linked booking) and the follow-up filters still
  // use the bulk path above (the server caps that at 10,000 rows).
  const serverPaged = !showDeleted && !followupParam
  const fetchLeadsPaged = useCallback(async () => {
    if (!adminKey) return
    const reqId = ++leadsReqId.current
    leadsAbort.current?.abort()
    const ctrl = new AbortController()
    leadsAbort.current = ctrl
    setLoadError(null)
    setLoading(true)
    let qs = '?key=' + adminKey + '&slim=1&limit=' + pageSize + '&page=' + page + '&sort=' + encodeURIComponent(sort)
    if (filter !== 'all') qs += '&status=' + filter
    if (debouncedSearch) qs += '&search=' + encodeURIComponent(debouncedSearch)
    if (sourceFilter !== 'all') qs += '&source=' + encodeURIComponent(sourceFilter)
    if (showTestLeads) qs += '&include_test=true'
    try {
      const res = await fetch('/api/admin/leads' + qs, { signal: ctrl.signal, cache: 'no-store' })
      if (reqId !== leadsReqId.current) return
      if (res.ok) {
        const body = await res.json()
        if (reqId !== leadsReqId.current) return
        const rows = (body.leads ?? []) as typeof leads
        setLeads(rows)
        setTotalCount(typeof body.total === 'number' ? body.total : rows.length)
      } else {
        const body = await res.json().catch(() => ({}))
        if (reqId !== leadsReqId.current) return
        setLoadError(body?.error ?? `Could not load leads (HTTP ${res.status}).`)
      }
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') return
      if (reqId !== leadsReqId.current) return
      setLoadError('Network error while loading leads.')
    } finally {
      if (reqId === leadsReqId.current) { setLoading(false); setLoadingAll(false) }
    }
  }, [adminKey, pageSize, page, sort, filter, debouncedSearch, sourceFilter, showTestLeads])

  const fetchLeads = serverPaged ? fetchLeadsPaged : fetchLeadsAll

  useEffect(() => { if (authed) fetchLeads() }, [authed, fetchLeads])

  // Reset to page 1 whenever the visible row set could change shape —
  // otherwise changing a filter/search/sort while sitting on, say, page 4
  // could leave the table showing an out-of-range empty page.
  useEffect(() => { setPage(1) }, [filter, sourceFilter, debouncedSearch, sort, pageSize, followupParam, showDeleted, showTestLeads])

  // ── Dashboard "Manage in Leads" direct-open ─────────────────────────
  // Fetches the exact target lead by booking_id/lead_id — a dedicated,
  // filter-free lookup (see the booking_id branch in
  // app/api/admin/leads/route.ts, and the existing per-id GET route) —
  // then forces every filter that could hide it back to "all" and sets
  // the search box to its unique lead_number. Since the leads list has no
  // pagination UI (always just the newest 50 matching the current
  // filter/search), searching by this lead's own lead_number is what
  // actually guarantees it appears in the fetched set regardless of how
  // old it is — resetting filter/source/showDeleted alone isn't enough
  // once a list is older than the newest 50.
  useEffect(() => {
    if (!authed || !adminKey) return
    if (handledOpenParam.current) return
    if (!openBookingId && !openLeadId) return
    handledOpenParam.current = true

    ;(async () => {
      try {
        const url = openLeadId
          ? `/api/admin/leads/${openLeadId}?key=${adminKey}`
          : `/api/admin/leads?booking_id=${openBookingId}&key=${adminKey}`
        const res = await fetch(url)
        if (!res.ok) return
        const j = await res.json()
        const lead: Lead | null = j.lead ?? (Array.isArray(j.leads) ? j.leads[0] : null)
        if (!lead) return

        setShowDeleted(!!lead.deleted_at)
        setFilter('all')
        setSourceFilter('all')
        setSearch(lead.lead_number ?? lead.phone ?? '')
        setHighlightId(lead.id)
      } finally {
        // Strip the open_* params so a refresh/back-nav doesn't redo this,
        // and so the admin can freely change filters afterward without
        // them snapping back. Doesn't touch any other query params.
        router.replace('/admin/leads')
      }
    })()
  }, [authed, adminKey, openBookingId, openLeadId, router])

  // Once the target lead's row is actually in the DOM (leads state
  // updated to include it), scroll it into view and let the highlight
  // fade after a few seconds. Guarded so it only scrolls once per
  // highlightId, even though `leads` can update multiple times.
  useEffect(() => {
    if (!highlightId) return
    if (scrolledToId.current === highlightId) return
    if (!leads.some(l => l.id === highlightId)) return
    scrolledToId.current = highlightId
    const t = setTimeout(() => {
      document.getElementById(`lead-row-${highlightId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 50)
    const fade = setTimeout(() => setHighlightId(null), 4000)
    return () => { clearTimeout(t); clearTimeout(fade) }
  }, [leads, highlightId])

  async function confirmDelete(lead: Lead) {
    setDeleteConfirm(null)
    setDeleting(lead.id)
    await fetch('/api/admin/leads/' + lead.id, {
      method: 'DELETE',
      headers: { 'x-admin-key': adminKey },
    })
    setDeleting(null)
    fetchLeads()
  }

  async function restoreLead(id: string) {
    setDeleting(id)
    await fetch('/api/admin/leads/' + id, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
      body: JSON.stringify({ deleted_at: null }),
    })
    setDeleting(null)
    fetchLeads()
  }

  // Test Mode toggle (Founder spec 2026-09-22): "keep this only as a test
  // inquiry, don't send any messages for this inquiry." Flags leads.is_test
  // (gates the initial acknowledgment, lib/lead-acknowledgment.ts) AND, if a
  // booking is already linked, bookings.is_test too (gates every later
  // status-change / payment-receipt send — lib/lifecycle-notifications.ts,
  // lib/payment-receipt-notification.ts — which check the booking's own
  // flag, not the lead's). Reachable directly from this table so it works
  // for a lead with no quote yet, unlike the quote-view page's own toggle.
  // Does not un-send anything already sent before the flag was set — only
  // affects sends from this point forward.
  async function toggleTestMode(l: Lead) {
    if (!adminKey) return
    const next = !l.is_test
    if (!confirm(
      next
        ? `Mark "${formatCustomerName(l.title, l.name) || l.name}" (${l.lead_number ?? l.id}) as a Test Mode inquiry? No real email or WhatsApp messages will be sent for this lead${l.booking_id ? ' or its linked booking' : ''} going forward.`
        : `Turn OFF Test Mode for "${formatCustomerName(l.title, l.name) || l.name}" (${l.lead_number ?? l.id})? Real customer email/WhatsApp sends will resume.`
    )) return
    setTogglingTest(l.id)
    try {
      const leadRes = await fetch('/api/admin/leads/' + l.id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({ is_test: next }),
      })
      if (!leadRes.ok) {
        const d = await leadRes.json().catch(() => ({}))
        alert('Failed to update Test Mode: ' + (d.error ?? 'Unknown error'))
        return
      }
      if (l.booking_id) {
        const bookingRes = await fetch('/api/admin/bookings/' + l.booking_id, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
          body: JSON.stringify({ is_test: next }),
        })
        if (!bookingRes.ok) {
          const d = await bookingRes.json().catch(() => ({}))
          alert('Lead updated, but failed to update Test Mode on the linked booking: ' + (d.error ?? 'Unknown error'))
        }
      }
      setLeads(prev => prev.map(x => x.id === l.id ? { ...x, is_test: next } : x))
    } catch {
      alert('Failed to update Test Mode')
    } finally {
      setTogglingTest(null)
    }
  }

  function formatDate(d: string | null) {
    if (!d) return '—'
    return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
  }

  // For DATE-ONLY columns (pickup_date etc.) as opposed to full timestamps
  // (created_at). Supabase returns these as plain "YYYY-MM-DD" strings,
  // which `new Date(...)` parses as UTC midnight — formatDate() above then
  // renders that in the viewing browser's own local timezone, silently
  // rolling the date back a day for any admin not on a timezone at/ahead of
  // UTC (2026-08-31 bug report: pickup date shown didn't match what the
  // customer actually selected). Pinning timeZone to 'UTC' fixes it.
  function formatDateOnly(d: string | null) {
    if (!d) return '—'
    return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  }

  // ── Print Leads List ────────────────────────────────────────────
  // Hands the *exact* rows currently on screen — same filter/search/sort/
  // follow-up-filter/showDeleted state as the visible table, not a fresh
  // server query — to a dedicated print view via sessionStorage, then opens
  // it in a new tab. No separate list/database is created; this is purely a
  // presentation snapshot of what the admin is already looking at. Opening
  // sessionStorage.setItem synchronously before window.open (rather than
  // after) keeps this inside the click's user-activation window so popup
  // blockers don't interfere.
  async function openPrintView() {
    let source = leads
    if (serverPaged) {
      // The table only holds one page; the print view must still export every
      // matching row, so pull them (1000 per request, in parallel).
      try {
        const base = '?key=' + adminKey + '&slim=1&limit=1000&sort=' + encodeURIComponent(sort)
          + (debouncedSearch ? '&search=' + encodeURIComponent(debouncedSearch) : '')
          + (sourceFilter !== 'all' ? '&source=' + encodeURIComponent(sourceFilter) : '')
          + (filter !== 'all' ? '&status=' + filter : '')
        const first = await (await fetch('/api/admin/leads' + base + '&page=1', { cache: 'no-store' })).json()
        let all: typeof leads = first.leads ?? []
        const pages = Math.ceil((first.total ?? all.length) / 1000)
        if (pages > 1) {
          const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) =>
            fetch('/api/admin/leads' + base + '&page=' + (i + 2), { cache: 'no-store' }).then(r => r.json()).then(b => (b.leads ?? []) as typeof leads)))
          all = all.concat(...rest)
        }
        source = all
      } catch { alert('Could not load all leads for printing. Please try again.'); return }
    }
    const rows = sortLeads(source, sort).filter(l => matchesFollowupFilter(l, followupParam))
    const filterParts: string[] = []
    if (search.trim())        filterParts.push(`Search: "${search.trim()}"`)
    if (filter !== 'all')     filterParts.push(`Status: ${STATUS_CONFIG[filter]?.label ?? filter}`)
    if (sourceFilter !== 'all') filterParts.push(`Source: ${sourceFilterOptions().find(o => o.value === sourceFilter)?.label ?? SOURCE_LABELS[sourceFilter] ?? sourceFilter}`)
    if (followupParam)        filterParts.push(`Follow-up: ${followupParam.replace(/_/g, ' ')}`)
    if (showDeleted)          filterParts.push('Deleted leads only')
    sessionStorage.setItem('bagdrop_leads_print_data', JSON.stringify({
      generatedAt: new Date().toISOString(),
      filterSummary: filterParts.join('  ·  '),
      rows,
    }))
    window.open('/admin/leads/print', '_blank')
  }

  // ── Export to Excel ─────────────────────────────────────────────
  // Downloads every row matching the CURRENT filter/search/source/sort (e.g. all
  // "Confirmed" inquiries) as an .xlsx file — not just the visible page.
  const [exporting, setExporting] = useState(false)
  async function exportExcel() {
    if (exporting) return
    setExporting(true)
    try {
      let source = leads
      if (serverPaged) {
        const base = '?key=' + adminKey + '&slim=1&limit=1000&sort=' + encodeURIComponent(sort)
          + (debouncedSearch ? '&search=' + encodeURIComponent(debouncedSearch) : '')
          + (sourceFilter !== 'all' ? '&source=' + encodeURIComponent(sourceFilter) : '')
          + (filter !== 'all' ? '&status=' + filter : '')
        const first = await (await fetch('/api/admin/leads' + base + '&page=1', { cache: 'no-store' })).json()
        let all: typeof leads = first.leads ?? []
        const pages = Math.ceil((first.total ?? all.length) / 1000)
        if (pages > 1) {
          const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) =>
            fetch('/api/admin/leads' + base + '&page=' + (i + 2), { cache: 'no-store' }).then(r => r.json()).then(b => (b.leads ?? []) as typeof leads)))
          all = all.concat(...rest)
        }
        source = all
      }
      const rows = sortLeads(source, sort).filter(l => matchesFollowupFilter(l, followupParam))
      if (rows.length === 0) { alert('No inquiries to export for the current filter.'); return }

      const dmy = (iso?: string | null) => {
        if (!iso) return ''
        const d = new Date(iso)
        return isNaN(d.getTime()) ? String(iso) : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })
      }
      const data = rows.map((l, i) => {
        const st = l.effective_status ?? l.status
        return {
          '#': i + 1,
          'Inquiry No': l.lead_number ?? '',
          'Quote No': l.quote_number ?? '',
          'Customer': [l.title, l.name].filter(Boolean).join(' '),
          'Phone': l.phone ?? '',
          'Email': l.email ?? '',
          'Service': l.service_interest ?? l.service_type ?? '',
          'From': l.from_city ?? '',
          'To': l.to_city ?? '',
          'Pickup Date': dmy(l.pickup_date),
          'Pickup Time': l.pickup_time ?? '',
          'Delivery Date': dmy(l.delivery_date),
          'Bags': l.bags_count ?? '',
          'Source': SOURCE_LABELS[l.source] ?? l.source ?? '',
          'Status': BOOKING_STATUS_CONFIG[st]?.label ?? STATUS_CONFIG[st]?.label ?? st,
          'Quote Amount (INR)': l.quote_total ?? '',
          'Pickup Address': l.pickup_address ?? '',
          'Drop Address': l.drop_address ?? '',
          'Flight / PNR': [l.flight_number, l.pnr].filter(Boolean).join(' / '),
          'Created On': dmy(l.created_at),
        }
      })
      const XLSX = await import('xlsx')
      const ws = XLSX.utils.json_to_sheet(data)
      ws['!cols'] = Object.keys(data[0]).map(k => ({ wch: Math.min(40, Math.max(k.length + 2, ...data.map(r => String((r as Record<string, unknown>)[k] ?? '').length + 2))) }))
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'Inquiries')
      const label = filter !== 'all' ? (STATUS_CONFIG[filter]?.label ?? filter) : 'All'
      const stamp = new Date().toISOString().slice(0, 10)
      XLSX.writeFile(wb, `Bagdrop_${label.replace(/\s+/g, '_')}_Inquiries_${stamp}.xlsx`)
    } catch {
      alert('Could not export inquiries. Please try again.')
    } finally {
      setExporting(false)
    }
  }

  // ── Print single Inquiry/Booking record ─────────────────────────
  // Same pattern as openPrintView() above (sessionStorage hand-off to a
  // dedicated print route, opened in a new tab) but for exactly ONE row —
  // the record the admin clicked Print on in the Actions column, not the
  // whole table. Hands the full lead object already in memory (the exact
  // same data rendered in this table row) straight through, so there's no
  // extra fetch, no risk of drifting from what's on screen, and nothing
  // new is created — works identically for website-sourced and manually
  // created inquiries since both are plain rows in the same `leads` table.
  // See app/(admin)/admin/leads/[id]/print/page.tsx for the render side.
  function openLeadPrintView(l: Lead) {
    sessionStorage.setItem('bagdrop_lead_print_data', JSON.stringify({
      generatedAt: new Date().toISOString(),
      lead: l,
    }))
    window.open(`/admin/leads/${l.id}/print`, '_blank')
  }

  // ── Send Quote via Email / WhatsApp — directly from the Leads table ──
  // Reuses the EXACT same endpoints/behavior as the "Send Quote Email →"
  // and "Send Quote via WhatsApp" buttons already on the full quote page
  // (app/(admin)/admin/quotes/view/[lead_id]/page.tsx's doSendQuote /
  // doSendQuoteWhatsApp) — same PATCH payload to
  // /api/admin/bookings/[id] (which server-side attaches the freshly
  // generated Quote PDF and sends via Resend — see send_quote_email in
  // app/api/admin/bookings/[id]/route.ts) and the same
  // /api/admin/leads/[id]/quote-pdf → WhatsApp Web compose-link flow. No
  // new quote/record is created and no status logic changes — this just
  // calls the existing side effects without navigating off the Leads page.
  const [sendingEmail, setSendingEmail]         = useState<string | null>(null)
  const [sendingWhatsApp, setSendingWhatsApp]   = useState<string | null>(null)
  const [justSent, setJustSent] = useState<{ id: string; channel: 'email' | 'whatsapp' } | null>(null)

  function flashSent(id: string, channel: 'email' | 'whatsapp') {
    setJustSent({ id, channel })
    setTimeout(() => setJustSent(prev => (prev?.id === id && prev.channel === channel ? null : prev)), 3000)
  }

  async function sendQuoteEmailFromTable(l: Lead) {
    if (!l.booking_id || !adminKey || sendingEmail) return
    setSendingEmail(l.id)
    try {
      const res = await fetch(`/api/admin/bookings/${l.booking_id}?key=${encodeURIComponent(adminKey)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'quote_sent', send_quote_email: true }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        alert('Could not send quote email: ' + (err.error ?? 'Unknown error'))
        return
      }
      const dEmail = await res.json().catch(() => ({}))
      if (dEmail.whatsapp && dEmail.whatsapp.attempted && !dEmail.whatsapp.success) {
        alert('Quote email sent, but the WhatsApp message FAILED:\n\n' + (dEmail.whatsapp.error ?? 'Unknown error') + '\n\nClick Send again to retry.')
      }
      flashSent(l.id, 'email')
      fetchLeads()
    } catch (e) {
      alert('Could not send quote email: ' + (e instanceof Error ? e.message : 'Network error'))
    } finally {
      setSendingEmail(null)
    }
  }

  async function sendQuoteWhatsAppFromTable(l: Lead) {
    if (!l.booking_id || !adminKey || sendingWhatsApp) return
    setSendingWhatsApp(l.id)
    try {
      // Always regenerates fresh off the lead's CURRENT saved quote (same
      // route the full quote page uses) — never attaches a stale PDF.
      let pdfUrl: string
      try {
        const r = await fetch(`/api/admin/leads/${l.id}/quote-pdf?key=${encodeURIComponent(adminKey)}`, {
          method: 'POST',
          headers: { 'x-admin-key': adminKey },
        })
        const d = await r.json().catch(() => ({}))
        if (!r.ok || !d.url) throw new Error(d.error ?? 'no url returned')
        pdfUrl = d.url
      } catch {
        alert('Unable to attach Quote PDF. Please try again.')
        return
      }

      const name  = formatCustomerName(l.title, l.name) || l.name || 'Customer'
      const qnum  = l.quote_number ?? l.zoho_estimate_number ?? ''
      const from  = l.from_city ?? ''
      const to    = l.to_city ?? ''
      const bags  = l.bags_count ?? 1
      const total = l.quote_total ?? 0
      const fmt   = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN')
      const phoneDigits = (l.phone ?? '').replace(/\D/g, '')
      const e164  = waDigits(l.phone) || phoneDigits
      // Wording = the approved quote_sent_v2 template (+ PDF link line).
      const msg = buildQuoteSentText({ name, quoteNo: qnum, from, to, bags, total: Number(total), pdfUrl })

      // Mark as sent (same status bump doSendQuoteWhatsApp performs), then
      // open WhatsApp Web with the message pre-filled.
      const res = await fetch(`/api/admin/bookings/${l.booking_id}?key=${encodeURIComponent(adminKey)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'quote_sent' }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        alert('Quote PDF was generated, but the status update failed: ' + (err.error ?? 'Unknown error'))
      } else {
        const dWa = await res.json().catch(() => ({}))
        if (dWa.whatsapp && dWa.whatsapp.attempted && !dWa.whatsapp.success) {
          alert('The automatic WhatsApp quote message FAILED:\n\n' + (dWa.whatsapp.error ?? 'Unknown error') + '\n\nThe WhatsApp Web window will still open so you can send it manually.')
        }
      }
      window.open(`https://web.whatsapp.com/send?phone=${e164}&text=${encodeURIComponent(msg)}`, '_blank')
      flashSent(l.id, 'whatsapp')
      fetchLeads()
    } finally {
      setSendingWhatsApp(null)
    }
  }

  // Return-quote actions for the separate "-R" row (act on the return leg only).
  async function sendReturnQuoteWhatsAppFromTable(l: Lead) {
    if (!adminKey || sendingWhatsApp) return
    setSendingWhatsApp(l.id + ':R')
    try {
      let pdfUrl: string
      try {
        const r = await fetch(`/api/admin/leads/${l.id}/quote-pdf?leg=return`, { method: 'POST', headers: { 'x-admin-key': adminKey } })
        const d = await r.json().catch(() => ({}))
        if (!r.ok || !d.url) throw new Error(d.error ?? 'no url returned')
        pdfUrl = d.url
      } catch { alert('Unable to attach Return Quote PDF. Please try again.'); return }
      const name = formatCustomerName(l.title, l.name) || l.name || 'Customer'
      const fmt  = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN')
      const e164 = waDigits(l.phone) || (l.phone ?? '').replace(/\D/g, '')
      const msg = [
        `Hi ${name}! 👋`, '',
        `Your Bagdrop RETURN journey quote is ready. Here's the summary:`, '',
        `👤 Customer Name: ${name}`,
        `📋 Quote No: ${l.return_quote_number ?? ''}`,
        `🗺️ Route: ${l.return_from_city ?? l.to_city ?? ''} → ${l.return_to_city ?? l.from_city ?? ''}`,
        `🧳 No. of Bags: ${l.return_bags_count ?? l.bags_count ?? 1}`,
        `💰 Total Amount: ${fmt(Number(l.return_quote_total ?? 0))}`, '',
        `📄 Download your return quote PDF:`, pdfUrl, '',
        'To confirm this return journey, simply reply to this message or call/WhatsApp us anytime.', '',
        '— Team Bagdrop',
      ].join('\n')
      const res = await fetch(`/api/admin/leads/${l.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({ return_quote_status: 'sent', return_quote_sent_at: new Date().toISOString() }),
      })
      if (!res.ok) { alert('Return quote PDF created, but the status update failed.') }
      window.open(`https://web.whatsapp.com/send?phone=${e164}&text=${encodeURIComponent(msg)}`, '_blank')
      fetchLeads()
    } finally { setSendingWhatsApp(null) }
  }

  async function sendReturnQuoteEmailFromTable(l: Lead) {
    if (!adminKey || sendingEmail) return
    if (!l.email) { alert('This customer has no email address on the inquiry.'); return }
    setSendingEmail(l.id + ':R')
    try {
      const res = await fetch(`/api/admin/leads/${l.id}/send-return-quote-email`, { method: 'POST', headers: { 'x-admin-key': adminKey } })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) { alert('Could not send return quote email: ' + (d.error ?? 'Unknown error')); return }
      flashSent(l.id + ':R', 'email')
      fetchLeads()
    } finally { setSendingEmail(null) }
  }

  async function removeReturnQuote(l: Lead) {
    if (!adminKey || deleting) return
    if (!confirm(`Delete return quote ${l.return_quote_number}? The onward quote stays.`)) return
    setDeleting(l.id + ':R')
    try {
      if (l.return_booking_id) {
        await fetch(`/api/admin/bookings/${l.return_booking_id}?key=${encodeURIComponent(adminKey)}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'cancelled', reason: 'Return quote removed' }),
        }).catch(() => {})
      }
      const res = await fetch(`/api/admin/leads/${l.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({
          return_quote_number: null, return_quote_line_items: null, return_quote_total: null,
          return_quote_subtotal: null, return_quote_tax: null, return_quote_date: null,
          return_from_city: null, return_to_city: null, return_bags_count: null,
          return_discount_amt: null, return_discount_pct: null, return_quote_notes: null,
          return_pickup_address: null, return_pickup_date: null,
          return_delivery_date: null, return_delivery_time: null,
          return_quote_status: null, return_quote_sent_at: null, return_quote_accepted_at: null,
          return_quote_rejected_at: null, return_rejection_reason: null, return_rejection_comment: null,
          return_booking_id: null,
        }),
      })
      if (!res.ok) { const j = await res.json().catch(() => ({})); alert(j.error ?? 'Failed to delete return quote'); return }
      fetchLeads()
    } finally { setDeleting(null) }
  }

  if (!authed) return null

  // ── Pagination derived values — same shape as the Dashboard table's
  // own sortedBookings/pagedBookings/showingFrom/showingTo (app/(admin)/
  // admin/page.tsx). visibleLeads is the exact same filtered+sorted set
  // the table already computed inline before this change; openPrintView()
  // above deliberately keeps its own separate copy of this same
  // computation so printing still exports every matching row, not just
  // whatever page is currently on screen.
  // Instant search: while the server search for the typed text is still pending (debounce + request),
  // narrow the already-loaded list in the browser so results appear on the first keystroke. Once the
  // server result arrives it replaces the list and no local narrowing is applied.
  const pendingQ = search.trim().toLowerCase()
  // In server-paged mode `leads` is just the current page, so never narrow it locally.
  const serverPending = !serverPaged && pendingQ !== '' && (pendingQ !== debouncedSearch.toLowerCase() || loadingAll)
  const localNarrowed = serverPending
    ? leads.filter(l => {
        const hay = Object.values(l as unknown as Record<string, unknown>)
          .filter(v => typeof v === 'string' || typeof v === 'number').join(' ').toLowerCase()
        return pendingQ.split(/\s+/).every(t => hay.includes(t))
      })
    : leads
  // Server-paged: rows arrive already sorted and sliced; otherwise sort/filter/slice here.
  const visibleLeads  = serverPaged ? leads : sortLeads(localNarrowed, sort).filter(l => matchesFollowupFilter(l, followupParam))
  const listTotal     = serverPaged ? totalCount : visibleLeads.length
  const totalPages    = Math.max(1, Math.ceil(listTotal / pageSize))
  const pagedLeads    = serverPaged ? visibleLeads : visibleLeads.slice((page - 1) * pageSize, page * pageSize)
  const showingFrom   = listTotal === 0 ? 0 : (page - 1) * pageSize + 1
  const showingTo     = serverPaged ? Math.min((page - 1) * pageSize + visibleLeads.length, listTotal) : Math.min(page * pageSize, listTotal)

  return (
    <>
      {modal.open && (
        <LeadModal
          lead={modal.lead}
          adminKey={adminKey}
          onClose={() => setModal({ open: false, lead: null })}
          onSaved={() => { setModal({ open: false, lead: null }); fetchLeads() }}
        />
      )}

      {/* Communication Log viewer — see logLead state comment. Read-only:
          every email/WhatsApp send attempt for this lead (acknowledgment,
          quote-sent, etc.), including the exact failure reason for
          anything that didn't go out. */}
      {logLead && (
        <div onClick={() => setLogLead(null)} className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div onClick={e => e.stopPropagation()} className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl max-h-[85vh] overflow-y-auto">
            <div className="mb-1 flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-900">Communication Log</h3>
              <button onClick={() => setLogLead(null)} className="text-gray-400 hover:text-gray-600"><X className="h-4 w-4" /></button>
            </div>
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-xs text-gray-500">
                {logLead.lead_number ?? logLead.id.slice(0, 8)} — {logLead.name}
              </p>
              {logLead.phone && (
                <button
                  onClick={resendAcknowledgment}
                  disabled={resending}
                  title={`Resend the WhatsApp acknowledgment to ${logLead.phone}`}
                  className="shrink-0 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1 text-xs font-semibold text-orange-700 hover:bg-orange-100 disabled:opacity-50 transition-colors">
                  {resending ? 'Sending…' : 'Resend Acknowledgment'}
                </button>
              )}
            </div>

            {!logLead.communication_log || logLead.communication_log.length === 0 ? (
              <p className="py-6 text-center text-sm text-gray-400">No communication logged yet for this lead.</p>
            ) : (
              <div className="rounded-lg border border-gray-200 divide-y divide-gray-100 overflow-hidden">
                {logLead.communication_log.map((entry, i) => {
                  const statusStyle =
                    entry.status === 'sent'    ? { color: '#16a34a', bg: '#f0fdf4', label: 'Sent' } :
                    entry.status === 'failed'  ? { color: '#dc2626', bg: '#fef2f2', label: 'Failed' } :
                                                  { color: '#6b7280', bg: '#f9fafb', label: 'Skipped' }
                  const channelLabel = entry.channel === 'whatsapp' ? 'WhatsApp' : entry.channel === 'email' ? 'Email' : entry.channel
                  return (
                    <div key={i} className="flex flex-col gap-1 px-3 py-2.5 text-xs">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-semibold text-gray-700 whitespace-nowrap">
                            {entry.type ? `${entry.type} — ` : ''}{channelLabel}
                          </span>
                          <span className="text-gray-400">·</span>
                          <span className="text-gray-500 truncate">
                            {new Date(entry.timestamp).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <span style={{ color: statusStyle.color, background: statusStyle.bg }}
                          className="shrink-0 rounded-full px-2 py-0.5 font-semibold whitespace-nowrap">
                          {statusStyle.label}
                        </span>
                      </div>
                      {entry.detail && (
                        <p className={entry.status === 'failed' ? 'text-red-500 break-words' : 'text-gray-400 break-words'}>
                          {entry.detail}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Delete Confirmation Modal ── */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setDeleteConfirm(null)} />
          <div className="relative z-10 w-full max-w-sm rounded-2xl border border-red-100 bg-white shadow-2xl">
            <div className="p-6">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-100">
                <Trash2 className="h-6 w-6 text-red-600" />
              </div>
              <h3 className="mb-1 text-base font-bold text-gray-900">Delete Lead?</h3>
              <p className="text-sm text-gray-500 mb-1">
                <strong>{deleteConfirm.name}</strong> · {deleteConfirm.lead_number}
              </p>
              <p className="text-xs text-gray-400 mb-5">
                The lead will be soft-deleted and can be recovered from the Deleted Leads view. The linked booking will be cancelled.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setDeleteConfirm(null)}
                  className="flex-1 rounded-lg border border-gray-200 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-50 transition-colors">
                  Cancel
                </button>
                <button
                  onClick={() => confirmDelete(deleteConfirm)}
                  disabled={deleting === deleteConfirm.id}
                  className="flex-1 rounded-lg bg-red-600 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50 transition-colors">
                  {deleting === deleteConfirm.id ? 'Deleting…' : 'Yes, Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="border-b border-[#E5EAF0] bg-white px-6 pb-4 pt-5">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-orange-600">Workflow · Lead</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#172334]">Quote Management</h1>
            <p className="mt-1 text-sm text-[#758195]">Capture prospects — send a quote to convert to a booking</p>
          </div>
          {/* Booking Type entry point (spec: "Add Booking Type... to the
              existing Create Inquiry/Create Quote form"). Deliberately a
              second button here rather than a change inside the New Quote
              form itself (app/(admin)/admin/quotes/new/page.tsx) — that
              form's entire structure (single customer, single quote) isn't
              a fit for a 50-150 bag group, and this page is the same
              "Create Quote" entry point admins already use, so Individual
              vs Group is decided right here before either flow starts. */}
          <div className="flex gap-2">
            <button onClick={() => router.push('/admin/quotes/new')}
              className={adminButtonClass('primary')}>
              <Plus className="h-4 w-4" /> New Quote
            </button>
            <button onClick={() => router.push('/admin/group-bookings/new')}
              title="Wedding, event, corporate, family, or other large group booking"
              className={adminButtonClass('secondary')}>
              <Plus className="h-4 w-4" /> New Group Booking
            </button>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-[1800px] px-4 py-6 sm:px-6">
        {loadError && (
          <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
            <span>{loadError}</span>
            <button onClick={() => fetchLeads()} className="rounded-md bg-red-600 px-3 py-1 text-xs font-semibold text-white hover:bg-red-700">Retry</button>
          </div>
        )}
        {/* Filters + sort */}
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input type="text" placeholder="Search name, phone, email, inquiry / booking / quote ID, route…"
              value={search} onChange={e => setSearch(e.target.value)}
              className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-4 text-sm text-gray-700 shadow-sm placeholder:text-gray-400 focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-400" />
          </div>
          <label className="flex items-center gap-2 whitespace-nowrap text-sm text-gray-600">
            <input type="checkbox" checked={showTestLeads} onChange={e => setShowTestLeads(e.target.checked)} /> Show test inquiries
          </label>
          <div className="relative">
            <select value={filter} onChange={e => setFilter(e.target.value)}
              className="appearance-none rounded-lg border border-gray-200 bg-white py-2 pl-3 pr-8 text-sm font-medium text-gray-700 shadow-sm focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-400">
              <option value="all">All statuses</option>
              {Object.entries(STATUS_CONFIG).map(([v, c]) => <option key={v} value={v}>{c.label}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          </div>
          <div className="relative">
            <select value={sourceFilter} onChange={e => setSourceFilter(e.target.value)}
              className="appearance-none rounded-lg border border-gray-200 bg-white py-2 pl-3 pr-8 text-sm font-medium text-gray-700 shadow-sm focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-400">
              <option value="all">All sources</option>
              {sourceFilterOptions().map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          </div>
          <div className="relative">
            <ArrowUpDown className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
            <select value={sort} onChange={e => handleSortChange(e.target.value)}
              className="appearance-none rounded-lg border border-gray-200 bg-white py-2 pl-8 pr-8 text-sm font-medium text-gray-700 shadow-sm focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-400">
              {LEAD_SORT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          </div>
          <button onClick={() => fetchLeads()}
            className={adminButtonClass('secondary', 'sm')}>
            <RefreshCw className={`h-3.5 w-3.5 ${loadingAll ? 'animate-spin' : ''}`} /> {loadingAll ? 'Updating…' : 'Refresh'}
          </button>
          <button onClick={openPrintView} disabled={leads.length === 0}
            title="Print the current Leads list (respects filters/search/sort above)"
            className={adminButtonClass('secondary', 'sm')}>
            <Printer className="h-3.5 w-3.5" /> Print
          </button>
          <button onClick={exportExcel} disabled={exporting || (leads.length === 0 && !serverPaged)}
            title="Download the current list (respects filters/search/sort above) as an Excel file"
            className={adminButtonClass('secondary', 'sm')}>
            {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Excel
          </button>
          <button
            onClick={() => setShowDeleted(v => !v)}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors shadow-sm ${
              showDeleted
                ? 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100'
                : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
            }`}>
            <Trash2 className="h-3.5 w-3.5" />
            {showDeleted ? 'Back to Active Leads' : 'Deleted / Restore'}
          </button>
        </div>
        {showDeleted && (
          <div className="mb-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
            <Trash2 className="h-4 w-4 shrink-0" />
            Showing soft-deleted leads. Click <strong>&nbsp;↩ Restore&nbsp;</strong> to recover a lead.
          </div>
        )}

        {/* Sales Follow-up filter banner — set via Dashboard "Sales
            Follow-up" cards (?followup=...). Purely a client-side filter,
            see matchesFollowupFilter() above. */}
        {followupParam && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-purple-200 bg-purple-50 px-4 py-2.5 text-sm text-purple-700">
            <span>Showing leads filtered by Sales Follow-up: <strong>{followupParam.replace(/_/g, ' ')}</strong></span>
            <Link href="/admin/leads" className="font-semibold text-purple-600 hover:text-purple-800">Clear filter ✕</Link>
          </div>
        )}

        {/* Table */}
        <div className="overflow-hidden rounded-2xl border border-[#E5EAF0] bg-white shadow-[0_1px_2px_rgba(23,35,52,0.04)]">
          {loading ? (
            <div className="flex items-center justify-center py-24">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-orange-500 border-t-transparent" />
            </div>
          ) : leads.length === 0 ? (
            <div className="py-24 text-center">
              <p className="text-sm text-gray-400">No quotes found</p>
              <button onClick={() => setModal({ open: true, lead: null })}
                className="mt-3 rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600 transition-colors">
                Add First Quote
              </button>
            </div>
          ) : (
            <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-100">
                <thead className="bg-[#F5F7FA]">
                  <tr>
                    {['Quote #', 'Customer', 'Service', 'Route', 'Pickup Date', 'Bags', 'Source', 'Status', 'Quote Amount', 'Booking / Estimate', 'Date', 'Actions'].map(h => (
                      <th key={h} className="whitespace-nowrap px-3 py-2.5 text-left text-xs font-bold uppercase tracking-wide text-[#172334]">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {pagedLeads.map(l => (
                    <Fragment key={l.id}>
                    <tr id={`lead-row-${l.id}`} className={`transition-colors duration-700 ${
                      highlightId === l.id ? 'bg-orange-50 ring-2 ring-inset ring-orange-400' : 'hover:bg-gray-50'
                    }`}>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span className="font-mono text-xs font-bold text-[#758195]">{l.lead_number ?? '—'}</span>
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="text-sm font-semibold text-gray-900">{formatCustomerName(l.title, l.name) || l.name}</p>
                        <div className="flex items-center gap-1 text-xs text-gray-400">
                          <Phone className="h-3 w-3" />{l.phone}
                        </div>
                        {/* Small standalone "Confirmed" tag under the name.
                            2026-08-25 fix — this used to test
                            "BOOKING_STATUS_CONFIG[effective_status] exists"
                            as a proxy for "reached Confirmed-or-later", which
                            broke the moment effective_status started ALSO
                            surfacing early statuses like quote_created/
                            quote_sent for any quoted lead (same-day fix,
                            see app/api/admin/leads/route.ts) — since
                            BOOKING_STATUS_CONFIG has an entry for every
                            pipeline status, not just Confirmed+, this tag
                            started showing for every quoted lead regardless
                            of payment (founder-reported: "all inquiries are
                            showing the Confirmed badge, even when payment
                            has not been completed"). Now reads the explicit
                            is_confirmed flag from that same route instead —
                            true only from Payment Received/Approved onward,
                            exactly matching the Dashboard's "Total Confirmed
                            Bookings" definition, never for quote_created/
                            quote_sent/accepted/payment_pending/partially
                            paid. */}
                        {/* 2026-10-15 — dropped the `l.status !== 'converted'` test: a lead whose
                            own status is 'converted' but whose booking is paid/confirmed
                            (e.g. Indemnity Bond Sent, BDL-2026-0267) lost its Confirmed tag.
                            Only a truly completed booking hides it. */}
                        {l.is_confirmed && (l.effective_status ?? l.status) !== 'completed' ? (
                          <p className="mt-0.5 text-[11px] font-semibold" style={{ color: '#ff6300' }}>Confirmed</p>
                        ) : null}
                        {l.is_test ? (
                          <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-purple-100 px-2 py-0.5 text-[11px] font-semibold text-purple-700">
                            <FlaskConical className="h-2.5 w-2.5" /> Test Mode
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5 text-sm text-gray-600">
                        {l.service_interest ?? l.service_type ?? '—'}
                      </td>
                      <td className="px-3 py-2.5 text-sm text-gray-600">
                        {l.from_city && l.to_city ? `${l.from_city} → ${l.to_city}` : '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-xs text-gray-500">{formatDateOnly(l.pickup_date)}</td>
                      <td className="px-3 py-2.5 text-center text-sm font-medium text-gray-700">{l.bags_count ?? '—'}</td>
                      <td className="px-3 py-2.5">
                        {l.source ? (
                          <span className={`inline-flex rounded-lg px-2.5 py-1 text-xs font-medium ${
                            l.source === 'skybird' ? 'bg-sky-100 text-sky-700' : 'bg-gray-100 text-gray-600'
                          }`}>
                            {SOURCE_LABELS[l.source] ?? l.source}
                          </span>
                        ) : (
                          <span className="text-xs text-gray-400">—</span>
                        )}
                        {l.partner_name && (
                          <div className="mt-1 text-[11px] text-gray-400">{l.partner_name}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {(() => {
                          const displayStatus = l.effective_status ?? l.status
                          // effective_status is a real bookings.status value
                          // (e.g. 'invoice_sent') once a lead is Confirmed —
                          // check that table first, falling back to the
                          // lead-funnel STATUS_CONFIG for everything else.
                          const cfg = BOOKING_STATUS_CONFIG[displayStatus] ?? STATUS_CONFIG[displayStatus]
                            ?? { label: displayStatus, color: '#6b7280', bg: '#f3f4f6' }
                          return (
                            <span style={{ color: cfg.color, background: cfg.bg }}
                              className="inline-flex rounded-lg px-2.5 py-1 text-xs font-semibold">
                              {cfg.label}
                            </span>
                          )
                        })()}
                      </td>
                      <td className="px-3 py-2.5 text-sm font-semibold text-gray-900">
                        {l.quote_total != null ? (
                          '₹' + Math.round(Number(l.quote_total)).toLocaleString('en-IN')
                        ) : l.estimate_status === 'generated' && l.estimate_total != null ? (
                          // Auto Estimate Quote — deliberately NOT styled like
                          // a real Quote Amount (different color, explicit
                          // "ESTIMATE" badge + tooltip) so Admin can never
                          // mistake this for a final quotation at a glance.
                          // See lib/estimate-quote.ts.
                          <span
                            className="inline-flex items-center gap-1.5 font-normal"
                            title={l.estimate_is_unknown_route
                              ? 'Unknown Route — default ₹10,000/2-bag starting estimate. Admin review required before sending the final quotation.'
                              : 'Auto-calculated estimate from Route/Pricing Master — not a final quotation. Final price may vary based on exact pickup/drop addresses.'}
                          >
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700">
                              Estimate
                            </span>
                            {l.estimate_is_unknown_route && (
                              <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-700">
                                Unknown Route
                              </span>
                            )}
                            <span className="text-amber-700">
                              ₹{Math.round(Number(l.estimate_total)).toLocaleString('en-IN')}
                            </span>
                          </span>
                        ) : (
                          <span className="text-gray-400 font-normal">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-col gap-1">
                          {l.booking_id ? (
                            <>
                            <Link href={`/admin?highlight=${l.booking_id}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-green-100 bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700 hover:border-green-300 transition-colors">
                              <ExternalLink className="h-3 w-3" /> View Booking
                            </Link>
                            {/* Field team: assign pickup / delivery staff and see their progress.
                                Same data as the staff phone app, confirmed bookings only. */}
                            {!showDeleted && OPERATIONAL_STATUSES.includes(l.effective_status ?? l.status) && (
                              <FieldTeamCell adminKey={adminKey} bookingId={l.booking_id} isTest={!!l.is_test} />
                            )}
                            </>
                          ) : (
                            <button
                              onClick={async () => {
                                const res = await fetch('/api/admin/repair/create-booking-for-lead', {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
                                  body: JSON.stringify({ lead_id: l.id }),
                                })
                                if (res.ok) {
                                  const data = await res.json().catch(() => ({}))
                                  await fetchLeads()
                                  if (data?.booking?.id) {
                                    router.push(`/admin?highlight=${data.booking.id}`)
                                  }
                                } else {
                                  const err = await res.json().catch(() => ({}))
                                  alert('Could not link booking: ' + (err.error ?? 'Unknown error'))
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-green-100 bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700 hover:border-green-300 transition-colors">
                              <ExternalLink className="h-3 w-3" /> View Booking
                            </button>
                          )}
                          {l.zoho_estimate_number ? (
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center gap-1">
                              <Link href={`/admin/quotes/view/${l.id}`} onMouseEnter={() => prefetchQuote(l.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-blue-100 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:border-blue-300 transition-colors">
                                <ExternalLink className="h-3 w-3" />
                                {l.zoho_estimate_number}
                              </Link>
                              <button type="button" title="Download quote PDF" onClick={() => downloadQuotePdf(l.id, 'onward')}
                                disabled={!!dlId}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-blue-100 bg-white text-blue-700 hover:bg-blue-50 disabled:opacity-50">
                                {dlId === l.id + ':onward' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                              </button>
                              </div>
                              {/* Automatic Quote Generation (Founder spec, 2026-10-03) —
                                  this quote was auto-generated from the ₹10,000/2-bag
                                  unknown-route fallback (no Route/Pricing Master match
                                  at inquiry time), not a real priced route. Everything
                                  else about this row (the blue QT- badge, View Booking)
                                  looks exactly like a manually created quote, per
                                  Founder request — this is just a small extra nudge to
                                  check the price before sending it. */}
                              {l.quote_needs_review && (
                                <span
                                  title="Auto-generated from the ₹10,000/2-bag unknown-route starting estimate — check/correct the price before sending."
                                  className="inline-flex items-center gap-1 rounded-full bg-red-50 border border-red-200 px-2 py-0.5 text-[10px] font-bold text-red-600">
                                  <AlertTriangle className="h-2.5 w-2.5" /> Review Price
                                </span>
                              )}
                              {(l.quote_discount_amt ?? 0) > 0 && (
                                <span className="inline-flex items-center rounded-full bg-red-50 border border-red-100 px-2 py-0.5 text-[10px] font-bold text-red-600">
                                  {l.quote_discount_pct
                                    ? `−${l.quote_discount_pct}%`
                                    : `−₹${Number(l.quote_discount_amt).toLocaleString('en-IN')}`
                                  } discount
                                </span>
                              )}
                              {/* FOC (Free of Charge) badge — Founder spec 2026-09-08:
                                  "Show a small badge/label FOC in the Leads/Quotes
                                  table so Admin can easily identify complimentary
                                  bookings." */}
                              {l.billing_type === 'foc' && (
                                <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                                  FOC
                                </span>
                              )}

                              {/* Return Quote button intentionally REMOVED from this
                                  table (2026-08-31, founder request: "remove return
                                  quote from lead tab... keep return quote only inside
                                  of quote"). The capability itself is untouched —
                                  still fully reachable from inside the quote itself
                                  (app/(admin)/admin/quotes/view/[lead_id]/page.tsx's
                                  "Add Return Quote" CTA card, shown once a lead has a
                                  primary quote and no return quote yet), just no
                                  longer duplicated as a second entry point here. Click
                                  the quote number above (e.g. QT-2026-0137) to reach
                                  it. l.return_quote_number itself is still read
                                  elsewhere (effective_status, etc.) — only this row's
                                  button was removed. */}
                              {/* Pending/Received payment toggle removed from this
                                  table per request — payment status is now only
                                  managed through the Booking Workflow / payment
                                  verification flow, not as an inline Leads action.
                                  l.payment_status itself is untouched. */}

                              {/* Follow Up — same manual WhatsApp/email nudge as the
                                  Booking Workflow page (see FollowUpPanel), shown once
                                  this lead actually has a quote and hasn't reached
                                  Confirmed yet. The Leads table has no per-row
                                  visibility into the linked booking's exact
                                  quote_created vs quote_sent status (that map is only
                                  built server-side for Confirmed-or-later bookings —
                                  see app/api/admin/leads/route.ts's
                                  bookingStatusMap), so "has a quote, not yet
                                  Confirmed" is the closest equivalent available here.
                                  Requires booking_id since customer_follow_ups.
                                  booking_id is NOT NULL. */}
                              {!showDeleted && l.booking_id &&
                                !BOOKING_STATUS_CONFIG[l.effective_status ?? l.status] && (
                                <FollowUpPanel
                                  compact
                                  adminKey={adminKey}
                                  target={{
                                    bookingId: l.booking_id,
                                    refLabel: l.lead_number ?? l.zoho_estimate_number,
                                    title: l.title,
                                    name: l.name,
                                    phone: l.phone || null,
                                    email: l.email || null,
                                    pickupLocation: l.pickup_address || l.from_city,
                                    deliveryLocation: l.drop_address || l.to_city,
                                  }}
                                />
                              )}
                            </div>
                          ) : (
                            <Link href={`/admin/quotes/new?lead_id=${l.id}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-orange-100 bg-orange-50 px-2.5 py-1 text-xs font-semibold text-orange-600 hover:border-orange-300 transition-colors">
                              <ExternalLink className="h-3 w-3" /> Generate Quote
                            </Link>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-xs text-gray-400">{formatDate(l.created_at)}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          {showDeleted ? (
                            <>
                              <button
                                onClick={() => restoreLead(l.id)}
                                disabled={deleting === l.id}
                                className="rounded-lg border border-green-200 bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700 hover:bg-green-100 transition-colors disabled:opacity-40">
                                {deleting === l.id ? 'Restoring…' : '↩ Restore'}
                              </button>
                              {/* Print still available for a soft-deleted lead — a
                                  record's own printable detail isn't a "restore"
                                  action, and staff may still need a copy for their
                                  files. See openLeadPrintView() above. */}
                              <button onClick={() => openLeadPrintView(l)}
                                title="Print Inquiry"
                                className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-100 hover:text-orange-600 transition-colors">
                                <Printer className="h-3.5 w-3.5" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button onClick={() => router.push(`/admin/quotes/new?lead_id=${l.id}&edit=true`)}
                                title="Edit"
                                className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-100 hover:text-orange-600 transition-colors">
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              {/* Test Mode toggle — see toggleTestMode() above. Reachable
                                  for every lead regardless of quote status, unlike the
                                  quote-view page's own toggle. */}
                              <button
                                onClick={() => toggleTestMode(l)}
                                disabled={togglingTest === l.id}
                                title={l.is_test ? 'Test Mode is ON — click to turn off' : 'Mark as Test Mode — no real messages will be sent'}
                                className={`rounded-lg border p-1.5 transition-colors disabled:opacity-40 ${
                                  l.is_test
                                    ? 'border-purple-200 bg-purple-50 text-purple-600 hover:bg-purple-100'
                                    : 'border-gray-200 text-gray-500 hover:bg-gray-100 hover:text-purple-600'
                                }`}>
                                {togglingTest === l.id
                                  ? <span className="block h-3.5 w-3.5 animate-spin rounded-full border-2 border-purple-400 border-t-transparent" />
                                  : <FlaskConical className="h-3.5 w-3.5" />}
                              </button>
                              {/* Send Quote via Email / WhatsApp — only once a quote actually
                                  exists for this lead (zoho_estimate_number set) and it has a
                                  linked booking (both endpoints below key off booking_id). Sends
                                  the existing, already-generated quote — no new quote/record is
                                  created. See sendQuoteEmailFromTable/sendQuoteWhatsAppFromTable
                                  above for the exact reused endpoints. */}
                              {l.zoho_estimate_number && l.booking_id && (
                                <>
                                  <button
                                    onClick={() => sendQuoteEmailFromTable(l)}
                                    disabled={sendingEmail === l.id}
                                    title="Send Quote via Email"
                                    className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-100 hover:text-blue-600 transition-colors disabled:opacity-40">
                                    {sendingEmail === l.id
                                      ? <span className="block h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-400 border-t-transparent" />
                                      : justSent?.id === l.id && justSent.channel === 'email'
                                        ? <CheckCircle className="h-3.5 w-3.5 text-green-600" />
                                        : <Mail className="h-3.5 w-3.5" />}
                                  </button>
                                  <button
                                    onClick={() => sendQuoteWhatsAppFromTable(l)}
                                    disabled={sendingWhatsApp === l.id}
                                    title="Send Quote via WhatsApp"
                                    className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-100 hover:text-green-600 transition-colors disabled:opacity-40">
                                    {sendingWhatsApp === l.id
                                      ? <span className="block h-3.5 w-3.5 animate-spin rounded-full border-2 border-green-400 border-t-transparent" />
                                      : justSent?.id === l.id && justSent.channel === 'whatsapp'
                                        ? <CheckCircle className="h-3.5 w-3.5 text-green-600" />
                                        : <MessageCircle className="h-3.5 w-3.5" />}
                                  </button>
                                </>
                              )}
                              {/* Communication Log — see logLead state comment above.
                                  Read-only: shows every acknowledgment/notification send
                                  attempt (email + WhatsApp) for this lead, with the exact
                                  error text for anything that failed. */}
                              <button onClick={() => setLogLead(l)}
                                title="Communication Log"
                                className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-100 hover:text-blue-600 transition-colors">
                                <History className="h-3.5 w-3.5" />
                              </button>
                              <button onClick={() => setDeleteConfirm(l)} disabled={deleting === l.id}
                                title="Delete"
                                className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-red-50 hover:text-red-500 hover:border-red-200 transition-colors disabled:opacity-40">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                              {/* Print this single inquiry/booking record — opens a
                                  dedicated A4 print view in a new tab (see
                                  openLeadPrintView() above and
                                  app/(admin)/admin/leads/[id]/print/page.tsx). Purely
                                  additive: doesn't touch any action already here. */}
                              <button onClick={() => openLeadPrintView(l)}
                                title="Print Inquiry"
                                className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-100 hover:text-orange-600 transition-colors">
                                <Printer className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                    {/* Separate row for the Return Journey quote of the same inquiry
                        (2026-10-28, founder request). Same action icons as the onward row;
                        send / delete here act on the RETURN quote only. */}
                    {l.return_quote_number && (
                      <tr className="bg-purple-50/40 hover:bg-purple-50">
                        <td className="px-3 py-2.5">
                          <span className="font-mono text-xs font-bold text-purple-600">{l.return_quote_number}</span>
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-purple-500">Return</p>
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="text-sm font-semibold text-gray-900">{formatCustomerName(l.title, l.name) || l.name}</p>
                          <div className="flex items-center gap-1 text-xs text-gray-400"><Phone className="h-3 w-3" />{l.phone}</div>
                        </td>
                        <td className="px-3 py-2.5 text-sm text-gray-600">{l.service_interest ?? l.service_type ?? '—'}</td>
                        <td className="px-3 py-2.5 text-sm text-gray-600">
                          {(l.return_from_city ?? l.to_city) && (l.return_to_city ?? l.from_city)
                            ? `${l.return_from_city ?? l.to_city} → ${l.return_to_city ?? l.from_city}` : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-xs text-gray-500">{formatDateOnly(l.return_pickup_date ?? null)}</td>
                        <td className="px-3 py-2.5 text-center text-sm font-medium text-gray-700">{l.return_bags_count ?? l.bags_count ?? '—'}</td>
                        <td className="px-3 py-2.5 text-xs text-gray-400">—</td>
                        <td className="px-3 py-2.5">
                          <span className="inline-flex rounded-full bg-purple-100 px-2.5 py-1 text-xs font-semibold text-purple-700">
                            {l.return_quote_status ? l.return_quote_status.replace(/_/g, ' ') : 'Return Quote'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-sm font-semibold text-gray-900">
                          {l.return_quote_total != null ? '₹' + Math.round(Number(l.return_quote_total)).toLocaleString('en-IN') : '—'}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-col gap-1">
                            {l.return_booking_id && (
                              <Link href={`/admin?highlight=${l.return_booking_id}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-green-100 bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700 hover:border-green-300 transition-colors">
                                <ExternalLink className="h-3 w-3" /> View Booking
                              </Link>
                            )}
                            <div className="flex items-center gap-1">
                            <Link href={`/admin/quotes/view/${l.id}?leg=return`}
                              className="inline-flex items-center gap-1 rounded-lg border border-purple-100 bg-purple-50 px-2.5 py-1 text-xs font-semibold text-purple-700 hover:border-purple-300 transition-colors">
                              <ExternalLink className="h-3 w-3" /> {l.return_quote_number}
                            </Link>
                            <button type="button" title="Download return quote PDF" onClick={() => downloadQuotePdf(l.id, 'return')}
                              disabled={!!dlId}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-purple-100 bg-white text-purple-700 hover:bg-purple-50 disabled:opacity-50">
                              {dlId === l.id + ':return' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                            </button>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-xs text-gray-400">{formatDate(l.created_at)}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <button onClick={() => router.push(`/admin/quotes/new?lead_id=${l.id}&edit=true`)}
                              title="Edit"
                              className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-100 hover:text-orange-600 transition-colors">
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button onClick={() => toggleTestMode(l)} disabled={togglingTest === l.id}
                              title={l.is_test ? 'Test Mode is ON — click to turn off' : 'Mark as Test Mode — no real messages will be sent'}
                              className={`rounded-lg border p-1.5 transition-colors disabled:opacity-40 ${
                                l.is_test
                                  ? 'border-purple-200 bg-purple-50 text-purple-600 hover:bg-purple-100'
                                  : 'border-gray-200 text-gray-500 hover:bg-gray-100 hover:text-purple-600'
                              }`}>
                              {togglingTest === l.id
                                ? <span className="block h-3.5 w-3.5 animate-spin rounded-full border-2 border-purple-400 border-t-transparent" />
                                : <FlaskConical className="h-3.5 w-3.5" />}
                            </button>
                            <button onClick={() => sendReturnQuoteEmailFromTable(l)}
                              disabled={sendingEmail === l.id + ':R'}
                              title="Send Return Quote via Email"
                              className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-100 hover:text-blue-600 transition-colors disabled:opacity-40">
                              {sendingEmail === l.id + ':R'
                                ? <span className="block h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-400 border-t-transparent" />
                                : justSent?.id === l.id + ':R'
                                  ? <CheckCircle className="h-3.5 w-3.5 text-green-600" />
                                  : <Mail className="h-3.5 w-3.5" />}
                            </button>
                            <button onClick={() => sendReturnQuoteWhatsAppFromTable(l)}
                              disabled={sendingWhatsApp === l.id + ':R'}
                              title="Send Return Quote via WhatsApp"
                              className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-100 hover:text-green-600 transition-colors disabled:opacity-40">
                              {sendingWhatsApp === l.id + ':R'
                                ? <span className="block h-3.5 w-3.5 animate-spin rounded-full border-2 border-green-400 border-t-transparent" />
                                : <MessageCircle className="h-3.5 w-3.5" />}
                            </button>
                            <button onClick={() => setLogLead(l)} title="Communication Log"
                              className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-100 hover:text-blue-600 transition-colors">
                              <History className="h-3.5 w-3.5" />
                            </button>
                            <button onClick={() => removeReturnQuote(l)} disabled={deleting === l.id + ':R'}
                              title="Delete return quote (the onward quote is kept)"
                              className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-red-50 hover:text-red-500 hover:border-red-200 transition-colors disabled:opacity-40">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                            <button onClick={() => openLeadPrintView(l)} title="Print Inquiry"
                              className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-100 hover:text-orange-600 transition-colors">
                              <Printer className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>

            {/* ── Pagination controls — mirrors Dashboard table (app/(admin)/admin/page.tsx) ── */}
            <div className="flex flex-col items-center gap-3 border-t border-gray-100 px-4 py-3 sm:flex-row sm:justify-between">
              {/* Left: count + page size selector */}
              <div className="flex items-center gap-3 text-sm text-gray-500">
                {listTotal > 0 ? (
                  <span>Showing <strong className="text-gray-700">{showingFrom}–{showingTo}</strong> of <strong className="text-gray-700">{listTotal}</strong> quotes</span>
                ) : (
                  <span>0 quotes</span>
                )}
                <div className="relative">
                  <select
                    value={pageSize}
                    onChange={e => { setPageSize(Number(e.target.value)); setPage(1) }}
                    className="appearance-none rounded-lg border border-gray-200 bg-white py-1.5 pl-3 pr-7 text-xs font-medium text-gray-600 focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-400"
                  >
                    <option value={20}>20 / page</option>
                    <option value={50}>50 / page</option>
                    <option value={100}>100 / page</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 h-3 w-3 -translate-y-1/2 text-gray-400" />
                </div>
              </div>

              {/* Right: page buttons */}
              {totalPages > 1 && (
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    disabled={page === 1}
                    className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    ← Prev
                  </button>
                  {Array.from({ length: totalPages }, (_, i) => i + 1)
                    .filter(n => n === 1 || n === totalPages || (n >= page - 2 && n <= page + 2))
                    .map((n, idx, arr) => (
                      <Fragment key={n}>
                        {idx > 0 && arr[idx - 1] !== n - 1 && (
                          <span className="px-1 text-xs text-gray-400">…</span>
                        )}
                        <button
                          onClick={() => setPage(n)}
                          className={`min-w-[32px] rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                            page === n
                              ? 'border-orange-400 bg-orange-500 text-white'
                              : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                          }`}
                        >
                          {n}
                        </button>
                      </Fragment>
                    ))}
                  <button
                    onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                    disabled={page === totalPages}
                    className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    Next →
                  </button>
                </div>
              )}
            </div>
          </>
          )}
        </div>
        <p className="mt-3 text-center text-xs text-gray-400">
          Every new lead automatically creates a linked booking visible in the Dashboard and Bookings tab. Click <strong>View Booking</strong> to open the linked booking directly.
        </p>
      </main>
    </>
  )
}

// ── Suspense wrapper (required by Next.js 15 for useSearchParams) ───────
export default function LeadsPage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-orange-500 border-t-transparent" />
      </div>
    }>
      <LeadsPageInner />
    </Suspense>
  )
}
