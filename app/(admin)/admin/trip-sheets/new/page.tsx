'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { DeliveryDateNote } from '@/components/DeliveryDateNote'
import { dateInputBounds, deliveryInputBounds } from '@/lib/date-guard'
import Link from 'next/link'
import {
  ArrowLeft, Search, Loader2, Truck, User, Phone, MapPin,
  Package, Calendar, CheckCircle, IndianRupee, ChevronRight,
  AlertCircle, Plus, X, Trash2, Layers, Pencil, ReceiptText,
  TrendingUp, Activity, ChevronDown, ExternalLink, Route as RouteIcon,
} from 'lucide-react'

// ── Types ─────────────────────────────────────────────────────────────────────

interface TripEntry {
  booking_id:    string
  ref_number:    string
  customer_name: string
  customer_phone:string
  customer_email:string | null
  from_city:     string | null
  to_city:       string | null
  pickup_date:   string | null
  delivery_date: string | null
  pickup_address:string | null
  drop_address:  string | null
  total_bags:    number | null
  total_amount:  number | null
  service_label: string | null
  status:        string
  source:        'booking' | 'lead'
  created_at?:   string
  // Test Mode booking/lead (e.g. a Group Booking created just to test a
  // feature, like GBL-2026-0001) — normally hidden everywhere else in the
  // admin, but deliberately included here (via ?include_test=true on the
  // fetches below) so it can still be used to build a real trip sheet for
  // testing. Clearly badged in the list so it's never mistaken for a real one.
  is_test?:      boolean
}

// An existing trip sheet already linked to the selected booking/lead (the
// "New Trip Sheet" wizard's own `expenses` state below is always a fresh,
// empty scratch list — it never reflects a trip sheet that already exists
// for this booking, which is exactly what confused the founder: expenses
// added "yesterday" from the trip sheet detail page don't show up here
// because this screen was never looking at that trip sheet at all).
interface ExistingExpense {
  id:                   string
  expense_type:         string
  from_location:        string | null
  to_location:          string | null
  vendor:               string | null
  vendor_id:            string | null
  actual_cost:          number
  estimated_cost:       number
  payment_status:       string
  notification_status:  string | null
}
interface ExistingSheet {
  id:            string
  trip_number:   string
  status:        string
  trip_expenses: ExistingExpense[]
}
interface VendorLite { id: string; vendor_id: string; vendor_name: string }

// Route Master / Trip Sheet Templates (founder spec BAGDROP-TRIPSHEET-
// ROUTE-TEMPLATE-001, 2026-09-15) — "select route + enter bags" auto-
// generation. Only used here to let the admin pick a route and preview/
// confirm what will be generated; the actual snapshot-insert happens
// server-side in POST /api/admin/trip-sheets/[id]/apply-route-template
// right after this wizard creates the (empty) trip sheet.
interface RouteTemplateOpLite {
  id: string
  expense_type: string
  operation_category: string
  from_location: string | null
  to_location:   string | null
  rate_type: 'fixed' | 'per_bag'
  rate: number
  vendor_id: string | null
  vendors?: { vendor_name: string } | null
}
interface RouteTemplateLite {
  id: string
  route_name: string
  from_city: string
  to_city: string
  status: string
  route_template_operations?: RouteTemplateOpLite[]
}

interface LocalExpense {
  _id:           string   // temp uuid
  expense_type:  string
  mode:          string
  from_location: string
  to_location:   string
  vendor:        string
  description:   string
  estimated_cost:string
  actual_cost:   string
  payment_status:string
  // Vendor Master link + automatic notification fields (founder spec
  // BAGDROP-VENDOR-AUTOMATION-001) — this wizard's own local expense form
  // didn't have these at all until now, which is why they never appeared
  // here even after being added to the Trip Sheet detail page's Expenses
  // tab. vendor_id empty string means "in-house / no vendor".
  vendor_id:           string
  operational_date:    string
  operational_time:    string
  operation_category:  OperationCategory
  // Rate Type / Rate / Bags (founder spec 2026-09-17) — '' means "manual
  // amount" (type Rate/Cost + Actual Cost directly, the original flow).
  rate_type: '' | 'fixed' | 'per_bag'
  unit_rate: string
  bags:      string
}

type OperationCategory = 'pickup' | 'middle_mile' | 'delivery' | 'handling' | 'airport_delivery' | 'other'

// ── Constants ─────────────────────────────────────────────────────────────────

const PAYMENT_STATUSES = ['pending', 'paid', 'reimbursed']

// Must match lib/vendor-notifications.ts's OperationCategory / CATEGORY_LABEL exactly.
const OPERATION_CATEGORIES: { value: OperationCategory; label: string }[] = [
  { value: 'pickup',           label: 'Pickup' },
  { value: 'middle_mile',      label: 'Middle Mile Movement' },
  { value: 'delivery',         label: 'Delivery' },
  { value: 'handling',         label: 'Handling' },
  { value: 'airport_delivery', label: 'Airport Delivery' },
  { value: 'other',            label: 'Other / In-house' },
]

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  confirmed:    { label: 'Confirmed',    cls: 'bg-green-100  text-green-700'  },
  completed:    { label: 'Completed',    cls: 'bg-gray-100   text-gray-700'   },
  converted:    { label: 'Converted',    cls: 'bg-blue-100   text-blue-700'   },
  delivered:    { label: 'Delivered',    cls: 'bg-teal-100   text-teal-700'   },
  invoice_sent: { label: 'Invoice Sent', cls: 'bg-purple-100 text-purple-700' },
}

// Founder request, 2026-09-15: this list was sorting purely by pickup date,
// which let a Converted lead with a far-future pickup date float above an
// already-Completed trip that actually needs a Trip Sheet built today — the
// exact confusion that surfaced while chasing the Disha Patel duplicate
// (a still-open Converted quote sitting above the real Completed booking
// for the same trip). Completed trips are what this screen is overwhelmingly
// used for (the trip already happened, actual expenses need entering), so
// they now sort to the top as a group, most recent first; everything else
// follows below, also most recent first within its own group.
const STATUS_SORT_PRIORITY: Record<string, number> = {
  completed:    0,
  invoice_sent: 1,
  delivered:    2,
  confirmed:    3,
  converted:    4,
}

// ── Helpers ───────────────────────────────────────────────────────────────────

let _uid = 0
const uid = () => String(++_uid)

function emptyLocalExpense(): LocalExpense {
  return {
    _id: uid(), expense_type: '', mode: '', from_location: '', to_location: '',
    vendor: '', description: '', estimated_cost: '', actual_cost: '', payment_status: 'pending',
    vendor_id: '', operational_date: '', operational_time: '', operation_category: 'other',
    rate_type: '', unit_rate: '', bags: '',
  }
}

// Rate Type × Rate × Bags -> Amount — mirrors the Route Template preview's
// own formula exactly (per_bag: bags × rate; fixed: rate, never multiplied
// by bags). Returns null in manual-amount mode or on an invalid/negative
// entry, so callers know not to overwrite the manually-typed cost fields.
function computeRateAmount(rateType: '' | 'fixed' | 'per_bag', rate: string, bags: string): number | null {
  const r = Number(rate)
  if (!rateType || !Number.isFinite(r) || r < 0) return null
  if (rateType === 'fixed') return r
  const b = Number(bags)
  if (!Number.isFinite(b) || b < 0) return null
  return b * r
}

function fmtDate(d: string | null) {
  if (!d) return '—'
  try { return new Date(d.includes('T') ? d : d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) }
  catch { return d }
}
function fmtRs(n: number | null | undefined) {
  if (n == null) return '—'
  return '₹' + Number(n).toLocaleString('en-IN')
}

const inp = 'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-200'
const lbl = 'mb-1 block text-xs font-semibold text-gray-500'

function FInput({ label, value, onChange, type = 'text', placeholder = '', readOnly = false, bounds }: {
  label: string; value: string; onChange?: (v: string) => void; type?: string; placeholder?: string; readOnly?: boolean
  bounds?: { min: string; max: string }
}) {
  return (
    <div>
      <label className={lbl}>{label}</label>
      <input type={type} {...bounds} value={value} readOnly={readOnly} placeholder={placeholder}
        onChange={e => onChange?.(e.target.value)}
        className={inp + (readOnly ? ' bg-gray-50 text-gray-500 cursor-default' : '')} />
    </div>
  )
}

function FSelect({ label, value, onChange, options }: {
  label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]
}) {
  return (
    <div>
      <label className={lbl}>{label}</label>
      <div className="relative">
        <select value={value} onChange={e => onChange(e.target.value)}
          className={inp + ' appearance-none pr-8'}>
          {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
      </div>
    </div>
  )
}

function Row({ label, val }: { label: string; val: string }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <span className="shrink-0 text-xs font-semibold text-gray-400">{label}</span>
      <span className="text-right text-sm font-medium text-gray-800 break-words max-w-[60%]">{val || '—'}</span>
    </div>
  )
}

// ── Page ─────────────────────────────────────────────────────────────────────

