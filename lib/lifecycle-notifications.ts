// BAGDROP — lib/lifecycle-notifications.ts
//
// Fires the matching Fast2SMS WhatsApp template whenever a booking's status
// advances to one of the mapped lifecycle stages (see FAST2SMS_TEMPLATES.md
// for the exact template text + variable order submitted to Meta for each).
// Called from app/api/admin/bookings/[id]/route.ts's generic status-change
// block — runs *alongside* whatever else already happens for that status
// (the existing "Send Quote via WhatsApp" wa.me link, the payment-request
// email, etc.); nothing existing is replaced.
//
// Deliberately NOT used for 'driver_details_shared' — that one has its own
// dedicated orchestrator (lib/driver-details.ts) with an atomic claim guard
// decoupled from the generic status flow. Everything here is simpler:
// one WhatsApp send, best-effort, logged either way, never thrown.

import { supabaseAdmin } from './supabase'
import { sendWhatsAppTemplate } from './notifications'
import { formatCustomerName } from './constants'
import { getQuotePdfUrl, type LeadRowForPdf } from './quote-pdf'

// STATUS_ORDER / ACTIVE_BOOKING_STATUSES / isForwardMove moved to
// lib/booking-status.ts (2026-08-24) — that file has zero imports, so it's
// safe for client components too (this file imports supabaseAdmin above,
// which is NOT safe to bundle client-side). Re-exported here so every
// existing server-side importer of this file keeps working unchanged.
export { STATUS_ORDER, ACTIVE_BOOKING_STATUSES, isForwardMove } from './booking-status'

interface BookingLike {
  id:                 string
  tracking_id:        string
  title?:             string | null
  customer_name:      string | null
  customer_phone:     string | null
  from_city:          string | null
  to_city:            string | null
  total_bags:         number | null
  total_amount:        number | null
  pickup_date:        string | null
  delivery_date:      string | null
  drop_address:       string | null
  pickup_address?:    string | null
  time_slot?:         string | null
  service_label:      string | null
  service_type:       string | null
  status_history:     Array<Record<string, unknown>> | null
  is_test?:           boolean | null
}

// Maps a booking status to its approved Fast2SMS/Meta template NAME.
// Migrated 2026-09-01 off the old env-var → numeric Message ID indirection
// (see sendWhatsAppTemplateFast2SMSv2's module comment in
// lib/notifications.ts for why: the old GET endpoint these IDs pointed at
// cannot reach non-Indian numbers at all). Hardcoded rather than re-routed
// through new env vars — every name below was confirmed directly against
// the account's live template list (GET /dev/dlt_manager/whatsapp?type=template)
// on 2026-09-01; re-confirm there before changing one. Template bodies +
// variable order are in FAST2SMS_TEMPLATES.md — keep both in sync.
//
// booking_confirmed_v2 and bags_delivered_review were picked deliberately
// over other approved variants: booking_confirmed_v2 is the current version
// of that template (v1 superseded). quote_sent_v2 (adds a Document header
// with the quote PDF) was "Pending" Meta approval as of 2026-09-01 — now
// Approved (confirmed via Fast2SMS's template dashboard), so it's used here
// instead of the plain quote_sent (no header) template. Same body/variable
// order as the plain version — only the header is new. See the quote_sent
// branch below for the PDF-header wiring.
//
// delivered: bags_delivered_review (2026-09-07, founder-approved on Meta)
// — was plain bags_delivered (delivery confirmation only) until this
// template was approved. bags_delivered_review's body is delivery
// confirmation PLUS a Google-review ask/link in the SAME message (see
// FAST2SMS_TEMPLATES.md), so it fully replaces bags_delivered here rather
// than sending both — a customer marked Delivered now gets exactly one
// WhatsApp message, not two. components/admin/ReviewPanel.tsx's manual
// send-review-request flow (a freeform wa.me link, unrelated to this
// template) is untouched and still available as a manual backup/resend —
// e.g. for a booking delivered before this template existed, or a customer
// who wants a second nudge.
const TEMPLATE_BY_STATUS: Record<string, string> = {
  quote_sent:       'quote_sent_v3',
  accepted:         'quote_accepted',
  rejected:         'quote_rejected',
  payment_pending:  'payment_request',
  payment_received: 'payment_received',
  confirmed:        'booking_confirmed_v2',
  picked_up:        'bags_picked_up',
  in_transit:       'bags_in_transit',
  out_for_delivery: 'out_for_delivery',
  delivered:        'bags_delivered_review',
  // 'Mark Signed (Offline / Paper Bond)' — admin has the signed bond in hand, so the
  // already-approved documents_approved template (same one the document-review
  // Approve action sends) is the right customer message. Variables: name, booking ID.
  indemnity_bond_signed: 'documents_approved',
}

