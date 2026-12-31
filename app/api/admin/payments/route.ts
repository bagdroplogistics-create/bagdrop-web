import { collectProofFiles, type ProofFile } from '@/lib/payment-proof-files'
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { requireAdmin, getAdminRole } from '@/lib/admin-auth'
import { STATUS_ORDER } from '@/lib/lifecycle-notifications'
import { recomputeBookingPaymentStatus } from '@/lib/payment-status'
import { resolveCustomerTitle, DEFAULT_TITLE } from '@/lib/constants'
import { nextPaymentId } from '@/lib/number-series'
import { sendPaymentReceiptAcknowledgment } from '@/lib/payment-receipt-notification'
import { firstDateYearProblem } from '@/lib/date-guard'

// Confirmed-or-later bookings that have no matching row in `payments` at all
// show up here as "no payment logged" — same slice used by
// app/api/admin/reports/operations/route.ts and the Payment report.
const CONFIRMED_ONWARD_STATUSES = STATUS_ORDER.slice(STATUS_ORDER.indexOf('confirmed'))
const CONFIRMED_ONWARD_LIST = CONFIRMED_ONWARD_STATUSES.join(',')

// Founder-reported 2026-09-07: Sachin Patel's ₹7,140 inquiry was missing
// from the Payments tab in EVERY month, not just misfiled into the wrong
// one — root cause was here, not in resolveReportingMonthDate(). "Admin
// Approve" (doAdminApprove() in the Booking Workflow page) sets
// status='payment_approved' + approved_without_payment=true and NEVER
// creates a `payments` row — that's the literal "Skybird approved without
// payment" case this function's header comment already describes. But
// 'payment_approved' sits BEFORE 'confirmed' in STATUS_ORDER, so the old
// `.in('status', CONFIRMED_ONWARD_STATUSES)` filter excluded it from even
// being a *candidate* for synthesis — no real payment row, not eligible for
// a synthetic one either, so the booking simply never appeared, in any
// month, until someone manually advanced it to 'confirmed'. Booking-
// workflow status and payment status are deliberately independent in this
// codebase (see lib/payment-status.ts's module comment) — a booking whose
// payment_status already reflects real money movement ('paid') or an
// explicit no-payment approval ('approved_pending') belongs on the Payments
// tab regardless of which workflow step it's stalled at. This OR's that in
// alongside the original confirmed-onward slice rather than replacing it,
// so nothing that worked before stops working.
const PAID_WITHOUT_LEDGER_ROW_STATUSES = ['paid', 'approved_pending']

interface PaymentRecord {
  id: string; payment_id: string; booking_id: string | null
  title?: string | null
  customer_name: string; customer_phone: string; amount: number
  payment_method: string; payment_status: string; payment_reference: string | null
  notes: string | null; verified_by: string | null; verified_at: string | null
  refund_amount: number | null; created_at: string
  is_synthetic?: boolean
  // Added to match Zoho Books' Payments Received columns (Invoice#, Unused
  // Amount) — both computed below in GET, never stored on the payments
  // table itself. invoice_number is resolved via the shared booking_id
  // (invoices.payment_id exists on the table but nothing that creates an
  // invoice ever sets it, so booking_id is the only reliable link).
  invoice_number?: string | null
  unused_amount?: number
  // Founder-reported 2026-09-16 (Ms. Kanak, BDP-2026-0017): a ₹78,750
  // payment genuinely collected on 9 Sept 2026 (an advance for a December
  // pickup) was showing under September in the Payments tab's Monthly
  // Breakdown. Confirmed with the founder: the Date column itself is
  // correct (that IS when the money came in — created_at/Payment Date
  // stays exactly as-is for display, editing, and the receipt), but
  // Month-wise Payment Received should report by the booking's own
  // pickup/operational month, not by when the payment happened to be
  // logged — an advance paid months early should count toward the month
  // of the job it's for. This is computed below via
  // resolveReportingMonthDate() against the linked booking (same
  // completed_month_override ?? pickup_date precedence already used for
  // synthetic booking-derived rows and every other "which month does this
  // booking belong to" figure in this codebase — see that function's own
  // comment), and consumed only by the frontend's Monthly
  // Breakdown/month-filter grouping — never by the Date column itself.
  reporting_month_date?: string
}