export default function NewTripSheetPage() {
  const router = useRouter()

  const [adminKey, setAdminKey] = useState('')
  const [authed,   setAuthed]   = useState(false)
  const [entries,  setEntries]  = useState<TripEntry[]>([])
  const [loading,  setLoading]  = useState(true)
  const [search,   setSearch]   = useState('')
  const [selected, setSelected] = useState<TripEntry | null>(null)
  const [creating, setCreating] = useState(false)
  const [error,    setError]    = useState('')
  const [tab,      setTab]      = useState<'overview' | 'operations' | 'expenses' | 'pnl' | 'activity'>('overview')

  // 'select' = pick an existing booking/lead (original flow, auto-fills
  // customer + route). 'manual' = no booking exists yet for this trip — the
  // same Overview fields become editable inputs instead of read-only, and
  // the same Operations/Expenses/P&L tabs below apply unchanged. Backed by
  // POST /api/admin/trip-sheets { manual: true, ... } — booking_id stays
  // null (the column is nullable for exactly this case).
  const [entryMode, setEntryMode] = useState<'select' | 'manual'>('select')

  // Manual entry fields — same data the "select" flow would have auto-filled
  // from a booking (see TripEntry / Overview tab below).
  const [manualCustomerName,  setManualCustomerName]  = useState('')
  const [manualCustomerPhone, setManualCustomerPhone] = useState('')
  const [manualCustomerEmail, setManualCustomerEmail] = useState('')
  const [manualServiceLabel,  setManualServiceLabel]  = useState('')
  const [manualFromCity,      setManualFromCity]      = useState('')
  const [manualToCity,        setManualToCity]        = useState('')
  const [manualPickupDate,    setManualPickupDate]    = useState('')
  const [manualDeliveryDate,  setManualDeliveryDate]  = useState('')
  const [manualPickupAddress, setManualPickupAddress] = useState('')
  const [manualDropAddress,   setManualDropAddress]   = useState('')
  const [manualBags,          setManualBags]          = useState('1')
  const [manualAmount,        setManualAmount]        = useState('0')

  // Status fields
  const [mode,              setMode]             = useState('')
  const [paymentStatus,     setPaymentStatus]    = useState('RECEIVED')
  const [undertakingStatus, setUndertaking]      = useState('RECEIVED')

  // Operational fields
  const [vendor,            setVendor]           = useState('')
  const [driverName,        setDriverName]       = useState('')
  const [vehicleNumber,     setVehicleNumber]    = useState('')
  const [consignmentNumber, setConsignment]      = useState('')
  const [luggageCode,       setLuggageCode]      = useState('')
  const [cloakRoomNumber,   setCloakRoom]        = useState('')
  const [pickupPerson,      setPickupPerson]     = useState('')
  const [pickupContact,     setPickupContact]    = useState('')
  const [deliveryPerson,    setDeliveryPerson]   = useState('')
  const [deliveryContact,   setDeliveryContact]  = useState('')
  const [additionalCharges, setAdditional]       = useState('0')
  const [discount,          setDiscount]         = useState('0')
  const [taxAmount,         setTaxAmount]        = useState('0')
  const [notes,             setNotes]            = useState('')
  const [remarks,           setRemarks]          = useState('')

  // Existing trip sheet already linked to the selected booking/lead — see
  // ExistingSheet comment above.
  const [existingSheet,  setExistingSheet]  = useState<ExistingSheet | null>(null)
  const [existingLoading, setExistingLoading] = useState(false)
  const [vendorsLite,    setVendorsLite]    = useState<VendorLite[]>([])

  // Local expenses (added before creation, posted after)
  const [expenses, setExpenses] = useState<LocalExpense[]>([])
  const [showExpForm, setShowExpForm] = useState(false)
  const [expForm, setExpForm] = useState<LocalExpense>(() => emptyLocalExpense())

  // Route Master — "select route + enter bags" (founder spec, 2026-09-15).
  // Entirely optional: leaving routeTemplateId empty keeps this wizard
  // working exactly as before (manual "+ Add Expense" only).
  const [routeTemplates,       setRouteTemplates]      = useState<RouteTemplateLite[]>([])
  const [routeTemplateId,      setRouteTemplateId]     = useState('')
  const [routeTemplateBags,    setRouteTemplateBags]   = useState('1')
  const [loadingRouteTemplates, setLoadingRouteTemplates] = useState(false)
  // Per-application exclusions (founder spec, 2026-09-17): some operations
  // on a route template are only needed for SOME bookings on that route
  // (e.g. "Auto Charges (Mohanbhai)" was added to Vadodara→Mumbai because
  // other inquiries on that route need it) — this lets the admin uncheck
  // one for THIS trip sheet only, without editing the Route Template.
  const [excludedOpIds,        setExcludedOpIds]       = useState<Set<string>>(new Set())
  // Trip-specific Rate Type / Rate overrides per operation (founder spec
  // 2026-09-17: "Admin should be able to edit the rate for this specific
  // Tripsheet... The master template must remain unchanged"). Keyed by
  // route_template_operations.id; only ever read/written here and sent
  // alongside excluded_operation_ids to apply-route-template — nothing in
  // this file ever writes back to route_templates/route_template_operations,
  // so the master rate can never be affected by this. Bags stays the single
  // "Bags" field above (shared by every per-bag row) per spec item 6 —
  // "Preserve Actual Client Bag Calculation" — only Rate Type/Rate are
  // per-row-editable.
  const [opOverrides,          setOpOverrides]         = useState<Map<string, { rate_type: 'fixed' | 'per_bag'; unit_rate: string; from_location: string; to_location: string }>>(new Map())
  const [editingOpId,          setEditingOpId]         = useState<string | null>(null)
  const [editOpForm,           setEditOpForm]          = useState({ rate_type: 'fixed' as 'fixed' | 'per_bag', unit_rate: '', from_location: '', to_location: '' })

  // ── Auth ─────────────────────────────────────────────────────────────────

  useEffect(() => {
    const key = sessionStorage.getItem('bagdrop_admin_key') ?? ''
    if (!key) { router.replace('/admin/login'); return }
    setAdminKey(key); setAuthed(true)
  }, [router])

  // ── Fetch entries ─────────────────────────────────────────────────────────

  const fetchAll = useCallback(async () => {
    if (!adminKey) return
    setLoading(true)
    try {
      // include_test=true — a Test Mode booking/lead (e.g. a Group Booking
      // created just to test a feature) is normally hidden from every other
      // list in the admin, but is explicitly allowed back in here so it can
      // still be used to build a real trip sheet for testing (e.g. the
      // vendor-notification feature). Each entry is clearly badged TEST
      // below so it's never mistaken for a real customer's booking.
      const [r1, r2, r3, r4, r5] = await Promise.all([
        fetch(`/api/admin/bookings?key=${adminKey}&status=confirmed&limit=200&include_test=true`),
        fetch(`/api/admin/bookings?key=${adminKey}&status=completed&limit=200&include_test=true`),
        fetch(`/api/admin/bookings?key=${adminKey}&status=delivered&limit=200&include_test=true`),
        fetch(`/api/admin/bookings?key=${adminKey}&status=invoice_sent&limit=200&include_test=true`),
        fetch(`/api/admin/leads?key=${adminKey}&status=converted&limit=200&include_test=true`),
      ])
      const [d1, d2, d3, d4, d5] = await Promise.all([r1.json(), r2.json(), r3.json(), r4.json(), r5.json()])

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const fromBookings = (arr: any[], status: string): TripEntry[] =>
        (Array.isArray(arr) ? arr : []).map(b => ({
          booking_id: b.id, ref_number: b.tracking_id,
          customer_name: b.customer_name, customer_phone: b.customer_phone,
          customer_email: b.customer_email ?? null,
          from_city: b.from_city ?? null, to_city: b.to_city ?? null,
          pickup_date: b.pickup_date ?? null, delivery_date: b.delivery_date ?? null,
          pickup_address: b.pickup_address ?? null, drop_address: b.drop_address ?? null,
          total_bags: b.total_bags ?? null, total_amount: b.total_amount ?? null,
          service_label: b.service_label ?? b.service_type ?? null,
          status, source: 'booking' as const, created_at: b.created_at,
          is_test: !!b.is_test,
        }))

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const fromLeads: TripEntry[] = (Array.isArray(d5.leads) ? d5.leads : []).filter((l: any) => !!l.booking_id)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((l: any) => ({
          booking_id: l.booking_id, ref_number: l.lead_number,
          customer_name: l.name, customer_phone: l.phone,
          customer_email: l.email ?? null,
          from_city: l.from_city ?? null, to_city: l.to_city ?? null,
          pickup_date: l.pickup_date ?? null, delivery_date: l.delivery_date ?? null,
          pickup_address: l.pickup_address ?? null, drop_address: l.drop_address ?? null,
          total_bags: l.bags_count ?? null, total_amount: null,
          service_label: l.service_type ?? null,
          status: 'converted', source: 'lead' as const, created_at: l.created_at,
          is_test: !!l.is_test,
        }))

      const all: TripEntry[] = [
        ...fromBookings(d1.bookings, 'confirmed'),
        ...fromBookings(d2.bookings, 'completed'),
        ...fromBookings(d3.bookings, 'delivered'),
        ...fromBookings(d4.bookings, 'invoice_sent'),
        ...fromLeads,
      ]
      const seen = new Set<string>()
      const deduped = all.filter(e => { if (seen.has(e.booking_id)) return false; seen.add(e.booking_id); return true })
      // Completed trips first (as a group), most recent first — see
      // STATUS_SORT_PRIORITY above for why. Within any other status group,
      // also most recent first.
      deduped.sort((a, b) => {
        const pa = STATUS_SORT_PRIORITY[a.status] ?? 5
        const pb = STATUS_SORT_PRIORITY[b.status] ?? 5
        if (pa !== pb) return pa - pb
        return (b.pickup_date ?? b.created_at ?? '') > (a.pickup_date ?? a.created_at ?? '') ? 1 : -1
      })
      setEntries(deduped)
    } catch { setError('Failed to load bookings') }
    setLoading(false)
  }, [adminKey])

  useEffect(() => { if (authed) fetchAll() }, [authed, fetchAll])

  // Vendor Master list — just for showing a real vendor NAME (instead of a
  // bare vendor_id) in the "already exists" expenses preview below.
  useEffect(() => {
    if (!authed || !adminKey) return
    fetch(`/api/admin/vendors?key=${adminKey}`)
      .then(r => r.ok ? r.json() : { vendors: [] })
      .then(d => setVendorsLite(d.vendors ?? []))
      .catch(() => {})
  }, [authed, adminKey])

  // Route Master list — active templates only, with their operations so we
  // can show a live preview of what "select route + enter bags" will
  // generate before the admin commits to creating the trip sheet.
  useEffect(() => {
    if (!authed || !adminKey) return
    setLoadingRouteTemplates(true)
    fetch(`/api/admin/route-templates?key=${adminKey}&status=active&include_operations=true`)
      .then(r => r.ok ? r.json() : { route_templates: [] })
      .then(d => setRouteTemplates(d.route_templates ?? []))
      .catch(() => {})
      .finally(() => setLoadingRouteTemplates(false))
  }, [authed, adminKey])

  // Keep the Route Template bag-count field defaulted to whatever the
  // customer/booking already implies, until the admin edits it by hand.
  useEffect(() => {
    const implied = entryMode === 'manual' ? manualBags : String(selected?.total_bags ?? 1)
    setRouteTemplateBags(implied || '1')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.booking_id, entryMode])

  // Auto-select the Route Template matching the selected booking's route
  // (founder request, 2026-09-17: "when we select any booking, Route
  // template automatic select from dropdown according to that inquiry
  // route and show that route template with all expenses"). Fires once per
  // booking selection (tracked via the ref below) so it never fights an
  // admin who deliberately picks a different template — or "No route
  // template" — for that same booking afterward; picking a DIFFERENT
  // booking gets a fresh chance to auto-match. "Baroda"/"Vadodara" are
  // treated as the same city (see the 2026-09-15 standardization elsewhere
  // in Route Pricing/Route Templates) so older booking data using either
  // spelling still matches.
  const autoMatchedBookingRef = useRef<string | null>(null)
  useEffect(() => {
    if (!selected || routeTemplates.length === 0) return
    if (autoMatchedBookingRef.current === selected.booking_id) return
    autoMatchedBookingRef.current = selected.booking_id
    const norm = (s: string | null | undefined) =>
      (s ?? '').trim().toLowerCase().replace(/^baroda$/, 'vadodara')
    const from = norm(selected.from_city)
    const to   = norm(selected.to_city)
    if (!from || !to) return
    const match = routeTemplates.find(rt => norm(rt.from_city) === from && norm(rt.to_city) === to && rt.status === 'active')
    if (match) {
      setRouteTemplateId(match.id)
      setExcludedOpIds(new Set())
      setOpOverrides(new Map())
    }
  }, [selected, routeTemplates])

  // Whenever a booking/lead is selected, check whether it already has a
  // (non-cancelled) trip sheet — the backend's own duplicate guard (see
  // POST /api/admin/trip-sheets) already blocks creating a second one for
  // the same customer/route/pickup-date, but until now nothing in this
  // wizard told the admin THAT up front, so the Expenses tab just looked
  // like an empty trip sheet even when a real one (with real expenses)
  // already existed.
  useEffect(() => {
    if (entryMode !== 'select' || !selected || !adminKey) { setExistingSheet(null); return }
    let cancelled = false
    setExistingLoading(true)
    setExistingSheet(null)
    fetch(`/api/admin/trip-sheets?key=${adminKey}&booking_id=${selected.booking_id}&limit=5`)
      .then(r => r.ok ? r.json() : { trip_sheets: [] })
      .then(async d => {
        const candidates = (d.trip_sheets ?? []).filter((s: { status: string }) => s.status !== 'cancelled')
        if (candidates.length === 0) return
        const full = await fetch(`/api/admin/trip-sheets/${candidates[0].id}?key=${adminKey}`)
          .then(r => r.ok ? r.json() : null)
        if (!cancelled) setExistingSheet(full?.trip_sheet ?? null)
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setExistingLoading(false) })
    return () => { cancelled = true }
  }, [selected, entryMode, adminKey])

  const filtered = entries.filter(e => {
    if (!search.trim()) return true
    const q = search.toLowerCase()
    return e.ref_number.toLowerCase().includes(q) || e.customer_name.toLowerCase().includes(q) ||
      e.customer_phone.includes(q) || (e.from_city ?? '').toLowerCase().includes(q) || (e.to_city ?? '').toLowerCase().includes(q)
  })

  // ── Expense helpers ───────────────────────────────────────────────────────

  function addExpenseRow() {
    if (!expForm.expense_type.trim()) return
    setExpenses(prev => [...prev, { ...expForm }])
    setExpForm(emptyLocalExpense())
    setShowExpForm(false)
  }

  function removeExpense(id: string) { setExpenses(prev => prev.filter(e => e._id !== id)) }

  const expEstTotal = expenses.reduce((s, e) => s + (Number(e.estimated_cost) || 0), 0)
  const expActTotal = expenses.reduce((s, e) => s + (Number(e.actual_cost)    || 0), 0)

  // ── Create ────────────────────────────────────────────────────────────────

  async function create() {
    if (entryMode === 'select' && !selected) return
    if (entryMode === 'manual' && (!manualCustomerName.trim() || !manualCustomerPhone.trim())) {
      setError('Customer name and phone are required')
      return
    }
    setCreating(true); setError('')
    // If a Route Template is selected, its bag count is authoritative for
    // the trip sheet's total_bags (overriding the booking's own bag count,
    // per founder spec: "enter/edit only the number of bags" is the whole
    // point of this flow) — otherwise total_bags is left to whatever the
    // booking/manual-entry fields already determine, exactly as before.
    const routeBagsOverride = routeTemplateId ? (Number(routeTemplateBags) || 1) : null
    try {
      const res = await fetch('/api/admin/trip-sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
        body: JSON.stringify({
          ...(entryMode === 'select'
            ? { booking_id: selected!.booking_id, ...(routeBagsOverride ? { total_bags: routeBagsOverride } : {}) }
            : {
                manual:          true,
                customer_name:   manualCustomerName.trim(),
                customer_phone:  manualCustomerPhone.trim(),
                customer_email:  manualCustomerEmail.trim()  || null,
                service_label:   manualServiceLabel.trim()   || null,
                from_city:       manualFromCity.trim()       || null,
                to_city:         manualToCity.trim()         || null,
                pickup_date:     manualPickupDate             || null,
                delivery_date:   manualDeliveryDate           || null,
                pickup_address:  manualPickupAddress.trim()  || null,
                drop_address:    manualDropAddress.trim()    || null,
                total_bags:      routeBagsOverride || Number(manualBags) || 1,
                quote_amount:    Number(manualAmount) || 0,
              }),
          mode:               mode              || null,
          payment_status:     paymentStatus,
          undertaking_status: undertakingStatus,
          vendor:             vendor            || null,
          driver_name:        driverName        || null,
          vehicle_number:     vehicleNumber     || null,
          consignment_number: consignmentNumber || null,
          luggage_code:       luggageCode       || null,
          cloak_room_number:  cloakRoomNumber   || null,
          pickup_person:      pickupPerson      || null,
          pickup_contact:     pickupContact     || null,
          delivery_person:    deliveryPerson    || null,
          delivery_contact:   deliveryContact   || null,
          additional_charges: Number(additionalCharges) || 0,
          discount:           Number(discount)          || 0,
          tax_amount:         Number(taxAmount)         || 0,
          notes:              notes   || null,
          remarks:            remarks || null,
        }),
      })
      const d = await res.json()
      if (!res.ok) { setError(d.error ?? 'Failed to create trip sheet'); setCreating(false); return }
      const sheetId = d.trip_sheet.id

      // Route Master — "select route + enter bags" auto-generation. Runs
      // BEFORE the manual expense rows below so the route-template rows
      // and any exceptional/manually-added rows (still fully supported,
      // per founder spec §18-19) both end up on the sheet, clearly
      // distinguishable via route_template_operation_id on each row.
      if (routeTemplateId) {
        const applyRes = await fetch(`/api/admin/trip-sheets/${sheetId}/apply-route-template`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
          body: JSON.stringify({
            route_template_id: routeTemplateId,
            bags: routeBagsOverride,
            excluded_operation_ids: Array.from(excludedOpIds),
            operation_overrides: Array.from(opOverrides.entries()).map(([route_template_operation_id, ov]) => ({
              route_template_operation_id,
              rate_type: ov.rate_type,
              unit_rate: Number(ov.unit_rate) || 0,
              from_location: ov.from_location || null,
              to_location:   ov.to_location   || null,
            })),
          }),
        })
        if (!applyRes.ok) {
          const ad = await applyRes.json().catch(() => ({}))
          // Non-fatal — the trip sheet itself was created successfully;
          // surface the template failure but still take the admin to it
          // so they aren't stuck (they can retry from the detail page, or
          // just add expenses manually there — nothing is lost).
          console.error('[new trip sheet] apply-route-template failed:', ad.error)
        }
      }

      // Post any local expenses
      if (expenses.length > 0) {
        await Promise.allSettled(expenses.map(e =>
          fetch(`/api/admin/trip-sheets/${sheetId}/expenses`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
            body: JSON.stringify({
              expense_type:   e.expense_type   || 'Miscellaneous',
              mode:           e.mode           || null,
              from_location:  e.from_location  || null,
              to_location:    e.to_location    || null,
              vendor:         e.vendor         || null,
              description:    e.description    || null,
              estimated_cost: Number(e.estimated_cost) || 0,
              actual_cost:    Number(e.actual_cost)    || 0,
              payment_status: e.payment_status,
              vendor_id:           e.vendor_id || null,
              operational_date:    e.operational_date || null,
              operational_time:    e.operational_time || null,
              operation_category:  e.operation_category,
              rate_type: e.rate_type || null,
              unit_rate: e.rate_type ? (Number(e.unit_rate) || 0) : null,
              bags:      e.rate_type === 'per_bag' ? (Number(e.bags) || null) : null,
            }),
          })
        ))
      }

      router.push(`/admin/trip-sheets/${sheetId}`)
    } catch { setError('Network error — please try again'); setCreating(false) }
  }

  if (!authed) return null

  const TABS = [
    { key: 'overview',   label: 'Overview',     icon: <Layers      className="h-3.5 w-3.5" /> },
    { key: 'operations', label: 'Operations',   icon: <Truck       className="h-3.5 w-3.5" /> },
    { key: 'expenses',   label: 'Expenses',     icon: <ReceiptText className="h-3.5 w-3.5" /> },
    { key: 'pnl',        label: 'P&L Summary',  icon: <TrendingUp  className="h-3.5 w-3.5" /> },
    { key: 'activity',   label: 'Activity Log', icon: <Activity    className="h-3.5 w-3.5" /> },
  ] as const

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <>
      {/* Topbar */}
      <div className="border-b border-gray-200 bg-white px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm">
          <Link href="/admin/trip-sheets" className="flex items-center gap-1 text-gray-500 hover:text-gray-700">
            <ArrowLeft className="h-4 w-4" /> Trip Sheets
          </Link>
          <ChevronRight className="h-3.5 w-3.5 text-gray-300" />
          <span className="font-semibold text-gray-800">New Trip Sheet</span>
        </div>
        {(entryMode === 'select' ? selected : true) && (
          <button onClick={create} disabled={creating}
            className="flex items-center gap-2 rounded-lg bg-orange-500 px-5 py-2 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-50 transition-colors">
            {creating ? <><Loader2 className="h-4 w-4 animate-spin" /> Creating…</> : <><Truck className="h-4 w-4" /> Create Trip Sheet</>}
          </button>
        )}
      </div>

      <div className="flex h-[calc(100vh-57px)] overflow-hidden">

        {/* ── LEFT: Booking selector / Manual entry toggle ── */}
        <div className="flex w-[380px] shrink-0 flex-col border-r border-gray-200 bg-gray-50">
          <div className="border-b border-gray-200 bg-white p-4">
            {/* Mode toggle — pick from an existing booking/lead, or fill
                everything in by hand when no booking exists for this trip. */}
            <div className="mb-3 flex gap-1 rounded-xl bg-gray-100 p-1">
              <button onClick={() => setEntryMode('select')}
                className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                  entryMode === 'select' ? 'bg-white text-orange-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                }`}>
                Select Booking / Lead
              </button>
              <button onClick={() => setEntryMode('manual')}
                className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                  entryMode === 'manual' ? 'bg-white text-orange-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                }`}>
                Create Manually
              </button>
            </div>

            {entryMode === 'select' ? (
              <>
                <p className="mb-3 text-xs font-normal text-gray-400">confirmed · invoice sent · delivered · completed · converted</p>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input type="text" placeholder="Search by name, ID, city…" value={search}
                    onChange={e => setSearch(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-200" />
                </div>
                {!loading && <p className="mt-2 text-xs text-gray-400">{filtered.length} record{filtered.length !== 1 ? 's' : ''}</p>}
              </>
            ) : (
              <p className="text-xs text-gray-400">No booking or lead needed — fill in the customer and route details yourself in the Overview tab on the right.</p>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {entryMode === 'manual' ? (
              <div className="py-10 text-center px-4">
                <Pencil className="mx-auto h-8 w-8 text-orange-200 mb-2" />
                <p className="text-sm text-gray-500 font-medium">Manual Entry mode</p>
                <p className="mt-1 text-xs text-gray-400">Customer, route, operations, expenses, and P&amp;L are all filled in on the right — same as a booking-linked trip sheet.</p>
              </div>
            ) : loading ? (
              <div className="flex items-center justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-orange-400" /></div>
            ) : filtered.length === 0 ? (
              <div className="py-16 text-center">
                <Package className="mx-auto h-10 w-10 text-gray-200 mb-2" />
                <p className="text-sm text-gray-400">{search ? 'No records match' : 'No records found'}</p>
              </div>
            ) : filtered.map((e, i) => {
              const isSelected = selected?.booking_id === e.booking_id
              const badge = STATUS_BADGE[e.status] ?? { label: e.status, cls: 'bg-gray-100 text-gray-600' }
              return (
                <button key={e.booking_id + i} onClick={() => setSelected(e)}
                  className={`w-full rounded-xl border p-3 text-left transition-all ${
                    isSelected ? 'border-orange-400 bg-orange-50 shadow-sm ring-1 ring-orange-300' : 'border-gray-200 bg-white hover:border-orange-200 hover:bg-orange-50/50'
                  }`}>
                  <div className="flex items-start justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-orange-600">{e.ref_number}</span>
                      {e.source === 'lead' && <span className="rounded px-1 py-0.5 text-[9px] font-bold bg-purple-100 text-purple-600 uppercase">Lead</span>}
                      {e.is_test && <span className="rounded px-1 py-0.5 text-[9px] font-bold bg-amber-100 text-amber-700 uppercase">Test</span>}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>{badge.label}</span>
                      {isSelected && <CheckCircle className="h-3.5 w-3.5 text-orange-500" />}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 mb-1">
                    <User className="h-3 w-3 text-gray-400 shrink-0" />
                    <span className="text-sm font-semibold text-gray-800">{e.customer_name}</span>
                    <span className="text-xs text-gray-400">{e.customer_phone}</span>
                  </div>
                  {(e.from_city || e.to_city) && (
                    <div className="flex items-center gap-1.5 mb-1">
                      <MapPin className="h-3 w-3 text-gray-400 shrink-0" />
                      <span className="text-xs text-gray-600 font-medium">{e.from_city ?? '—'} → {e.to_city ?? '—'}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-3 text-xs text-gray-500">
                    {e.pickup_date && <span className="flex items-center gap-1"><Calendar className="h-3 w-3" />{fmtDate(e.pickup_date)}</span>}
                    {e.total_bags != null && <span className="flex items-center gap-1"><Package className="h-3 w-3" />{e.total_bags} bag{e.total_bags !== 1 ? 's' : ''}</span>}
                    {e.total_amount != null && <span className="flex items-center gap-1 font-semibold text-green-700"><IndianRupee className="h-3 w-3" />{fmtRs(e.total_amount)}</span>}
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        {/* ── RIGHT: Form ── */}
        <div className="flex-1 overflow-y-auto bg-gray-50">
          {entryMode === 'select' && !selected ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-orange-50 mb-4">
                <Truck className="h-8 w-8 text-orange-400" />
              </div>
              <h2 className="text-lg font-bold text-gray-700">Select a Booking or Lead</h2>
              <p className="mt-1 text-sm text-gray-400 max-w-xs">Choose from the left panel, or switch to <strong>Create Manually</strong> if there's no booking for this trip yet.</p>
              <button onClick={() => setEntryMode('manual')}
                className="mt-4 flex items-center gap-2 rounded-lg border border-orange-200 bg-orange-50 px-4 py-2 text-sm font-semibold text-orange-700 hover:bg-orange-100 transition-colors">
                <Pencil className="h-4 w-4" /> Create Manually Instead
              </button>
            </div>
          ) : (
            <div className="p-6">

              {/* Test Mode note — trip_sheets has no is_test column of its
                  own; GET /api/admin/trip-sheets excludes any sheet whose
                  linked booking is is_test=true from its default results
                  (2026-09-12 founder request), which is what the Dashboard's
                  trip-sheet totals and the Trip Sheets list page's own sums
                  both read from — so a trip sheet built from this booking
                  stays invisible there, exactly like the booking itself. */}
              {entryMode === 'select' && selected?.is_test && (
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    <strong>TEST MODE booking.</strong> A trip sheet created from this booking stays out of Dashboard totals,
                    the Trip Sheets list's totals, and reports — same as the booking itself. It'll still be reachable from its
                    own detail page for testing (e.g. the vendor-notification feature). Delete it when you're done.
                  </span>
                </div>
              )}

              {/* Summary strip */}
              <div className="mb-5 grid grid-cols-4 gap-3">
                {[
                  { label: 'Customer',   value: entryMode === 'manual' ? (manualCustomerName || '—') : selected!.customer_name,          icon: <User className="h-4 w-4" />,      color: '#f97316', bg: '#fff7ed' },
                  { label: 'Route',      value: entryMode === 'manual' ? `${manualFromCity || '—'} → ${manualToCity || '—'}` : `${selected!.from_city ?? '—'} → ${selected!.to_city ?? '—'}`, icon: <MapPin className="h-4 w-4" />, color: '#2563eb', bg: '#eff6ff' },
                  { label: 'Pickup',     value: entryMode === 'manual' ? fmtDate(manualPickupDate || null) : fmtDate(selected!.pickup_date),   icon: <Calendar className="h-4 w-4" />, color: '#7c3aed', bg: '#f5f3ff' },
                  { label: 'Amount',     value: entryMode === 'manual' ? fmtRs(Number(manualAmount) || 0) : fmtRs(selected!.total_amount),    icon: <IndianRupee className="h-4 w-4" />, color: '#16a34a', bg: '#f0fdf4' },
                ].map(c => (
                  <div key={c.label} className="rounded-2xl border border-gray-100 bg-white p-3 shadow-sm">
                    <div className="flex items-center gap-2 mb-1">
                      <span style={{ color: c.color, background: c.bg }} className="flex h-6 w-6 items-center justify-center rounded-lg">{c.icon}</span>
                      <span className="text-xs font-semibold text-gray-400">{c.label}</span>
                    </div>
                    <p className="text-sm font-bold text-gray-900 truncate">{c.value}</p>
                  </div>
                ))}
              </div>

              {/* Existing trip sheet banner — see the useEffect above */}
              {entryMode === 'select' && existingSheet && (
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
                  <div className="flex items-start gap-2 text-sm text-amber-800">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      This booking already has a trip sheet — <strong>{existingSheet.trip_number}</strong>
                      {existingSheet.trip_expenses?.length
                        ? `, with ${existingSheet.trip_expenses.length} expense${existingSheet.trip_expenses.length !== 1 ? 's' : ''} already added`
                        : ''}.
                      {' '}Creating another here for the same customer/route/pickup date will be blocked — see the Expenses tab below, or open the existing one directly.
                    </span>
                  </div>
                  <Link href={`/admin/trip-sheets/${existingSheet.id}`}
                    className="flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 transition-colors">
                    View Existing Trip Sheet <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}

              {/* Tabs */}
              <div className="mb-4 flex gap-1 rounded-xl bg-gray-200/60 p-1">
                {TABS.map(t => (
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  <button key={t.key} onClick={() => setTab(t.key as any)}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
                      tab === t.key ? 'bg-white text-orange-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                    }`}>
                    {t.icon}{t.label}
                    {t.key === 'expenses' && expenses.length > 0 && (
                      <span className="ml-0.5 rounded-full bg-orange-500 px-1.5 py-0.5 text-[9px] font-bold text-white leading-none">{expenses.length}</span>
                    )}
                  </button>
                ))}
              </div>

              {/* ── TAB: Overview ── */}
              {tab === 'overview' && (
                <div className="grid gap-4 sm:grid-cols-2">

                  {/* Route Master — "select route + enter bags" (founder spec
                      BAGDROP-TRIPSHEET-ROUTE-TEMPLATE-001, 2026-09-15). Fully
                      optional — leave "No route template" selected to build
                      the trip sheet exactly as before, with only manually-
                      added expenses. */}
                  <div className="sm:col-span-2 rounded-2xl border border-orange-200 bg-orange-50/60 p-5">
                    <h3 className="mb-1 flex items-center gap-2 text-sm font-bold text-orange-700">
                      <RouteIcon className="h-4 w-4" /> Route Template (optional)
                    </h3>
                    <p className="mb-4 text-xs text-orange-600/80">
                      Pick a configured route and enter bags — vendors, from/to, rates and expenses for every operation are generated automatically.
                    </p>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <label className={lbl}>Route Template</label>
                        <div className="relative">
                          <select value={routeTemplateId} onChange={e => { setRouteTemplateId(e.target.value); setExcludedOpIds(new Set()); setOpOverrides(new Map()); setEditingOpId(null) }}
                            className={inp + ' appearance-none pr-8 bg-white'}>
                            <option value="">— No route template (manual expenses only) —</option>
                            {routeTemplates.map(rt => (
                              <option key={rt.id} value={rt.id}>
                                {rt.route_name} ({rt.from_city} → {rt.to_city}) — {(rt.route_template_operations ?? []).length} op{(rt.route_template_operations ?? []).length === 1 ? '' : 's'}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                        </div>
                        {loadingRouteTemplates && <p className="mt-1 text-[11px] text-gray-400">Loading route templates…</p>}
                        {!loadingRouteTemplates && routeTemplates.length === 0 && (
                          <p className="mt-1 text-[11px] text-gray-400">
                            No active route templates yet — <Link href="/admin/route-templates" className="underline font-semibold">create one</Link>.
                          </p>
                        )}
                      </div>
                      <FInput label="Bags" value={routeTemplateBags} onChange={setRouteTemplateBags} type="number" placeholder="1" />
                    </div>

                    {/* Live preview of what will be auto-generated. Each row
                        can be excluded (checkbox) and/or have its Rate Type/
                        Rate overridden for THIS trip sheet only (pencil ->
                        inline edit) — founder spec 2026-09-17. Bags is the
                        single "Bags" field above, per spec item 6. */}
                    {routeTemplateId && (() => {
                      const rt = routeTemplates.find(r => r.id === routeTemplateId)
                      const bags = Number(routeTemplateBags) || 1
                      const ops = rt?.route_template_operations ?? []
                      const effective = (op: RouteTemplateOpLite) => {
                        const ov = opOverrides.get(op.id)
                        return ov
                          ? { rate_type: ov.rate_type, rate: Number(ov.unit_rate) || 0, from_location: ov.from_location || op.from_location, to_location: ov.to_location || op.to_location }
                          : { rate_type: op.rate_type, rate: Number(op.rate) || 0, from_location: op.from_location, to_location: op.to_location }
                      }
                      const total = ops
                        .filter(op => !excludedOpIds.has(op.id))
                        .reduce((s, op) => {
                          const eff = effective(op)
                          return s + (eff.rate_type === 'per_bag' ? bags * eff.rate : eff.rate)
                        }, 0)
                      return (
                        <div className="mt-4 overflow-hidden rounded-xl border border-orange-200 bg-white">
                          <p className="border-b border-orange-100 bg-orange-50/60 px-3 py-1.5 text-[11px] text-orange-600/80">
                            Uncheck any line this specific trip sheet doesn&apos;t need, or click <Pencil className="inline h-2.5 w-2.5" /> to change its rate for this trip only — the Route Template itself stays unchanged for future bookings.
                          </p>
                          <div className="max-h-72 overflow-y-auto divide-y divide-orange-50">
                            {ops.map(op => {
                              const eff = effective(op)
                              const cost = eff.rate_type === 'per_bag' ? bags * eff.rate : eff.rate
                              const excluded = excludedOpIds.has(op.id)
                              const overridden = opOverrides.has(op.id)
                              const isEditing = editingOpId === op.id
                              return (
                                <div key={op.id} className={'px-3 py-2 text-xs ' + (excluded ? 'opacity-40' : '')}>
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="checkbox"
                                      checked={!excluded}
                                      onChange={() => {
                                        setExcludedOpIds(prev => {
                                          const next = new Set(prev)
                                          if (next.has(op.id)) next.delete(op.id); else next.add(op.id)
                                          return next
                                        })
                                      }}
                                      className="h-3.5 w-3.5 shrink-0 rounded border-orange-300 text-orange-600 focus:ring-orange-400"
                                    />
                                    <span className={'flex-1 font-medium text-gray-700' + (excluded ? ' line-through' : '')}>
                                      {op.expense_type}
                                      {overridden && <span className="ml-1.5 rounded-full bg-orange-100 px-1.5 py-0.5 text-[9px] font-bold text-orange-600">EDITED</span>}
                                      {(eff.from_location || eff.to_location) && (
                                        <span className="ml-1.5 font-normal text-gray-400">
                                          ({eff.from_location || '—'} → {eff.to_location || '—'})
                                        </span>
                                      )}
                                    </span>
                                    <span className="text-gray-400">{op.vendors?.vendor_name ?? 'In-house'}</span>
                                    <span className={'font-semibold text-gray-800' + (excluded ? ' line-through' : '')}>
                                      {eff.rate_type === 'per_bag' ? `${bags} × ₹${eff.rate} = ` : ''}{fmtRs(cost)}
                                    </span>
                                    <button type="button" title="Edit rate/route for this trip sheet"
                                      onClick={() => {
                                        if (isEditing) { setEditingOpId(null); return }
                                        setEditingOpId(op.id)
                                        setEditOpForm(overridden ? opOverrides.get(op.id)! : {
                                          rate_type: op.rate_type, unit_rate: String(op.rate),
                                          from_location: op.from_location ?? '', to_location: op.to_location ?? '',
                                        })
                                      }}
                                      className="shrink-0 rounded-md p-1 text-gray-300 hover:bg-orange-50 hover:text-orange-500 transition-colors">
                                      <Pencil className="h-3 w-3" />
                                    </button>
                                  </div>

                                  {isEditing && (
                                    <div className="mt-2 flex flex-wrap items-end gap-2 rounded-lg bg-orange-50/70 p-2">
                                      <div>
                                        <label className="mb-0.5 block text-[10px] font-semibold text-gray-500">From</label>
                                        <input value={editOpForm.from_location}
                                          onChange={e => setEditOpForm(f => ({ ...f, from_location: e.target.value }))}
                                          placeholder="Origin"
                                          className="w-28 rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-orange-400" />
                                      </div>
                                      <div>
                                        <label className="mb-0.5 block text-[10px] font-semibold text-gray-500">To</label>
                                        <input value={editOpForm.to_location}
                                          onChange={e => setEditOpForm(f => ({ ...f, to_location: e.target.value }))}
                                          placeholder="Destination"
                                          className="w-28 rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-orange-400" />
                                      </div>
                                      <div>
                                        <label className="mb-0.5 block text-[10px] font-semibold text-gray-500">Rate Type</label>
                                        <select value={editOpForm.rate_type}
                                          onChange={e => setEditOpForm(f => ({ ...f, rate_type: e.target.value as 'fixed' | 'per_bag' }))}
                                          className="rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-orange-400">
                                          <option value="fixed">Fixed (per trip)</option>
                                          <option value="per_bag">Per Bag</option>
                                        </select>
                                      </div>
                                      <div>
                                        <label className="mb-0.5 block text-[10px] font-semibold text-gray-500">Rate (₹)</label>
                                        <input type="number" value={editOpForm.unit_rate}
                                          onChange={e => setEditOpForm(f => ({ ...f, unit_rate: e.target.value }))}
                                          placeholder="0"
                                          className="w-24 rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-orange-400" />
                                      </div>
                                      <span className="pb-1 text-[11px] text-gray-500">
                                        = {fmtRs(editOpForm.rate_type === 'per_bag' ? bags * (Number(editOpForm.unit_rate) || 0) : (Number(editOpForm.unit_rate) || 0))}
                                      </span>
                                      <div className="ml-auto flex gap-1.5">
                                        <button type="button"
                                          onClick={() => {
                                            const r = Number(editOpForm.unit_rate)
                                            if (!Number.isFinite(r) || r < 0) return
                                            setOpOverrides(prev => new Map(prev).set(op.id, {
                                              rate_type: editOpForm.rate_type, unit_rate: String(r),
                                              from_location: editOpForm.from_location.trim(), to_location: editOpForm.to_location.trim(),
                                            }))
                                            setEditingOpId(null)
                                          }}
                                          className="rounded-lg bg-orange-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-orange-600 transition-colors">
                                          Save
                                        </button>
                                        {overridden && (
                                          <button type="button"
                                            onClick={() => {
                                              setOpOverrides(prev => { const next = new Map(prev); next.delete(op.id); return next })
                                              setEditingOpId(null)
                                            }}
                                            className="rounded-lg border border-gray-200 px-2.5 py-1 text-[11px] text-gray-500 hover:bg-gray-50 transition-colors">
                                            Reset to template
                                          </button>
                                        )}
                                        <button type="button" onClick={() => setEditingOpId(null)}
                                          className="rounded-lg border border-gray-200 px-2.5 py-1 text-[11px] text-gray-500 hover:bg-gray-50 transition-colors">
                                          Cancel
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )
                            })}
                          </div>
                          <div className="flex items-center justify-between border-t border-orange-100 bg-orange-50 px-3 py-2">
                            <span className="text-xs font-bold uppercase tracking-wide text-orange-700">Auto-generated total</span>
                            <span className="text-sm font-black text-orange-700">{fmtRs(total)}</span>
                          </div>
                        </div>
                      )
                    })()}
                  </div>

                  {entryMode === 'manual' ? (
                    <>
                      {/* Customer Details — editable, no booking to read from */}
                      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                        <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-gray-700">
                          <User className="h-4 w-4 text-orange-400" /> Customer Details
                        </h3>
                        <div className="space-y-3">
                          <FInput label="Name *"    value={manualCustomerName}  onChange={setManualCustomerName}  placeholder="Customer name" />
                          <FInput label="Phone *"   value={manualCustomerPhone} onChange={setManualCustomerPhone} type="tel" placeholder="Mobile number" />
                          <FInput label="Email"     value={manualCustomerEmail} onChange={setManualCustomerEmail} type="email" placeholder="Optional" />
                          <FInput label="Service"   value={manualServiceLabel}  onChange={setManualServiceLabel}  placeholder="e.g. Airport to Doorstep" />
                          <FInput label="Bags"      value={manualBags}          onChange={setManualBags}          type="number" placeholder="1" />
                        </div>
                      </div>

                      {/* Route — editable */}
                      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                        <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-gray-700">
                          <MapPin className="h-4 w-4 text-orange-400" /> Route
                        </h3>
                        <div className="space-y-3">
                          <FInput label="From"           value={manualFromCity}      onChange={setManualFromCity}      placeholder="Origin city" />
                          <FInput label="To"             value={manualToCity}        onChange={setManualToCity}        placeholder="Destination city" />
                          <FInput label="Pickup Date"    value={manualPickupDate}    onChange={setManualPickupDate}    type="date" bounds={dateInputBounds()} />
                          <FInput label="Delivery Date"  value={manualDeliveryDate}  onChange={setManualDeliveryDate}  type="date" bounds={deliveryInputBounds(manualPickupDate)} />
                          <DeliveryDateNote pickup={manualPickupDate} delivery={manualDeliveryDate} />
                          <FInput label="Pickup Address" value={manualPickupAddress} onChange={setManualPickupAddress} placeholder="Optional" />
                          <FInput label="Drop Address"   value={manualDropAddress}   onChange={setManualDropAddress}   placeholder="Optional" />
                          <FInput label="Quote Amount (₹)" value={manualAmount}      onChange={setManualAmount}        type="number" placeholder="0" />
                        </div>
                      </div>

                      {/* Quick-fill prompt */}
                      <div className="sm:col-span-2 rounded-xl border border-amber-100 bg-amber-50 px-5 py-3 text-xs text-amber-700 flex items-center gap-2">
                        <Pencil className="h-3.5 w-3.5 shrink-0" />
                        Manual entry — no booking is linked to this trip sheet. Name and phone are required; everything else is optional. Switch to <strong>Operations</strong>, <strong>Expenses</strong>, and <strong>P&amp;L</strong> tabs to add the rest.
                      </div>
                    </>
                  ) : (
                    <>
                      {/* Customer Details */}
                      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                        <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-gray-700">
                          <User className="h-4 w-4 text-orange-400" /> Customer Details
                        </h3>
                        <div className="space-y-3 text-sm">
                          <Row label="Name"    val={selected!.customer_name} />
                          <Row label="Phone"   val={selected!.customer_phone} />
                          <Row label="Email"   val={selected!.customer_email ?? '—'} />
                          <Row label="Service" val={selected!.service_label  ?? '—'} />
                          <Row label="Bags"    val={selected!.total_bags != null ? String(selected!.total_bags) : '—'} />
                        </div>
                      </div>

                      {/* Route */}
                      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                        <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-gray-700">
                          <MapPin className="h-4 w-4 text-orange-400" /> Route
                        </h3>
                        <div className="space-y-3 text-sm">
                          <Row label="From"           val={selected!.from_city      ?? '—'} />
                          <Row label="To"             val={selected!.to_city        ?? '—'} />
                          <Row label="Pickup Date"    val={fmtDate(selected!.pickup_date)} />
                          <Row label="Delivery Date"  val={fmtDate(selected!.delivery_date)} />
                          <Row label="Pickup Address" val={selected!.pickup_address ?? '—'} />
                          <Row label="Drop Address"   val={selected!.drop_address   ?? '—'} />
                        </div>
                      </div>

                      {/* Quick-fill prompt */}
                      <div className="sm:col-span-2 rounded-xl border border-blue-100 bg-blue-50 px-5 py-3 text-xs text-blue-700 flex items-center gap-2">
                        <Pencil className="h-3.5 w-3.5 shrink-0" />
                        Customer and route details are auto-filled from the selected booking. Switch to <strong>Operations</strong>, <strong>Expenses</strong>, and <strong>Status</strong> tabs to add operational details.
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* ── TAB: Operations ── */}
              {tab === 'operations' && (
                <div className="space-y-4">

                  {/* Trip Status & Mode — at top of Operations */}
                  <div className="rounded-2xl border border-blue-100 bg-blue-50/40 p-5">
                    <p className="mb-4 text-xs font-bold uppercase tracking-widest text-blue-500">Trip Status &amp; Mode</p>
                    <div className="grid gap-4 sm:grid-cols-4">
                      {/* Trip Status — always "Created" on new sheet, shown as read-only */}
                      <div>
                        <label className={lbl}>Trip Status</label>
                        <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
                          <span className="inline-block h-2 w-2 rounded-full bg-blue-400" />
                          <span className="text-sm font-semibold text-gray-600">Created (auto)</span>
                        </div>
                      </div>
                      <FSelect label="Mode" value={mode} onChange={setMode}
                        options={[
                          { value: '',        label: 'Select mode' },
                          { value: 'BY ROAD', label: 'BY ROAD' },
                          { value: 'BY AIR',  label: 'BY AIR' },
                          { value: 'BY RAIL', label: 'BY RAIL' },
                          { value: 'COURIER', label: 'COURIER' },
                        ]} />
                      <FSelect label="Payment Status" value={paymentStatus} onChange={setPaymentStatus}
                        options={[
                          { value: 'RECEIVED', label: 'RECEIVED' },
                          { value: 'PENDING',  label: 'PENDING' },
                          { value: 'PARTIAL',  label: 'PARTIAL' },
                          { value: 'REFUNDED', label: 'REFUNDED' },
                        ]} />
                      <FSelect label="Undertaking Status" value={undertakingStatus} onChange={setUndertaking}
                        options={[
                          { value: 'RECEIVED',     label: 'RECEIVED' },
                          { value: 'PENDING',      label: 'PENDING' },
                          { value: 'NOT REQUIRED', label: 'NOT REQUIRED' },
                        ]} />
                    </div>
                  </div>

                  {/* Vendor & Driver */}
                  <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                    <p className="mb-4 text-xs font-bold uppercase tracking-widest text-gray-400">Vendor &amp; Driver</p>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <FInput label="Vendor / Transport Co." value={vendor}          onChange={setVendor}        placeholder="e.g. Quick Couriers" />
                      <FInput label="Driver Name"             value={driverName}      onChange={setDriverName}     placeholder="e.g. Ramesh Patel" />
                      <FInput label="Vehicle Number"          value={vehicleNumber}   onChange={setVehicleNumber}  placeholder="e.g. GJ-06-AB-1234" />
                      <FInput label="Consignment / Docket No." value={consignmentNumber} onChange={setConsignment} placeholder="e.g. CON-20260706" />
                      <FInput label="Luggage Code"            value={luggageCode}     onChange={setLuggageCode}    placeholder="Optional code" />
                      <FInput label="Cloak Room No."         value={cloakRoomNumber}  onChange={setCloakRoom}      placeholder="Optional" />
                    </div>
                  </div>

                  {/* Field Contacts */}
                  <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                    <p className="mb-4 text-xs font-bold uppercase tracking-widest text-gray-400">Field Contacts</p>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <FInput label="Pickup Person"    value={pickupPerson}  onChange={setPickupPerson}  placeholder="Name at pickup" />
                      <div>
                        <label className={lbl}>Pickup Contact</label>
                        <div className="relative">
                          <Phone className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
                          <input type="tel" value={pickupContact} onChange={e => setPickupContact(e.target.value)}
                            placeholder="Mobile number" className={inp + ' pl-9'} />
                        </div>
                      </div>
                      <FInput label="Delivery Person"  value={deliveryPerson} onChange={setDeliveryPerson} placeholder="Name at delivery" />
                      <div>
                        <label className={lbl}>Delivery Contact</label>
                        <div className="relative">
                          <Phone className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
                          <input type="tel" value={deliveryContact} onChange={e => setDeliveryContact(e.target.value)}
                            placeholder="Mobile number" className={inp + ' pl-9'} />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Financials */}
                  <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                    <p className="mb-4 text-xs font-bold uppercase tracking-widest text-gray-400">Income Adjustments</p>
                    <div className="grid gap-4 sm:grid-cols-3">
                      <FInput label="Additional Charges (₹)" value={additionalCharges} onChange={setAdditional} type="number" placeholder="0" />
                      <FInput label="Discount (₹)"           value={discount}          onChange={setDiscount}    type="number" placeholder="0" />
                      <FInput label="Tax Amount (₹)"         value={taxAmount}         onChange={setTaxAmount}   type="number" placeholder="0" />
                    </div>
                  </div>

                  {/* Notes */}
                  <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                    <p className="mb-4 text-xs font-bold uppercase tracking-widest text-gray-400">Notes &amp; Remarks</p>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className={lbl}>Internal Notes</label>
                        <textarea rows={3} value={notes} onChange={e => setNotes(e.target.value)}
                          placeholder="Special instructions, fragile items…" className={inp + ' resize-none'} />
                      </div>
                      <div>
                        <label className={lbl}>Remarks</label>
                        <textarea rows={3} value={remarks} onChange={e => setRemarks(e.target.value)}
                          placeholder="Internal remarks…" className={inp + ' resize-none'} />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ── TAB: Expenses ── */}
              {tab === 'expenses' && (
                <div>
                  {existingLoading && (
                    <p className="mb-3 text-xs text-gray-400">Checking for an existing trip sheet…</p>
                  )}

                  {/* Expenses already saved on an existing trip sheet for this
                      booking — read-only here on purpose; edit them from the
                      real trip sheet detail page (linked below and in the
                      banner above). This is what was missing before: this
                      wizard's "expenses" state below is always a fresh, empty
                      scratch list for a brand-new trip sheet, so it never
                      reflected expenses added yesterday from the real trip
                      sheet. */}
                  {existingSheet && existingSheet.trip_expenses?.length > 0 && (
                    <div className="mb-5">
                      <p className="mb-2 text-xs font-bold uppercase tracking-widest text-amber-600">
                        Already on {existingSheet.trip_number} ({existingSheet.trip_expenses.length})
                      </p>
                      <div className="overflow-hidden rounded-2xl border border-amber-200 bg-amber-50/40 shadow-sm">
                        <div className="overflow-x-auto">
                          <table className="min-w-full divide-y divide-amber-100">
                            <thead className="bg-amber-100/50">
                              <tr>
                                <th className="px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide text-amber-700">Mode</th>
                                <th className="px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide text-amber-700">From</th>
                                <th className="px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide text-amber-700">To</th>
                                <th className="px-4 py-2 text-right text-xs font-semibold uppercase tracking-wide text-amber-700">Actual Cost</th>
                                <th className="px-4 py-2 text-center text-xs font-semibold uppercase tracking-wide text-amber-700">Status</th>
                                <th className="px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide text-amber-700">Vendor</th>
                                <th className="px-4 py-2 text-center text-xs font-semibold uppercase tracking-wide text-amber-700">Notification</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-amber-100">
                              {existingSheet.trip_expenses.map(e => {
                                const v = vendorsLite.find(x => x.id === e.vendor_id)
                                return (
                                  <tr key={e.id}>
                                    <td className="px-4 py-2 text-sm text-gray-700">{e.expense_type}</td>
                                    <td className="px-4 py-2 text-sm text-gray-600">{e.from_location || '—'}</td>
                                    <td className="px-4 py-2 text-sm text-gray-600">{e.to_location || '—'}</td>
                                    <td className="px-4 py-2 text-right text-sm font-semibold text-gray-800">{fmtRs(e.actual_cost)}</td>
                                    <td className="px-4 py-2 text-center">
                                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                                        e.payment_status === 'paid' ? 'bg-green-100 text-green-700' :
                                        e.payment_status === 'reimbursed' ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-700'
                                      }`}>{e.payment_status}</span>
                                    </td>
                                    <td className="px-4 py-2 text-sm text-gray-600">{v ? v.vendor_name : (e.vendor_id ? '—' : 'In-house')}</td>
                                    <td className="px-4 py-2 text-center text-xs">
                                      {e.notification_status && e.notification_status !== 'not_applicable' ? (
                                        <span className="rounded-full bg-gray-100 px-2 py-0.5 font-semibold capitalize text-gray-600">{e.notification_status.replace('_', ' ')}</span>
                                      ) : <span className="text-gray-300">—</span>}
                                    </td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                      <p className="mt-2 text-xs text-amber-600">
                        Read-only here — edit these from the{' '}
                        <Link href={`/admin/trip-sheets/${existingSheet.id}`} className="font-semibold underline">trip sheet detail page</Link>.
                        The form below only adds NEW rows if you go ahead and create another trip sheet for this booking.
                      </p>
                    </div>
                  )}

                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-gray-700">Trip Expenses</h3>
                      <p className="text-xs text-gray-400 mt-0.5">
                        {expenses.length > 0 ? `${expenses.length} row${expenses.length !== 1 ? 's' : ''} · Rate: ${fmtRs(expEstTotal)} · Actual: ${fmtRs(expActTotal)}` : 'Add expenses to be saved with the trip sheet'}
                      </p>
                    </div>
                    <button onClick={() => setShowExpForm(v => !v)}
                      className="flex items-center gap-2 rounded-xl bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600 transition-colors">
                      {showExpForm ? <><X className="h-4 w-4" /> Cancel</> : <><Plus className="h-4 w-4" /> Add Expense</>}
                    </button>
                  </div>

                  {/* Add expense form */}
                  {showExpForm && (
                    <div className="mb-4 rounded-2xl border border-orange-200 bg-orange-50 p-5">
                      <h4 className="mb-4 text-sm font-bold text-orange-700">New Expense Row</h4>
                      <div className="grid gap-3 sm:grid-cols-5">
                        <div className="sm:col-span-2">
                          <FInput label="Mode / Expense Type" value={expForm.expense_type}
                            onChange={v => setExpForm(f => ({ ...f, expense_type: v }))}
                            placeholder="e.g. Taxi, Porter, Toll…" />
                        </div>
                        <FInput label="From" value={expForm.from_location}
                          onChange={v => setExpForm(f => ({ ...f, from_location: v }))} placeholder="Origin" />
                        <FInput label="To" value={expForm.to_location}
                          onChange={v => setExpForm(f => ({ ...f, to_location: v }))} placeholder="Destination" />
                        <FInput label="Rate / Cost (₹)" value={expForm.estimated_cost}
                          onChange={v => setExpForm(f => ({ ...f, estimated_cost: v }))} type="number" placeholder="0" />
                      </div>

                      {/* Rate Type / Rate / Bags -> auto-calculated Amount
                          (founder spec 2026-09-17). Optional: leave Rate Type
                          as "Manual amount" to keep typing Rate/Cost + Actual
                          Cost directly, exactly as before. Trip-specific only. */}
                      <div className="mt-3 rounded-xl border border-orange-200/70 bg-white/60 p-3">
                        <p className="mb-2 text-[11px] font-bold uppercase tracking-widest text-orange-500">Rate Calculation (optional)</p>
                        <div className="grid gap-3 sm:grid-cols-4">
                          <FSelect label="Rate Type" value={expForm.rate_type}
                            onChange={v => setExpForm(f => {
                              const rate_type = v as '' | 'fixed' | 'per_bag'
                              const amt = computeRateAmount(rate_type, f.unit_rate, f.bags)
                              return { ...f, rate_type, ...(amt != null ? { estimated_cost: String(amt), actual_cost: String(amt) } : {}) }
                            })}
                            options={[{ value: '', label: 'Manual amount' }, { value: 'fixed', label: 'Fixed (per trip)' }, { value: 'per_bag', label: 'Per Bag' }]} />
                          <FInput label="Rate (₹)" value={expForm.unit_rate}
                            onChange={v => setExpForm(f => {
                              const amt = computeRateAmount(f.rate_type, v, f.bags)
                              return { ...f, unit_rate: v, ...(amt != null ? { estimated_cost: String(amt), actual_cost: String(amt) } : {}) }
                            })}
                            type="number" placeholder="e.g. 200" />
                          {expForm.rate_type === 'per_bag' && (
                            <FInput label="Bags" value={expForm.bags}
                              onChange={v => setExpForm(f => {
                                const amt = computeRateAmount(f.rate_type, f.unit_rate, v)
                                return { ...f, bags: v, ...(amt != null ? { estimated_cost: String(amt), actual_cost: String(amt) } : {}) }
                              })}
                              type="number" placeholder={routeTemplateBags || '1'} />
                          )}
                          {expForm.rate_type && (
                            <div>
                              <label className="mb-1 block text-xs font-semibold text-gray-500">Amount</label>
                              <p className="rounded-lg bg-orange-50 px-3 py-2 text-sm font-bold text-orange-700">
                                {fmtRs(computeRateAmount(expForm.rate_type, expForm.unit_rate, expForm.bags) ?? 0)}
                              </p>
                            </div>
                          )}
                        </div>
                        <p className="mt-2 text-[11px] text-gray-400">
                          {expForm.rate_type === 'per_bag'
                            ? 'Amount = Bags × Rate — auto-fills Rate/Cost and Actual Cost above (still editable after).'
                            : expForm.rate_type === 'fixed'
                            ? 'Amount = Rate, regardless of bag count — auto-fills Rate/Cost and Actual Cost above (still editable after).'
                            : 'Leave as "Manual amount" to type Rate/Cost and Actual Cost directly, exactly as before.'}
                        </p>
                      </div>

                      <div className="mt-3 grid gap-3 sm:grid-cols-5">
                        <FInput label="Actual Cost (₹)" value={expForm.actual_cost}
                          onChange={v => setExpForm(f => ({ ...f, actual_cost: v }))} type="number" placeholder="0" />
                        <FInput label="Vendor / Agent" value={expForm.vendor}
                          onChange={v => setExpForm(f => ({ ...f, vendor: v }))} placeholder="Vendor name" />
                        <FInput label="Notes" value={expForm.description}
                          onChange={v => setExpForm(f => ({ ...f, description: v }))} placeholder="Optional" />
                        <FSelect label="Payment Status" value={expForm.payment_status}
                          onChange={v => setExpForm(f => ({ ...f, payment_status: v }))}
                          options={PAYMENT_STATUSES.map(s => ({ value: s, label: s }))} />
                      </div>

                      {/* Vendor Master + Automatic Notification fields (founder spec
                          BAGDROP-VENDOR-AUTOMATION-001) — same fields as the Trip
                          Sheet detail page's Expenses tab, so a brand-new trip
                          sheet can have vendor notifications set up from the start. */}
                      <div className="mt-3 rounded-xl border border-orange-200/70 bg-white/60 p-3">
                        <p className="mb-2 text-[11px] font-bold uppercase tracking-widest text-orange-500">Vendor &amp; Notification</p>
                        <div className="grid gap-3 sm:grid-cols-4">
                          <FSelect label="Vendor" value={expForm.vendor_id}
                            onChange={v => setExpForm(f => ({ ...f, vendor_id: v }))}
                            options={[{ value: '', label: 'In-house / No vendor' }, ...vendorsLite.map(v => ({ value: v.id, label: `${v.vendor_id} — ${v.vendor_name}` }))]} />
                          <FSelect label="Operation Category" value={expForm.operation_category}
                            onChange={v => setExpForm(f => ({ ...f, operation_category: v as OperationCategory }))}
                            options={OPERATION_CATEGORIES} />
                          <FInput label="Operational Date" type="date" value={expForm.operational_date}
                            onChange={v => setExpForm(f => ({ ...f, operational_date: v }))} />
                          <FInput label="Operational Time" type="time" value={expForm.operational_time}
                            onChange={v => setExpForm(f => ({ ...f, operational_time: v }))} />
                        </div>
                        <p className="mt-2 text-[11px] text-gray-400">Assigning a vendor here schedules an automatic WhatsApp/email notice to them on the Operational Date — leave as &quot;In-house&quot; for expenses like Packing Charges.</p>
                      </div>

                      <div className="mt-3 flex justify-end">
                        <button onClick={addExpenseRow} disabled={!expForm.expense_type.trim()}
                          className="flex items-center justify-center gap-1.5 rounded-xl bg-orange-500 px-5 py-2 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-40 transition-colors">
                          <Plus className="h-4 w-4" /> Add Row
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Expense table */}
                  {expenses.length === 0 ? (
                    <div className="rounded-2xl border border-gray-100 bg-white py-16 text-center shadow-sm">
                      <ReceiptText className="mx-auto h-10 w-10 text-gray-200 mb-3" />
                      <p className="text-sm text-gray-400">No expenses added yet</p>
                      <p className="text-xs text-gray-300 mt-1">Expenses will be saved when you create the trip sheet</p>
                    </div>
                  ) : (
                    <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
                      <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-gray-100">
                        <thead className="bg-gray-50">
                          <tr>
                            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Mode / Type</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">From</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">To</th>
                            <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-gray-500">Rate</th>
                            <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-gray-500">Actual</th>
                            <th className="px-4 py-3 text-center text-xs font-semibold uppercase tracking-wide text-gray-500">Status</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Vendor</th>
                            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Op. Date</th>
                            <th className="px-2 py-3" />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {expenses.map((e, i) => {
                            const v = vendorsLite.find(x => x.id === e.vendor_id)
                            return (
                            <tr key={e._id} className={`hover:bg-orange-50/30 transition-colors ${i % 2 === 0 ? 'bg-white' : 'bg-gray-50/40'}`}>
                              <td className="px-4 py-3">
                                <p className="text-sm font-medium text-gray-800">{e.expense_type}</p>
                                {(e.vendor || e.description) && <p className="text-xs text-gray-400 mt-0.5">{[e.vendor, e.description].filter(Boolean).join(' · ')}</p>}
                                {e.rate_type === 'per_bag' && <p className="mt-0.5 text-[11px] text-gray-400">{e.bags || 0} bag{e.bags !== '1' ? 's' : ''} × ₹{e.unit_rate || 0}</p>}
                                {e.rate_type === 'fixed' && <p className="mt-0.5 text-[11px] text-gray-400">Fixed rate</p>}
                              </td>
                              <td className="px-4 py-3 text-sm text-gray-600">{e.from_location || <span className="text-gray-300">—</span>}</td>
                              <td className="px-4 py-3 text-sm text-gray-600">{e.to_location   || <span className="text-gray-300">—</span>}</td>
                              <td className="px-4 py-3 text-right text-sm font-medium text-gray-600">{e.estimated_cost ? fmtRs(Number(e.estimated_cost)) : '—'}</td>
                              <td className="px-4 py-3 text-right text-sm font-bold text-gray-900">{e.actual_cost ? fmtRs(Number(e.actual_cost)) : '—'}</td>
                              <td className="px-4 py-3 text-center">
                                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                                  e.payment_status === 'paid' ? 'bg-green-50 text-green-700' :
                                  e.payment_status === 'reimbursed' ? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-700'
                                }`}>{e.payment_status}</span>
                              </td>
                              <td className="px-4 py-3 text-sm text-gray-600">{v ? v.vendor_name : 'In-house'}</td>
                              <td className="px-4 py-3 text-sm text-gray-600">{fmtDate(e.operational_date || null)}</td>
                              <td className="px-2 py-3">
                                <button onClick={() => removeExpense(e._id)}
                                  className="rounded-lg border border-gray-100 p-1.5 text-gray-300 hover:bg-red-50 hover:text-red-500 hover:border-red-200 transition-colors">
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                            )
                          })}
                        </tbody>
                        <tfoot className="border-t-2 border-gray-200 bg-gray-50">
                          <tr>
                            <td colSpan={3} className="px-4 py-3 text-xs font-bold uppercase tracking-wide text-gray-500">Total</td>
                            <td className="px-4 py-3 text-right text-sm font-bold text-gray-700">{fmtRs(expEstTotal)}</td>
                            <td className="px-4 py-3 text-right text-sm font-bold text-red-600">{fmtRs(expActTotal)}</td>
                            <td colSpan={4} />
                          </tr>
                        </tfoot>
                      </table>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ── TAB: P&L Summary ── */}
              {tab === 'pnl' && (() => {
                const quoteAmt = entryMode === 'manual' ? (Number(manualAmount) || 0) : (selected?.total_amount ?? 0)
                const addl     = Number(additionalCharges) || 0
                const disc     = Number(discount)          || 0
                const tax      = Number(taxAmount)         || 0
                const totalIncome  = quoteAmt + addl - disc + tax
                const totalExpense = expActTotal

                function PLRow({ label, value, bold = false, color = 'text-gray-700' }: { label: string; value: string; bold?: boolean; color?: string }) {
                  return (
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-gray-600">{label}</span>
                      <span className={`text-sm ${bold ? 'font-bold' : 'font-medium'} ${color}`}>{value}</span>
                    </div>
                  )
                }
                return (
                  <div className="space-y-4">
                    {/* Income Breakdown */}
                    <div className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
                      <h3 className="mb-5 text-sm font-bold text-gray-700">Income Breakdown</h3>
                      <div className="space-y-3">
                        <PLRow label="Quote Amount"       value={`₹${(quoteAmt).toLocaleString('en-IN')}`} />
                        <PLRow label="Additional Charges" value={`+ ₹${addl.toLocaleString('en-IN')}`} color="text-green-600" />
                        <PLRow label="Discount"           value={`- ₹${disc.toLocaleString('en-IN')}`} color="text-red-500" />
                        <PLRow label="Tax"                value={`+ ₹${tax.toLocaleString('en-IN')}`}  color="text-blue-600" />
                        <div className="border-t border-gray-100 pt-3">
                          <PLRow label="Total Income" value={`₹${totalIncome.toLocaleString('en-IN')}`} bold />
                        </div>
                      </div>
                    </div>

                    {/* Expense Summary */}
                    <div className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
                      <h3 className="mb-5 text-sm font-bold text-gray-700">Expense Summary</h3>
                      {expenses.length === 0 ? (
                        <p className="text-sm text-gray-400">No expenses recorded.</p>
                      ) : (
                        <div className="space-y-2">
                          {expenses.map(e => (
                            <PLRow key={e._id}
                              label={`${e.expense_type}${e.from_location ? ` (${e.from_location}${e.to_location ? ' → ' + e.to_location : ''})` : ''}`}
                              value={`- ₹${(Number(e.actual_cost) || Number(e.estimated_cost) || 0).toLocaleString('en-IN')}`}
                              color="text-red-500" />
                          ))}
                          <div className="border-t border-gray-100 pt-3">
                            <PLRow label="Total Expense" value={`₹${totalExpense.toLocaleString('en-IN')}`} bold color="text-red-600" />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Net Profit */}
                    {(() => {
                      const net = totalIncome - totalExpense
                      return (
                        <div className={`rounded-2xl border p-6 shadow-sm ${net >= 0 ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'}`}>
                          <div className="flex items-center justify-between">
                            <div>
                              <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Net Profit</p>
                              <p className={`mt-1 text-3xl font-black ${net >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                                {net >= 0 ? '+' : ''}₹{net.toLocaleString('en-IN')}
                              </p>
                            </div>
                            {totalIncome > 0 && (
                              <div className="text-right">
                                <p className="text-xs text-gray-400">Margin</p>
                                <p className={`text-xl font-bold ${net >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                  {((net / totalIncome) * 100).toFixed(1)}%
                                </p>
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })()}

                    <div className="rounded-xl border border-amber-100 bg-amber-50 px-5 py-3 text-xs text-amber-700">
                      P&amp;L figures update in real time from Income Adjustments (Operations tab) and Expenses added above. Final P&amp;L is confirmed after saving the trip sheet.
                    </div>
                  </div>
                )
              })()}

              {/* ── TAB: Activity Log ── */}
              {tab === 'activity' && (
                <div className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
                  <h3 className="mb-5 text-sm font-bold text-gray-700">Activity Log</h3>
                  <ol className="relative border-l border-gray-100 ml-4">
                    <li className="mb-4 ml-5">
                      <span className="absolute -left-2 flex h-4 w-4 items-center justify-center rounded-full border-2 border-white bg-blue-400" />
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-blue-600">Trip Created</p>
                          <p className="mt-0.5 text-xs text-gray-500">Auto-generated on form submission</p>
                          <p className="mt-0.5 text-xs text-gray-400">by admin</p>
                        </div>
                        <span className="shrink-0 text-xs text-gray-400">On create</span>
                      </div>
                    </li>
                  </ol>
                  <p className="mt-4 rounded-xl border border-gray-100 bg-gray-50 px-4 py-3 text-xs text-gray-400">
                    Full activity log with timestamps will be available on the trip sheet detail page after creation.
                  </p>
                </div>
              )}

              {/* Error */}
              {error && (
                <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0" /> {error}
                </div>
              )}

              {/* Create button */}
              <div className="mt-6">
                <button onClick={create} disabled={creating}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-500 py-3 text-sm font-bold text-white hover:bg-orange-600 disabled:opacity-50 transition-colors shadow-sm">
                  {creating
                    ? <><Loader2 className="h-4 w-4 animate-spin" /> Creating Trip Sheet…</>
                    : <><Truck className="h-4 w-4" /> Create Trip Sheet{entryMode === 'select' ? ` for ${selected!.ref_number}` : ' (Manual Entry)'}
                        {routeTemplateId ? ' + Route Template' : ''}
                        {expenses.length > 0 ? ` + ${expenses.length} Expense${expenses.length !== 1 ? 's' : ''}` : ''}</>
                  }
                </button>
                <p className="mt-2 text-center text-xs text-gray-400">All fields can be updated later from the trip sheet detail page.</p>
              </div>

            </div>
          )}
        </div>

      </div>
    </>
  )
}
