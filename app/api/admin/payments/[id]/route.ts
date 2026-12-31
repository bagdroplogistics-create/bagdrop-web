import { collectProofFiles, type ProofFile } from '@/lib/payment-proof-files'
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { requireAdmin, getAdminRole } from '@/lib/admin-auth'
import { sendLifecycleWhatsApp, isForwardMove } from '@/lib/lifecycle-notifications'
import { recomputeBookingPaymentStatus } from '@/lib/payment-status'
import { sendPaymentReceiptAcknowledgment } from '@/lib/payment-receipt-notification'
import { sendBondOnConfirmed } from '@/lib/indemnity-send'
import { firstDateYearProblem } from '@/lib/date-guard'

// Booking statuses from which an approved payment verification should
// auto-advance the workflow to 'confirmed'. Matches the gate the Payment
// Proof & Verification card itself uses in the Booking Workflow page
// (atStatus('payment_received', 'payment_approved')) — those are the only
// two statuses where a payment can be pending verification in the first
// place, so they're the only two this ever fires from.
const AUTO_CONFIRM_FROM_STATUSES = ['payment_received', 'payment_approved']

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!requireAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { id } = await params

  const { data, error } = await supabaseAdmin.from('payments').select('*').eq('id', id).single()
  if (error) return NextResponse.json({ error: error.message }, { status: 404 })

  // Enrichment for the Payment Receipt detail view (Zoho Books "Payments
  // Received" receipt layout — see app/(admin)/admin/payments/page.tsx's
  // PaymentReceiptPanel): the invoice this payment was applied against (if
  // any, resolved via booking_id — same reliable link GET /api/admin/
  // payments's list already uses for its Invoice#/Unused Amount columns),
  // plus the customer's billing address for the "Received From" block
  // (invoice.customer_address first, falling back to the booking's pickup
  // address — a payment row itself has no address field of its own).
  type LinkedInvoice = { invoice_number: string; invoice_date: string | null; total_amount: number; customer_address: string | null }
  let invoice: LinkedInvoice | null = null
  let bookingPickupAddress: string | null = null
  if (data.booking_id) {
    const [{ data: inv }, { data: booking }] = await Promise.all([
      supabaseAdmin
        .from('invoices')
        .select('invoice_number, invoice_date, total_amount, customer_address')
        .eq('booking_id', data.booking_id)
        .maybeSingle(),
      supabaseAdmin
        .from('bookings')
        .select('pickup_address')
        .eq('id', data.booking_id)
        .maybeSingle(),
    ])
    invoice = (inv as LinkedInvoice | null) ?? null
    bookingPickupAddress = booking?.pickup_address ?? null
  }

  // Same unused-amount definition as the list route: no invoice yet = the
  // whole payment is unused; invoice exists and covers it = fully applied;
  // invoice exists but is smaller than the payment = the difference.
  const unused_amount = !invoice
    ? Number(data.amount)
    : Math.max(0, Number(data.amount) - Number(invoice.total_amount))

  // Booking-workflow payment-proof screenshots for this booking (see the list route).
  let proof_files: ProofFile[] = []
  if (data.booking_id) {
    const { data: uploads } = await supabaseAdmin.from('payments')
      .select('payment_method, proof_url, proof_type, proof_urls, attachments')
      .eq('booking_id', data.booking_id)
      .not('proof_url', 'is', null)
    proof_files = collectProofFiles(uploads ?? [])
  }

  return NextResponse.json({
    payment: data,
    invoice,
    customer_address: invoice?.customer_address ?? bookingPickupAddress ?? null,
    unused_amount,
    proof_files,
  })
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const role = getAdminRole(req)
  if (!role) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body   = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'Invalid body' }, { status: 400 })

  const dateProblem = firstDateYearProblem({ 'Payment date': body.payment_date })
  if (dateProblem) return NextResponse.json({ error: dateProblem }, { status: 400 })

  // 'amount' — Founder-reported 2026-09-08: a payment-proof upload that's
  // correctly clamped to ₹0 (see app/api/admin/bookings/[id]/payment-proof/
  // route.ts's outstanding-balance clamp — prevents double-counting when
  // the real amount was already recorded via a different flow, e.g. "Mark
  // Payment Received") still gets approved through the normal Verification
  // flow, which then fires the customer-facing Payment Receipt with that
  // same ₹0 amount — technically accurate for THIS ledger row, but a
  // confusing, wrong-looking receipt from the customer's side ("payment of
  // ₹0.00 received"). There was previously no way to correct an existing
  // payment's amount at all. See the reset-for-retry block below for how a
  // correction here also lets the receipt be resent with the right value.
  const allowed = ['payment_status', 'payment_method', 'payment_reference', 'notes', 'refund_amount', 'refund_reason', 'amount']
  const updates: Record<string, unknown> = {}
  for (const key of allowed) {
    if (key in body) updates[key] = body[key]
  }
  // Full edit (2026-10-24): customer name / title / phone can be corrected, e.g. a payment logged
  // under the name the customer first enquired with but whose real name is different.
  if (typeof body.customer_name === 'string') {
    const nm = body.customer_name.trim()
    if (nm.length < 2) return NextResponse.json({ error: 'Customer name is too short.' }, { status: 400 })
    updates.customer_name = nm
  }
  if (typeof body.title === 'string') updates.title = body.title.trim() || null
  if (typeof body.customer_phone === 'string' && body.customer_phone.trim()) updates.customer_phone = body.customer_phone.trim()
  if ('payment_method' in updates && !['upi', 'qr', 'bank', 'cash'].includes(String(updates.payment_method))) {
    return NextResponse.json({ error: 'Invalid payment mode.' }, { status: 400 })
  }
  if ('amount' in updates) {
    const n = Number(updates.amount)
    if (!Number.isFinite(n) || n < 0) {
      return NextResponse.json({ error: 'amount must be a non-negative number' }, { status: 400 })
    }
    updates.amount = n
  }

  // Payment Date correction (founder-reported 2026-09-05: Dinesh Patel's
  // August payment — completed and paid in August — wasn't showing up in
  // the Payments tab's August bucket. Root cause: the Payments page's
  // Monthly Breakdown groups by created_at, and while POST /api/admin/
  // payments does sync created_at to an admin-entered Payment Date, there
  // was previously no way to CORRECT that date after the fact — the Record
  // Payment form's date defaults to "today," so any payment logged even a
  // few days late for a job that actually happened earlier silently lands
  // in the wrong month with no fix available. Handled separately from the
  // generic `allowed` loop above because, like the POST route, changing
  // payment_date must also re-sync created_at — every existing read path
  // (the Payments table's Date column, the Monthly Breakdown, the Payment
  // Receipt's "Payment Date" field) still reads created_at, not payment_date,
  // for display/grouping.
  if (typeof body.payment_date === 'string' && body.payment_date.trim()) {
    updates.payment_date = body.payment_date.trim()
    updates.created_at   = new Date(body.payment_date.trim() + 'T12:00:00').toISOString()
  }

  if (body.payment_status === 'paid') {
    updates.verified_by = role
    updates.verified_at = new Date().toISOString()
  }
  if (body.payment_status === 'refunded') {
    updates.refunded_at = new Date().toISOString()
  }

  const { data, error } = await supabaseAdmin.from('payments').update(updates).eq('id', id).select().single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Optionally carry the corrected name onto the linked booking and lead, so every screen agrees.
  if (body.sync_booking === true && data.booking_id && ('customer_name' in updates || 'title' in updates)) {
    const bk: Record<string, unknown> = {}
    const ld: Record<string, unknown> = {}
    if ('customer_name' in updates) { bk.customer_name = updates.customer_name; ld.name = updates.customer_name }
    if ('title' in updates && updates.title) { bk.title = updates.title; ld.title = updates.title }
    await supabaseAdmin.from('bookings').update(bk).eq('id', data.booking_id)
    await supabaseAdmin.from('leads').update(ld).eq('booking_id', data.booking_id)
  }

  // Recompute the booking's aggregate payment_status from the full ledger
  // (Total Paid vs Total Amount — lib/payment-status.ts) rather than blindly
  // copying this one payment row's own status onto the booking. That old
  // behavior broke multi-payment accounting: approving payment #2 of 3 used
  // to set the booking straight to 'paid' even though a balance remained,
  // and rejecting/refunding one payment on a booking with other approved
  // payments used to wipe those out too. This is also what the
  // email-based Accounts approval link (app/api/payment-verification/
  // [token]/route.ts) goes through, since it PATCHes this same endpoint.
  if (data.booking_id && (body.payment_status || 'amount' in updates)) {
    await recomputeBookingPaymentStatus(data.booking_id)
  }

  // ── Amount correction — allow the Payment Receipt to be resent ──────
  // An admin-corrected amount on a payment whose receipt already went out
  // (email and/or WhatsApp marked 'sent') would otherwise leave that wrong
  // receipt as the only one the customer ever gets — send-receipt only
  // (re)sends a channel that ISN'T already 'sent' (see lib/payment-
  // receipt-notification.ts's idempotency design). Clearing the cached PDF
  // + both channels' status here (not the error columns, so the OLD
  // failure reason isn't confused for a new one) re-arms both the cached
  // receipt PDF (regenerated fresh off the new amount on next send) and
  // the Payments page's "Retry" buttons, without touching anything about
  // the payment's own approval/verification state.
  if ('amount' in updates && data.payment_status === 'paid') {
    await supabaseAdmin.from('payments').update({
      receipt_pdf_url:          null,
      receipt_generated_at:     null,
      receipt_email_status:     null,
      receipt_whatsapp_status:  null,
    }).eq('id', id)
  }

  // ── Payment Verification sync ─────────────────────────────────────
  // Only touches bookings.payment_verification_status when this payment
  // is the one the booking is actually tracking as its pending-verification
  // proof (payment_verification_payment_id === this payment's id) — so an
  // unrelated older/rejected payment row for the same booking can't
  // clobber a newer upload's verification state. 'paid' here means
  // Accounts approved the uploaded proof; it deliberately does NOT touch
  // bookings.status (the Booking Workflow step machine) or reuse the
  // existing 'payment_approved' status, which already means something
  // different (admin bypass / Pay Later) — see
  // supabase/migrations/20260813_payment_verification.sql.
  if (data.booking_id && body.payment_status) {
    const { data: bk } = await supabaseAdmin
      .from('bookings')
      .select('payment_verification_payment_id')
      .eq('id', data.booking_id)
      .maybeSingle()

    if (bk?.payment_verification_payment_id === data.id) {
      const verificationStatus =
        body.payment_status === 'paid'     ? 'verified' :
        body.payment_status === 'rejected' ? 'rejected' :
        body.payment_status === 'pending_verification' ? 'pending_verification' :
        null
      if (verificationStatus) {
        await supabaseAdmin
          .from('bookings')
          .update({ payment_verification_status: verificationStatus })
          .eq('id', data.booking_id)
      }

      // ── Payment Acknowledgement + Payment Receipt (customer-facing) ──
      // Fires exactly once Accounts has approved this payment's
      // verification — never on submission/pending/rejected. Generates
      // (or reuses) the Payment Receipt PDF and sends the "Payment
      // Received" email (receipt attached) + WhatsApp acknowledgement.
      // Entirely additive and best-effort: never throws, and a
      // notification failure can never reverse this payment approval —
      // see lib/payment-receipt-notification.ts's own module comment for
      // the full idempotency/retry design. Placed before the auto-confirm
      // block below to match the spec's own step order (Payment Received
      // → Get/Generate Receipt → Acknowledgement → Continue Booking
      // Workflow), though the two are otherwise independent of each other.
      // admin_approve === true is the Booking Workflow's "Admin Approve (no
      // customer notification)" checkbox — approve silently, no receipt.
      // (A receipt can still be sent later by hand via send-receipt.)
      if (verificationStatus === 'verified' && body.admin_approve !== true) {
        await sendPaymentReceiptAcknowledgment(data.id)
      }

      // ── Auto-advance Booking Workflow on payment approval ─────────
      // Once Accounts approves the tracked payment ('verified'), move the
      // booking straight to 'confirmed' — no separate manual "Confirm
      // Booking" click needed. Only fires if the booking is still sitting
      // at payment_received/payment_approved (never moves it backward, and
      // re-approving an already-confirmed booking's old payment is a safe
      // no-op). Mirrors the same status_history + notified_statuses +
      // sendLifecycleWhatsApp pattern app/api/admin/trip-sheets/[id]/
      // route.ts already uses to sync a status change into bookings from
      // outside the main bookings PATCH route — deliberately does NOT
      // duplicate that route's Google Calendar / ops-reminders sync, same
      // as the Trip Sheet sync path never has either.
      if (verificationStatus === 'verified') {
        let notifiedStatusesSupported = true
        let bookingRes = await supabaseAdmin
          .from('bookings')
          .select('id, status, status_history, notified_statuses, tracking_id, customer_name, customer_phone, from_city, to_city, total_bags, total_amount, pickup_date, drop_address, service_label, service_type')
          .eq('id', data.booking_id)
          .maybeSingle()
        if (bookingRes.error?.message?.includes('notified_statuses')) {
          notifiedStatusesSupported = false
          bookingRes = await supabaseAdmin
            .from('bookings')
            .select('id, status, status_history, tracking_id, customer_name, customer_phone, from_city, to_city, total_bags, total_amount, pickup_date, drop_address, service_label, service_type')
            .eq('id', data.booking_id)
            .maybeSingle()
        }
        const bookingNow = bookingRes.data

        if (bookingNow && AUTO_CONFIRM_FROM_STATUSES.includes(bookingNow.status)) {
          const history = Array.isArray(bookingNow.status_history) ? bookingNow.status_history as object[] : []
          history.push({
            from:       bookingNow.status,
            to:         'confirmed',
            timestamp:  new Date().toISOString(),
            changed_by: 'system',
            note:       `Auto-confirmed — Accounts approved payment verification (Payment ID: ${data.payment_id})`,
          })

          const prevNotified      = Array.isArray((bookingNow as { notified_statuses?: unknown }).notified_statuses)
            ? (bookingNow as { notified_statuses?: string[] }).notified_statuses as string[]
            : []
          const alreadyNotified   = prevNotified.includes('confirmed')
          const silentApprove     = body.admin_approve === true   // "Admin Approve (no customer notification)"
          const shouldNotifyCustomer = isForwardMove(bookingNow.status, 'confirmed') && !alreadyNotified && !silentApprove

          const bookingUpdate: Record<string, unknown> = { status: 'confirmed', status_history: history }
          // Silent approve also marks 'confirmed' as notified (same as the
          // main bookings PATCH route) so no later path re-sends it.
          if ((shouldNotifyCustomer || silentApprove) && notifiedStatusesSupported && !alreadyNotified) {
            bookingUpdate.notified_statuses = [...prevNotified, 'confirmed']
          }

          const { data: updatedBooking } = await supabaseAdmin
            .from('bookings')
            .update(bookingUpdate)
            .eq('id', data.booking_id)
            .select()
            .single()

          // Fires the normal "Booking Confirmed" customer WhatsApp — this is
          // a genuine forward workflow step (Accounts Approves → Booking
          // Confirmed per the spec's workflow diagram), not a silent Admin
          // Approve move, so the customer is meant to hear about it. Never
          // throws.
          if (shouldNotifyCustomer && updatedBooking) {
            await sendLifecycleWhatsApp('confirmed', updatedBooking)
          }
          if (updatedBooking) {
            sendBondOnConfirmed(data.booking_id, body.admin_approve === true)
          }
        }
      }
    }
  }

  // Receipt hand-off info for the admin UI: international customers can't get the
  // automatic WhatsApp from the business number, so the UI opens WhatsApp Web
  // with the receipt message + PDF link when receipt_whatsapp_status !== 'sent'.
  let receipt: Record<string, unknown> | null = null
  if (body.payment_status === 'paid' && body.admin_approve !== true && data?.id) {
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

  return NextResponse.json({ payment: data, receipt })
}