// Bookings can reach a confirmed/paid state (e.g. "Mark Payment Received" in
// the quote view page, or the Skybird "approved without payment" path)
// entirely by patching bookings.payment_status directly — neither flow
// creates a row in `payments`. That left this page unable to show a large
// chunk of real payment activity, since it only ever queried `payments`.
// This synthesizes a payment-shaped row (id prefixed "booking:") for every
// confirmed-or-later booking that has no matching payments.booking_id, so
// the page (and its Total/Collected/Pending/Refunded cards) reflects every
// confirmed booking, not just the ones formally logged via Record Payment.
// Synthetic rows are display-only -- see the frontend for why Verify/Refund
// are disabled for them (there's no real payments.id to act on yet).
// Resolves which real column a booking's operational "reporting month"
// comes from — completed_month_override (a nullable manual escape hatch,
// see COMPLETED_MONTH_OVERRIDE_MIGRATION.sql) if an admin has explicitly
// set one, otherwise pickup_date. Falls back to created_at only if a
// booking is missing pickup_date too (extremely rare — pickup_date is
// always present on a real booking).
//
// IMPORTANT — delivery_date is deliberately NOT used here, even though an
// earlier version of this fix used it. Founder-reported 2026-09-07: Hetals
// Homemade Pvt Ltd (picked up 29 Jul, delivered 1 Aug) showed up in August
// instead of July once delivery_date was consulted first — the exact
// regression app/api/admin/dashboard-analytics/route.ts already documents
// hitting and reverting for the same reason ("a booking belongs to the
// month it was picked up/actioned, not whichever month delivery happened
// to land in"). pickup_date is this codebase's established source of truth
// for which month a completed/operational booking counts toward; keep this
// in sync with that file's logic rather than re-deriving it differently
// here.
function resolveReportingMonthDate(b: { pickup_date: string | null; delivery_date?: string | null; completed_month_override?: string | null; created_at: string }): string {
  return b.completed_month_override ?? b.pickup_date ?? b.created_at
}

async function fetchUnloggedBookingPayments(existingBookingIdsP: Promise<Set<string>>): Promise<PaymentRecord[]> {
  type Row = { id: string; tracking_id: string; status: string; title: string | null; customer_name: string | null; customer_phone: string | null; total_amount: number | null; payment_status: string | null; payment_method: string | null; created_at: string; pickup_date: string | null; completed_month_override: string | null }

  // completed_month_override may not exist yet on this database — see
  // COMPLETED_MONTH_OVERRIDE_MIGRATION.sql and the identical defensive
  // pattern in app/api/admin/dashboard-analytics/route.ts. Falls back to a
  // query without it (pickup_date-only bucketing) rather than erroring.
  let rows: Row[] = []
  {
    const primary = await supabaseAdmin
      .from('bookings')
      .select('id, tracking_id, status, title, customer_name, customer_phone, total_amount, payment_status, payment_method, created_at, pickup_date, completed_month_override')
      .or(`status.in.(${CONFIRMED_ONWARD_LIST}),payment_status.in.(${PAID_WITHOUT_LEDGER_ROW_STATUSES.join(',')})`)
      // Test Mode bookings must never surface as a synthetic "no payment
      // logged yet" row — founder-reported 2026-09-05: a dummy test group
      // booking (Monali Patel, GBL-2026-0001) was showing up here with its
      // full amount as an "Approved (Unpaid)" line item.
      .eq('is_test', false)
      .limit(5000)
    if (primary.error?.message?.includes('completed_month_override')) {
      const fallback = await supabaseAdmin
        .from('bookings')
        .select('id, tracking_id, status, title, customer_name, customer_phone, total_amount, payment_status, payment_method, created_at, pickup_date')
        .or(`status.in.(${CONFIRMED_ONWARD_LIST}),payment_status.in.(${PAID_WITHOUT_LEDGER_ROW_STATUSES.join(',')})`)
        .eq('is_test', false)
        .limit(5000)
      if (fallback.error) {
        console.warn('[admin/payments] unlogged-booking-payments query failed (non-fatal):', fallback.error.message)
        return []
      }
      rows = (fallback.data ?? []).map(b => ({ ...b, completed_month_override: null })) as unknown as Row[]
    } else if (primary.error) {
      console.warn('[admin/payments] unlogged-booking-payments query failed (non-fatal):', primary.error.message)
      return []
    } else {
      rows = (primary.data ?? []) as unknown as Row[]
    }
  }

  const existingBookingIds = await existingBookingIdsP
  return rows
    .filter(b => !existingBookingIds.has(b.id))
    .map(b => ({
      id:                `booking:${b.id}`,
      payment_id:        b.tracking_id,
      booking_id:        b.id,
      title:             b.title,
      customer_name:     b.customer_name ?? 'Unknown',
      customer_phone:    b.customer_phone ?? '',
      amount:            Number(b.total_amount) || 0,
      payment_method:    b.payment_method ?? 'upi',
      payment_status:    b.payment_status ?? 'pending',
      payment_reference: null,
      notes:             'Confirmed booking — no payment logged yet',
      verified_by:       null,
      verified_at:       null,
      refund_amount:     null,
      // This row has no real logged transaction (no `payments` record at
      // all — that's the whole reason it's synthesized here), so there is
      // no real payment_date/created_at to reflect a payment event. Founder-
      // reported 2026-09-05 (Anuj Shah / Jaydev Patel / Sachin Patel's
      // ₹7,140 inquiry): these bookings were using the booking's own
      // created_at (i.e. the INQUIRY date), which silently misfiled any
      // booking whose pickup fell in a different month than its inquiry.
      // See resolveReportingMonthDate() above for why this is pickup_date/
      // completed_month_override, not delivery_date.
      created_at:        resolveReportingMonthDate(b),
      is_synthetic:      true,
    }))
}