function fmtRs(n: number | null | undefined): string {
  return '₹' + Math.round(Number(n ?? 0)).toLocaleString('en-IN')
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
}

// payment_request's template has an Image header (the UPI QR code). Fast2SMS
// requires the header media to be supplied per-send via media_url — it is
// NOT automatically reused from the sample image submitted at template
// approval time. This QR is static (encodes only the fixed UPI ID, no
// amount), so one hosted image works for every booking; must live under
// /public so Vercel serves it at this exact path.
const PAYMENT_QR_MEDIA_URL = 'https://www.bagdrop.co/bagdrop_upi_qr.png'

/**
 * Fires the lifecycle WhatsApp template for this status, if one is mapped
 * and the booking has a phone number on file. Safe to call unconditionally
 * — no-ops without error if there's no template for this status. Never
 * throws, so it can never turn a successful status update into a failed
 * request even if Fast2SMS is unreachable or the template isn't configured.
 */
// 2026-10-05 — now RETURNS the outcome (was void), so the booking PATCH route
// can (a) tell the admin when the customer WhatsApp did not actually go out
// and (b) un-mark the status as "already notified" so it can be retried.
// Founder report (BDL-2026-0247): Leads showed "Quote Sent" but the customer
// never received the WhatsApp quote — the failure (e.g. Meta #133010) was only
// written to status_history, while the UI/notified_statuses treated the
// status as successfully notified. attempted=false means nothing was due
// (no template for this status, Test Mode, or no phone) — not a failure.
export interface LifecycleSendResult {
  attempted: boolean
  success: boolean
  error?: string
  provider?: string
  // Set when the preferred provider failed and the other one was used.
  fallbackFrom?: string
  primaryError?: string
  // Customer-facing step with no approved WhatsApp template configured yet —
  // nothing was sent; the admin is told instead of being left guessing.
  notice?: string
}