export async function GET(req: NextRequest) {
  if (!requireAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = req.nextUrl
  const status     = searchParams.get('status')
  const search     = searchParams.get('search')
  // Booking Workflow's Outstanding Amount calculation (spec item 14) —
  // when set, returns only this booking's real payments rows (skips the
  // synthetic-row merge below entirely, since that's only meant for the
  // all-bookings Payments tab view, not a single booking's ledger).
  const bookingId  = searchParams.get('booking_id')
  const page   = parseInt(searchParams.get('page') ?? '1', 10)
  const limit  = parseInt(searchParams.get('limit') ?? '50', 10)
  const offset = (page - 1) * limit

  if (bookingId) {
    const { data, error } = await supabaseAdmin
      .from('payments')
      .select('*')
      .eq('booking_id', bookingId)
      .order('created_at', { ascending: false })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ payments: data ?? [], total: data?.length ?? 0, page: 1, limit: data?.length ?? 0 })
  }

  // Fetch every real payment row (uncapped by page/limit here — the merge
  // with synthetic booking-derived rows happens in-memory below, then the
  // combined list is paginated). Admin-tool volumes only, same .limit(5000)
  // ceiling used by the detailed-reports route.
  let query = supabaseAdmin.from('payments').select('*').order('created_at', { ascending: false }).limit(5000)
  if (status && status !== 'all') query = query.eq('payment_status', status)
  if (search) query = query.or(`customer_name.ilike.%${search}%,customer_phone.ilike.%${search}%,payment_id.ilike.%${search}%`)

  // `payments` has no is_test column of its own — a payment tied to a Test
  // Mode booking is only excludable by cross-referencing booking_id, so
  // fetch the set of test booking ids up front and filter against it below.
  // The unlogged-booking query now runs IN PARALLEL with the payments query (it used to wait for
  // it), roughly halving load time. It only needs the payments' booking ids at the final filter step.
  let resolveExisting: (s: Set<string>) => void = () => {}
  const existingP = new Promise<Set<string>>(res => { resolveExisting = res })
  const syntheticP = fetchUnloggedBookingPayments(existingP)
  const [{ data, error }, { data: testBookingRows }] = await Promise.all([
    query,
    supabaseAdmin.from('bookings').select('id').eq('is_test', true),
  ])
  if (error) resolveExisting(new Set())
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const testBookingIds = new Set((testBookingRows ?? []).map(b => b.id as string))

  // ── Hide a redundant payment-proof upload once a real payment also
  // exists for the same booking (2026-08-26, founder-reported: an approved
  // proof and a manually-recorded payment for the same money both showing
  // as separate rows here). First cut only hid the upload row when IT was
  // 'paid' — but a founder screenshot showed the same visual duplicate
  // with the upload row sitting at 'refunded' instead (BDP-2026-0007
  // upload/refunded + BDP-2026-0006 UPI/paid, both ₹5,250): someone had
  // already refunded the redundant upload row as a manual cleanup attempt,
  // and it STILL looked like two payments for the same money. The upload
  // row's own status was never really the point — once a real (non-upload)
  // PAID payment exists for a booking, that upload row is proof-only
  // documentation, not an independent financial event, no matter what
  // status it's since been moved to (paid, refunded, rejected, still
  // pending). So: hide EVERY upload-method row for a booking the moment a
  // real paid payment exists for it, regardless of the upload row's own
  // status. Nothing is deleted — the proof (proof_url/proof_type) and its
  // full history stay intact in the database and reachable from the
  // Booking Workflow page; it just never appears as a second line item
  // here once a real payment covers it.
  const rawPayments = ((data ?? []) as unknown as PaymentRecord[])
    .filter(p => !p.booking_id || !testBookingIds.has(p.booking_id))
  const byBookingId = new Map<string, PaymentRecord[]>()
  for (const p of rawPayments) {
    if (!p.booking_id) continue
    const list = byBookingId.get(p.booking_id) ?? []
    list.push(p)
    byBookingId.set(p.booking_id, list)
  }
  const redundantUploadIds = new Set<string>()
  for (const group of byBookingId.values()) {
    if (group.length < 2) continue
    const hasRealPaid = group.some(p => p.payment_method !== 'upload' && p.payment_status === 'paid')
    if (hasRealPaid) {
      for (const p of group) {
        if (p.payment_method === 'upload') redundantUploadIds.add(p.id)
      }
    }
  }
  const realPayments = rawPayments.filter(p => !redundantUploadIds.has(p.id))
  const existingBookingIds = new Set(realPayments.map(p => p.booking_id).filter((id): id is string => !!id))

  resolveExisting(existingBookingIds)
  let synthetic = await syntheticP
  if (status && status !== 'all') synthetic = synthetic.filter(p => p.payment_status === status)
  if (search) {
    const s = search.toLowerCase()
    synthetic = synthetic.filter(p =>
      p.customer_name.toLowerCase().includes(s) ||
      p.customer_phone.toLowerCase().includes(s) ||
      p.payment_id.toLowerCase().includes(s))
  }

  const merged = [...realPayments, ...synthetic].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  const page_ = merged.slice(offset, offset + limit)

  // Invoice# + Unused Amount — matches Zoho Books' Payments Received
  // columns. Resolved via booking_id (the reliable link — see the
  // PaymentRecord comment above) only for the page actually being
  // returned, not the full merged list, since this is purely a display
  // enrichment.
  const pageBookingIds = [...new Set(page_.map(p => p.booking_id).filter((id): id is string => !!id))]
  let invoiceByBooking: Record<string, { invoice_number: string; total_amount: number }> = {}
  let bookingTotalById: Record<string, number> = {}
  // pickup_date/completed_month_override — for reporting_month_date below
  // (Month-wise Payment Received grouping; see the PaymentRecord field's
  // own comment).
  let bookingReportingById: Record<string, { pickup_date: string | null; completed_month_override: string | null; tracking_id?: string | null }> = {}
  if (pageBookingIds.length > 0) {
    // Speed: the page can hold thousands of booking ids (the Payments tab asks for everything), and a
    // single .in() with that many uuids makes an enormous request URL that is slow or silently fails.
    // Query in chunks of 100, all chunks in parallel.
    const chunks: string[][] = []
    for (let i = 0; i < pageBookingIds.length; i += 100) chunks.push(pageBookingIds.slice(i, i + 100))
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const inChunks = async (table: string, cols: string, col: string): Promise<{ data: any[] }> => {
      const parts = await Promise.all(chunks.map(c => Promise.resolve(supabaseAdmin.from(table).select(cols).in(col, c))))
      return { data: parts.flatMap(r => r.data ?? []) }
    }
    const [{ data: invRows }, { data: bkRows }] = await Promise.all([
      inChunks('invoices', 'booking_id, invoice_number, total_amount', 'booking_id'),
      // Founder-reported 2026-09-16 (BDA-2026-0090): a ₹9,030 payment
      // (matching the booking's full, CURRENT total_amount) showed
      // "Unused Amount ₹1,890" because that booking's invoice had been
      // generated earlier at ₹7,140 and never regenerated after the
      // booking's total was later increased (e.g. an extra bag added).
      // The invoice row is a snapshot taken at Generate-Invoice time — it
      // can go stale the moment a booking's total_amount changes after
      // that, while the payment amount (mirroring the booking's live
      // total, real or synthetic) does not. bookings.total_amount is this
      // app's live source of truth (same reasoning the dashboard/Payments
      // Outstanding figures already use it, not a cached invoice figure),
      // so it's fetched here too and preferred as the "how much of this
      // payment is actually accounted for" ceiling whenever a booking is
      // linked. Also carries pickup_date/completed_month_override, reused
      // for reporting_month_date below — one fetch covers both needs.
      inChunks('bookings', 'id, tracking_id, total_amount, pickup_date, completed_month_override', 'id'),
    ])
    invoiceByBooking = Object.fromEntries(
      (invRows ?? []).map(i => [i.booking_id as string, { invoice_number: i.invoice_number as string, total_amount: Number(i.total_amount ?? 0) }])
    )
    bookingTotalById = Object.fromEntries(
      (bkRows ?? []).map(b => [b.id as string, Number(b.total_amount ?? 0)])
    )
    bookingReportingById = Object.fromEntries(
      (bkRows ?? []).map(b => [b.id as string, { pickup_date: (b.pickup_date as string | null) ?? null, completed_month_override: (b.completed_month_override as string | null) ?? null, tracking_id: (b.tracking_id as string | null) ?? null }])
    )
  }

  // Booking-workflow payment-proof screenshots are stored on the hidden 'upload'
  // rows (see the hide-redundant block above). Surface them on the paid row of the same booking.
  // Matched on proof_url, not payment_method: an 'upload' row that was converted into the
  // real payment becomes 'upi'/'cash' but keeps its screenshots.
  const proofByBooking: Record<string, ProofFile[]> = {}
  if (pageBookingIds.length > 0) {
    const uploadRows: { booking_id: string; payment_method: string | null; proof_url: string | null; proof_type: string | null; proof_urls: { url: string; type?: string; name?: string }[] | null; attachments: { url: string; filename?: string; type?: string }[] | null }[] = []
    for (let i = 0; i < pageBookingIds.length; i += 100) {
      const { data: rows } = await supabaseAdmin.from('payments')
        .select('booking_id, payment_method, proof_url, proof_type, proof_urls, attachments')
        .in('booking_id', pageBookingIds.slice(i, i + 100))
        .not('proof_url', 'is', null)
      uploadRows.push(...((rows ?? []) as typeof uploadRows))
    }
    const grouped = new Map<string, typeof uploadRows>()
    for (const r of uploadRows) {
      const list = grouped.get(r.booking_id) ?? []
      list.push(r)
      grouped.set(r.booking_id, list)
    }
    for (const [bid, rows] of grouped) proofByBooking[bid] = collectProofFiles(rows)
  }

  const enriched = page_.map(p => {
    const inv = p.booking_id ? invoiceByBooking[p.booking_id] : undefined
    // Ceiling for "how much of this payment has actually been applied":
    // prefer the linked booking's live total_amount (never stale — see
    // above); fall back to the invoice's own total only for a standalone
    // manual invoice with no booking_id behind it. No booking AND no
    // invoice: the whole payment is "unused" (not applied against
    // anything), matching Zoho's own definition.
    const ceiling = p.booking_id && bookingTotalById[p.booking_id] != null
      ? bookingTotalById[p.booking_id]
      : inv?.total_amount
    const unused_amount = ceiling == null
      ? Number(p.amount)
      : Math.max(0, Number(p.amount) - ceiling)
    // reporting_month_date — see the PaymentRecord field's own comment.
    // completed_month_override ?? pickup_date, falling back to this
    // payment's own created_at only when the linked booking is missing
    // both (or there's no linked booking at all — a standalone manual
    // invoice payment).
    const reporting = p.booking_id ? bookingReportingById[p.booking_id] : undefined
    const reporting_month_date = reporting?.completed_month_override ?? reporting?.pickup_date ?? p.created_at
    return {
      ...p, invoice_number: inv?.invoice_number ?? null, unused_amount, reporting_month_date,
      pickup_date: reporting?.pickup_date ?? null,
      // For the Edit window: which booking this counts under, and why it lands in that month.
      booking_tracking_id: reporting?.tracking_id ?? null,
      proof_files: p.booking_id ? (proofByBooking[p.booking_id] ?? []) : [],
      month_source: !p.booking_id ? 'payment_date'
        : reporting?.completed_month_override ? 'month_override'
        : reporting?.pickup_date ? 'pickup_date' : 'payment_date',
    }
  })

  return NextResponse.json({ payments: enriched, total: merged.length, page, limit })
}

export async function POST(req: NextRequest) {
  if (!requireAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  // Same 'verified_by' stamping convention as app/api/admin/payments/[id]/
  // route.ts's PATCH handler — added here too (2026-09-08) so a payment
  // recorded directly as 'paid' via this route (Mark Payment Received /
  // Record Payment) gets a real Approval Status on its receipt, instead of
  // only ever being set for the separate proof-upload-verification path.
  const role = getAdminRole(req)

  const body = await req.json().catch(() => null)
  if (!body?.customer_name || !body?.amount) {
    return NextResponse.json({ error: 'customer_name and amount required' }, { status: 400 })
  }

  // Convert empty strings to null for UUID columns — PostgreSQL rejects ""
  const bookingId = (body.booking_id ?? '').toString().trim() || null

  // Payment Date — from the new Zoho-style Record Payment form (see
  // supabase/migrations/20260818b_payments_zoho_fields.sql). Written to
  // BOTH the dedicated payment_date column AND created_at, so every
  // existing read path that already displays/sorts by created_at (the
  // Payments table's Date column, the Payment Receipt panel's "Payment
  // Date" field) shows the admin-entered date with no further changes —
  // created_at otherwise defaults to "now" as before when omitted.
  const paymentDate = (body.payment_date ?? '').toString().trim() || null
  const dateProblem = firstDateYearProblem({ 'Payment date': paymentDate })
  if (dateProblem) return NextResponse.json({ error: dateProblem }, { status: 400 })

  // ── Convert-not-duplicate guard (2026-08-26 fix) ────────────────────────
  // A customer's payment-proof screenshot can be uploaded and approved
  // (payment_method 'upload', payment_status 'paid' via app/api/admin/
  // bookings/[id]/payment-proof/route.ts and the Accounts verification
  // link) independently of — and before — anyone using THIS route
  // (Booking Workflow's "Mark Payment Received", or the Payments tab's own
  // Record Payment form) to log the same real-world payment. Because
  // countsTowardTotalPaid deliberately excludes 'upload' rows from the
  // ledger sum (lib/payment-ledger.ts, by design — a proof upload alone
  // was never meant to BE the ledger entry), the booking's outstanding
  // balance still shows the full amount as owed even after that proof is
  // approved. That used to mean a second, genuinely redundant 'paid' row
  // got inserted here for the exact same money — two separate line items
  // in the Payments tab for one real payment (founder-reported:
  // BDP-2026-0008/0009 and BDP-2026-0006/0007, both pairs same customer,
  // same amount, same day). Fix: when this request is recording a 'paid'
  // payment for a booking that has exactly one still-unconverted approved
  // upload payment, UPGRADE that existing row into the real ledger entry
  // instead of inserting a new one — same payment, same row id, now
  // correctly counted. Only triggers for payment_status 'paid' (a merely
  // 'pending' record here is a distinct in-progress payment, not a
  // confirmation of the proof already on file, so it inserts normally).
  // More than one matching upload row is deliberately left alone (falls
  // through to a normal insert) rather than guessing which one to convert.
  if (bookingId && (body.payment_status ?? 'pending') === 'paid') {
    // Every 'paid' row for this booking — not just upload ones. Only
    // convert when the upload row is the ONLY 'paid' payment on file
    // (nothing else already recorded this money). If a real, non-upload
    // 'paid' row already exists too, converting the upload row here would
    // just shift the duplicate instead of removing it — that combination
    // needs the dedicated cleanup route (app/api/admin/payments/
    // fix-duplicate-uploads/route.ts) or manual review, not a silent
    // overwrite here, so it falls through to a normal insert instead.
    const { data: existingPaid } = await supabaseAdmin
      .from('payments')
      .select('id, payment_method, amount, created_at')
      .eq('booking_id', bookingId)
      .eq('payment_status', 'paid')
    const existingUploads = (existingPaid ?? []).filter(p => p.payment_method === 'upload')
    const existingNonUploads = (existingPaid ?? []).filter(p => p.payment_method !== 'upload')

    // ── Duplicate-resubmission guard — founder-reported 2026-09-16
    // (BDP-2026-0028 and BDP-2026-0029, ₹10,500 each, both for BDA-2026-0188,
    // 17 minutes apart): the customer got the Payment Received WhatsApp +
    // email receipt TWICE for one real payment. Root cause: a real,
    // non-upload 'paid' row already existed for this booking, and a second
    // "Mark Payment Received"/Record Payment submission for the exact same
    // amount created a second, genuinely duplicate 'paid' row — each row
    // correctly triggers its own receipt (sendPaymentReceiptAcknowledgment's
    // idempotency is PER PAYMENT ROW, by design, so it can't catch this; the
    // bug is two rows existing at all, not the same row being notified
    // twice). Two installments landing minutes apart for an identical round
    // amount is never a coincidence in practice — it's the same real-world
    // payment being recorded a second time (stale on-screen Outstanding
    // Amount after the first submission, a second admin/tab acting on the
    // same booking, etc.). Guard: if a real 'paid' payment for this exact
    // amount already exists for this booking within the last 30 minutes,
    // reuse it instead of inserting a new row / sending a second receipt.
    // Centralized here (not in the frontend) so both callers — the Booking
    // Workflow's "Mark Payment Received" button and the Payments tab's own
    // Record Payment modal — get the same protection, matching this
    // route's existing "server decides, one place" convention (see the
    // convert-guard right below).
    const DUPLICATE_PAID_WINDOW_MS = 30 * 60 * 1000
    const requestedAmount = Number(body.amount)
    const likelyDuplicate = existingNonUploads.find(p =>
      Math.abs(Number(p.amount) - requestedAmount) < 0.01 &&
      Date.now() - new Date(p.created_at).getTime() < DUPLICATE_PAID_WINDOW_MS
    )
    if (likelyDuplicate) {
      console.warn(`[payments POST] Likely duplicate 'paid' submission for booking ${bookingId} (₹${requestedAmount}, within 30 min of existing payment ${likelyDuplicate.id}) — reusing the existing row instead of creating a new one / resending the receipt`)
      const { data: existingFull } = await supabaseAdmin.from('payments').select('*').eq('id', likelyDuplicate.id).maybeSingle()
      return NextResponse.json({ payment: existingFull ?? likelyDuplicate, duplicate: true }, { status: 200 })
    }

    if (existingUploads.length === 1 && existingNonUploads.length === 0) {
      // Opportunistically correct the title too, if this request carries a
      // better one than whatever the original upload row defaulted to.
      const convertTitleRaw = resolveCustomerTitle(body.title, body.customer_name)
      const convertTitle = convertTitleRaw === 'M/S' ? DEFAULT_TITLE : convertTitleRaw
      const { data: converted, error: convertErr } = await supabaseAdmin
        .from('payments')
        .update({
          amount:             Number(body.amount),
          title:              convertTitle,
          payment_method:     body.payment_method ?? 'upi',
          payment_reference:  body.payment_reference?.trim() || null,
          notes:              body.notes?.trim() || 'Confirmed — converted from an approved payment-proof upload (no duplicate entry created)',
          verified_by:        role,
          verified_at:        new Date().toISOString(),
          ...(paymentDate ? { payment_date: paymentDate, created_at: new Date(paymentDate + 'T12:00:00').toISOString() } : {}),
          ...(body.bank_charges != null && body.bank_charges !== '' ? { bank_charges: Number(body.bank_charges) } : {}),
          ...(body.tds_deducted ? { tds_deducted: true, tds_amount: body.tds_amount != null && body.tds_amount !== '' ? Number(body.tds_amount) : null } : {}),
        })
        .eq('id', existingUploads[0].id)
        .select()
        .single()

      if (!convertErr && converted) {
        await supabaseAdmin.from('bookings').update({
          payment_method:    body.payment_method ?? 'upi',
          payment_reference: body.payment_reference?.trim() || null,
        }).eq('id', bookingId)
        await recomputeBookingPaymentStatus(bookingId)
        // Payment Acknowledgement + Receipt — Founder-reported 2026-09-08
        // (BDA-2026-0160): this "Mark Payment Received" / Record Payment
        // path previously never sent a customer-facing receipt at all,
        // even though it's exactly where a real, approved payment amount
        // gets recorded — only the separate payment-proof-upload
        // verification path (app/api/admin/payments/[id]/route.ts) did.
        // That gap is what let a genuinely redundant $0 verification-only
        // proof become the ONLY receipt a customer ever got for their real
        // payment. Wired in here too now, using this row's own real
        // amount — sendPaymentReceiptAcknowledgment already no-ops safely
        // for a non-'paid' status or a $0 amount, so this is a safe
        // addition for every other call site too.
        if (body.admin_approve !== true) await sendPaymentReceiptAcknowledgment(converted.id)
        return NextResponse.json({ payment: converted, converted: true }, { status: 200 })
      }
      // Update failed for some reason (e.g. race) — fall through and
      // insert normally rather than silently dropping the payment.
      if (convertErr) console.error('[payments POST] convert-existing-upload failed, inserting new row instead:', convertErr.message)
    }
  }

  const paymentId = await nextPaymentId()

  // Resolve a real title instead of letting the payments.title column
  // silently fall back to its DB default ('Mr.' — see supabase/migrations/
  // 20260801_customer_title_COMPLETE_run_this.sql) for every new row. Uses
  // whatever title the caller supplied (e.g. an explicit selection, or a
  // customer-search result's title) if valid, otherwise guesses from the
  // name — see lib/constants.ts's resolveCustomerTitle for the precedence.
  // payments_title_check only allows 'Mr.'/'Mrs.'/'Ms.' (unlike TITLE_OPTIONS,
  // which also has 'M/S' for business bookings) — clamp so a business
  // customer's payment never fails the insert on a constraint violation.
  const resolvedTitleRaw = resolveCustomerTitle(body.title, body.customer_name)
  const resolvedTitle = resolvedTitleRaw === 'M/S' ? DEFAULT_TITLE : resolvedTitleRaw

  const { data, error } = await supabaseAdmin.from('payments').insert({
    payment_id:        paymentId,
    booking_id:        bookingId,
    title:             resolvedTitle,
    customer_name:     body.customer_name.trim(),
    customer_phone:    body.customer_phone?.trim() ?? '',
    amount:            Number(body.amount),
    payment_method:    body.payment_method ?? 'upi',
    payment_status:    body.payment_status ?? 'pending',
    payment_reference: body.payment_reference?.trim() || null,
    notes:             body.notes?.trim() || null,
    payment_date:       paymentDate,
    ...(paymentDate ? { created_at: new Date(paymentDate + 'T12:00:00').toISOString() } : {}),
    bank_charges:       body.bank_charges != null && body.bank_charges !== '' ? Number(body.bank_charges) : 0,
    tds_deducted:       !!body.tds_deducted,
    tds_amount:         body.tds_deducted && body.tds_amount != null && body.tds_amount !== '' ? Number(body.tds_amount) : null,
    ...((body.payment_status ?? 'pending') === 'paid' ? { verified_by: role, verified_at: new Date().toISOString() } : {}),
  }).select().single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Link payment method/reference back to the booking, and recompute its
  // derived payment_status from the full ledger (Total Paid vs Total Amount
  // — see lib/payment-status.ts). This used to blindly overwrite
  // bookings.payment_status with whatever status this one new payment was
  // created with, which broke multi-payment/partial-payment accounting: a
  // 2nd installment created as 'paid' would stomp a correctly-computed
  // 'partially_paid' from the total, and a 3rd payment logged as merely
  // 'pending' would wipe out an already-'paid' booking back to pending.
  if (bookingId && data) {
    await supabaseAdmin.from('bookings').update({
      payment_method:    body.payment_method ?? 'upi',
      payment_reference: body.payment_reference?.trim() || null,
    }).eq('id', bookingId)
    await recomputeBookingPaymentStatus(bookingId)
  }

  // Payment Acknowledgement + Receipt — see the matching comment on the
  // convert-branch above. Only fires when this fresh row was recorded
  // directly as 'paid' (the common "Mark Payment Received" case); a
  // 'pending' manual entry correctly sends nothing yet.
  // admin_approve === true: "Admin Approve (no customer notification)" —
  // record the payment silently, no receipt to the customer.
  if (data && data.payment_status === 'paid' && body.admin_approve !== true) {
    await sendPaymentReceiptAcknowledgment(data.id)
  }

  // Receipt hand-off info for the admin UI (same shape as PATCH /api/admin/payments/[id]):
  // international customers can't get the automatic WhatsApp, so the UI opens WhatsApp Web with
  // the receipt message + PDF link when receipt_whatsapp_status !== 'sent'.
  let receipt: Record<string, unknown> | null = null
  if (data && data.payment_status === 'paid' && body.admin_approve !== true) {
    const { data: r } = await supabaseAdmin
      .from('payments')
      .select('payment_id, amount, receipt_pdf_url, receipt_whatsapp_status, receipt_whatsapp_error, customer_name, booking_id')
      .eq('id', data.id)
      .maybeSingle()
    if (r) {
      let trackingId: string | null = null
      if (r.booking_id) {
        const { data: bk } = await supabaseAdmin.from('bookings').select('tracking_id').eq('id', r.booking_id).maybeSingle()
        trackingId = bk?.tracking_id ?? null
      }
      receipt = { ...r, tracking_id: trackingId }
    }
  }

  return NextResponse.json({ payment: data, receipt }, { status: 201 })
}