export async function sendLifecycleWhatsApp(status: string, booking: BookingLike): Promise<LifecycleSendResult> {
  try {
    // Customer-facing steps whose Meta/Fast2SMS template has to be created and
    // approved first. Wired by env var so no code change is needed once approved:
    //   WHATSAPP_TEMPLATE_PICKUP_SCHEDULED
    // (draft in FAST2SMS_TEMPLATES.md, section 12).
    const ENV_TEMPLATE_BY_STATUS: Record<string, string | undefined> = {
      // 'pickup_scheduled' is approved in Fast2SMS (Message ID 42328), so it is the default;
      // the env var can still override the name.
      pickup_scheduled:      process.env.WHATSAPP_TEMPLATE_PICKUP_SCHEDULED || 'pickup_scheduled',
    }
    const templateName = TEMPLATE_BY_STATUS[status] ?? ENV_TEMPLATE_BY_STATUS[status]
    if (!templateName) {
      if (status in ENV_TEMPLATE_BY_STATUS && booking.customer_phone && !booking.is_test) {
        const label = 'Pickup Scheduled'
        return { attempted: false, success: true,
          notice: `No customer WhatsApp was sent for "${label}": no approved WhatsApp template is configured for this step yet. Use the green "Send on WhatsApp" button on this step to message the customer.` }
      }
      return { attempted: false, success: true } // no template mapped for this status — nothing to do
    }

    // Test Mode bookings (Group Booking "Test Mode" checkbox — see
    // supabase/migrations/20260904_group_bookings.sql's is_test columns)
    // must never trigger a real customer-facing WhatsApp send. Log the
    // skip in status_history (same shape a real send would use) so it's
    // still visible in the booking's timeline, without ever calling
    // Fast2SMS/Meta. Founder request 2026-09-04: "this is dummy test
    // inquiry so dont send any message through fast2sms for this."
    if (booking.is_test) {
      const history = Array.isArray(booking.status_history) ? booking.status_history : []
      history.push({
        from: status, to: status, timestamp: new Date().toISOString(), changed_by: 'system',
        note: `WhatsApp (${status}) skipped — Test Mode booking, no real message sent`,
      })
      await supabaseAdmin.from('bookings').update({ status_history: history }).eq('id', booking.id)
      console.log(`[LifecycleWhatsApp] Booking ${booking.tracking_id} — skipped (${status}): Test Mode`)
      return { attempted: false, success: true }
    }

    if (!booking.customer_phone) {
      console.log(`[LifecycleWhatsApp] Booking ${booking.tracking_id} — skipped (${status}): no phone on file`)
      return { attempted: false, success: true }
    }

    // 2026-12-24 (founder): NO automatic WhatsApp for international (non-+91) numbers — the Meta path
    // reports "accepted" but often fails delivery later (e.g. 131026). The admin sends those from the
    // WhatsApp Web draft the quote page opens instead. Same Indian/international rule as sendWhatsAppTemplate().
    {
      const ph = String(booking.customer_phone).trim()
      const dg = ph.replace(/\D/g, '')
      const isInternational = ph.startsWith('+') ? !dg.startsWith('91') : (dg.length > 10 && !dg.startsWith('91'))
      if (isInternational) {
        console.log(`[LifecycleWhatsApp] Booking ${booking.tracking_id} — skipped (${status}): international number, manual WhatsApp Web hand-over`)
        return { attempted: false, success: true, notice: 'International number: automatic WhatsApp is not used — send it from the WhatsApp Web draft.' }
      }
    }

    const name        = (formatCustomerName(booking.title, booking.customer_name) || booking.customer_name?.trim()) || 'Customer'
    const route       = [booking.from_city, booking.to_city].filter(Boolean).join(' → ')

    let variables: string[] = []
    let quotePdfHeader: { type: 'document'; url: string; filename: string } | undefined

    if (status === 'quote_sent' || status === 'accepted' || status === 'rejected') {
      // These three need the quote number, which lives on the linked lead,
      // not the booking itself. Full row (not a narrow select) because
      // quote_sent additionally needs everything getQuotePdfUrl/
      // LeadRowForPdf reads to regenerate the PDF for the template's
      // Document header.
      let { data: lead } = await supabaseAdmin
        .from('leads')
        .select('*')
        .eq('booking_id', booking.id)
        .maybeSingle()
      // Return-journey bookings (tracking id …-R) are linked via
      // leads.return_booking_id and carry their OWN quote (return_quote_*).
      let quoteLeg: 'onward' | 'return' = 'onward'
      if (!lead) {
        const { data: retLead } = await supabaseAdmin
          .from('leads')
          .select('*')
          .eq('return_booking_id', booking.id)
          .maybeSingle()
        if (retLead) { lead = retLead; quoteLeg = 'return' }
      }
      const isRet = quoteLeg === 'return'
      const quoteNumber = (isRet ? lead?.return_quote_number : lead?.quote_number) ?? booking.tracking_id

      if (status === 'quote_sent') {
        // 2026-10-09 — Route in the customer message came out as
        // "BDA-2026-0264 →" (founder screenshot, QT-2026-0264): the booking
        // row's city fields were not a clean "from → to" pair. The quote's own
        // lead row is the source of the quoted route, so prefer its cities and
        // never send a half-empty route; fall back to the booking, then to a
        // neutral phrase instead of a dangling arrow.
        const leadRoute = (isRet ? [lead?.return_from_city ?? lead?.to_city, lead?.return_to_city ?? lead?.from_city] : [lead?.from_city, lead?.to_city])
          .map((c: unknown) => (typeof c === 'string' ? c.trim() : ''))
          .filter(Boolean)
        const quoteRoute = leadRoute.length === 2 ? leadRoute.join(' → ')
          : route.includes(' → ') ? route
          : 'As per your quote'
        variables = [
          name,
          quoteNumber,
          quoteRoute,
          // {{4}} Pickup Date (quote_sent_v3). Return leg uses its own date when present.
          (() => {
            const pd = (isRet ? (lead?.return_pickup_date ?? lead?.pickup_date) : lead?.pickup_date) ?? booking.pickup_date
            return pd ? fmtDate(pd) : 'To be confirmed'
          })(),
          String((isRet ? lead?.return_bags_count ?? lead?.bags_count : lead?.bags_count) ?? booking.total_bags ?? 1),
          fmtRs((isRet ? lead?.return_quote_total : lead?.quote_total) ?? booking.total_amount),
        ]
        // quote_sent_v2's approved template has a Document header — the
        // quote PDF itself. getQuotePdfUrl() always regenerates fresh off
        // the lead's current row (see lib/quote-pdf.ts), so this can never
        // attach a stale/previous quote. If PDF generation fails, this
        // throws up to the outer try/catch below — the WhatsApp send for
        // this booking is skipped and logged, same as any other transient
        // failure, rather than sending a Document-header template with no
        // document attached.
        if (lead) {
          const { url, filename } = await getQuotePdfUrl(lead as LeadRowForPdf, quoteLeg)
          quotePdfHeader = { type: 'document', url, filename }
        }
      } else {
        variables = [name, quoteNumber]
      }
    } else if (status === 'payment_pending') {
      variables = [name, booking.tracking_id, fmtRs(booking.total_amount)]
    } else if (status === 'payment_received') {
      variables = [name, booking.tracking_id, fmtRs(booking.total_amount), fmtDate(new Date().toISOString())]
    } else if (status === 'confirmed') {
      variables = [
        name, booking.tracking_id,
        booking.service_label || booking.service_type || 'Baggage Delivery',
        booking.pickup_date ? fmtDate(booking.pickup_date) : 'To be confirmed',
        route,
      ]
    } else if (status === 'picked_up') {
      // Founder request (2026-09-11): "Collection Time" in this WhatsApp
      // message shouldn't include a time-of-day — just the date. Was
      // new Date().toLocaleString('en-IN'), which rendered like
      // "11/9/2026, 9:46:33 am"; now matches every other date-only
      // variable in this file (fmtDate — "11 September 2026"). The
      // approved template's own body text still reads "Collection Time:"
      // (changing that label would need a new Meta-approved template),
      // but the value itself is now date-only.
      variables = [name, booking.tracking_id, fmtDate(new Date().toISOString()), String(booking.total_bags ?? 1)]
    } else if (status === 'pickup_scheduled') {
      // pickup_scheduled template (FAST2SMS_TEMPLATES.md §12):
      // {{1}} name · {{2}} booking ID · {{3}} pickup date & time · {{4}} pickup address · {{5}} route
      const when = booking.pickup_date
        ? fmtDate(booking.pickup_date) + (booking.time_slot ? ` at ${String(booking.time_slot).slice(0, 5)}` : '')
        : 'To be confirmed'
      variables = [name, booking.tracking_id, when, (booking.pickup_address || '').trim() || 'As shared with us', route || 'As per your booking']
    } else if (status === 'indemnity_bond_signed') {
      variables = [name, booking.tracking_id]
    } else if (status === 'in_transit' || status === 'out_for_delivery') {
      variables = [name, booking.tracking_id]
    } else if (status === 'delivered') {
      // bags_delivered_review's approved variable order (confirmed from the
      // Fast2SMS template preview, 2026-09-07): {{1}} Name, {{2}} Booking
      // ID, {{3}} Route, {{4}} Delivered On — differs from the old
      // bags_delivered template this replaced, which had delivery date in
      // {{3}} and the delivered-to address in {{4}}. Route (not address) is
      // now {{3}}, and the date moves to {{4}}.
      //
      // Fix (2026-09-09, founder report): this used to always be
      // new Date() — i.e. whenever an admin happens to click through to
      // Delivered/Completed in the Booking Workflow, which is often a day
      // or more AFTER the bag was actually delivered (admin catches up on
      // status updates in batches). booking.delivery_date is the real
      // delivery date already recorded on the booking (set from the
      // Booking Workflow's own Delivery Date field) — use that as the
      // source of truth, only falling back to "today" for older bookings
      // that never had a delivery_date set at all.
      variables = [name, booking.tracking_id, route || '—', fmtDate(booking.delivery_date || new Date().toISOString())]
    }

    // payment_pending's template has an Image header (the QR code);
    // quote_sent's (quote_sent_v2) has a Document header (the quote PDF,
    // built above). Every other status's template has a plain text header
    // (or none), so no header param is needed for those.
    const header = status === 'payment_pending'
      ? { type: 'image' as const, url: PAYMENT_QR_MEDIA_URL }
      : status === 'quote_sent'
      ? quotePdfHeader
      : undefined

    // Routed via sendWhatsAppTemplate() (lib/notifications.ts) — Indian
    // numbers through Fast2SMS, everyone else straight through Meta's
    // Cloud API (Fast2SMS restricts all international WhatsApp sending
    // account-wide; see that function's module comment for the full
    // 2026-09-01 root cause).
    const result = await sendWhatsAppTemplate(booking.customer_phone, templateName, variables, header)

    // Fast2SMS-accepted = delivered through the approved Haptik sender. A Meta
    // fallback is accepted by Meta but, until the WhatsApp account has a valid
    // payment method (error 131042), may never reach the customer — say so in
    // the timeline instead of just "sent".
    const via = result.provider === 'meta'
      ? ` via Meta (delivery NOT confirmed — check whatsapp_delivery_events)${result.primaryError ? `; Fast2SMS failed first: ${result.primaryError}` : ''}`
      : result.provider ? ` via ${result.provider}` : ''
    const note = `WhatsApp (${status}) ` +
      (result.success ? `accepted${via} — request_id ${result.requestId ?? '—'}` : `failed — ${result.error}`)

    const history = Array.isArray(booking.status_history) ? booking.status_history : []
    history.push({ from: status, to: status, timestamp: new Date().toISOString(), changed_by: 'system', note })
    await supabaseAdmin.from('bookings').update({ status_history: history }).eq('id', booking.id)

    console.log(`[LifecycleWhatsApp] Booking ${booking.tracking_id} — ${note}`)
    return { attempted: true, success: result.success, error: result.error, provider: result.provider, fallbackFrom: result.fallbackFrom, primaryError: result.primaryError }
  } catch (err) {
    console.error('[LifecycleWhatsApp] Unexpected error (non-fatal):', err)
    return { attempted: true, success: false, error: err instanceof Error ? err.message : String(err) }
  }
}
