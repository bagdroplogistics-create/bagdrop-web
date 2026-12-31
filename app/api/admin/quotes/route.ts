import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { requireAdminAuth } from '@/lib/admin-auth'
import { sendInquiryNotification } from '@/lib/email'
import { sendNewInquiryWhatsApp } from '@/lib/new-inquiry-notification'
import { sendLeadAcknowledgment } from '@/lib/lead-acknowledgment'
import { TITLE_OPTIONS, DEFAULT_TITLE, type TitleId, formatCustomerName } from '@/lib/constants'
import { nextTrackingId, nextQuoteNumber } from '@/lib/number-series'
import { ACTIVE_BOOKING_STATUSES } from '@/lib/lifecycle-notifications'
import { firstDateYearProblem } from '@/lib/date-guard'

export async function GET(req: NextRequest) {
  if (!requireAdminAuth(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { searchParams } = req.nextUrl
  const status = searchParams.get('status')
  const search = searchParams.get('search')
  const page   = parseInt(searchParams.get('page') ?? '1', 10)
  const limit  = parseInt(searchParams.get('limit') ?? '50', 10)
  const offset = (page - 1) * limit

  let query = supabaseAdmin
    .from('quotes')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1)

  if (status && status !== 'all') query = query.eq('status', status)

  if (search) {
    query = query.or(
      `customer_name.ilike.%${search}%,customer_phone.ilike.%${search}%,quote_number.ilike.%${search}%`
    )
  }

  const { data, error, count } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Read-only display status — a quote's own `status` column (draft/sent/
  // accepted/rejected/expired) never gets touched once the customer's
  // booking moves forward, so the Quote Table could otherwise show a stale
  // "Sent"/"Accepted" badge for an inquiry that's actually long since been
  // confirmed. Same ACTIVE_STATUSES definition + pattern already used by
  // the Leads tab (app/api/admin/leads/route.ts) and the Dashboard's "Total
  // Confirmed Bookings" bucket (app/api/admin/dashboard-analytics/route.ts)
  // — must stay in sync with both. Computed here, not stored: quotes.status
  // keeps meaning exactly what it always has for every other consumer.
  // 2026-08-24 fix — was a locally hardcoded array missing
  // 'indemnity_bond_signed'; now the single shared definition (see
  // ACTIVE_BOOKING_STATUSES's doc comment in lib/booking-status.ts).
  const ACTIVE_STATUSES = ACTIVE_BOOKING_STATUSES
  const bookingIds = Array.from(
    new Set((data ?? []).map(q => q.booking_id).filter((id): id is string => !!id))
  )
  let confirmedBookingIds = new Set<string>()
  if (bookingIds.length > 0) {
    const { data: activeBookings } = await supabaseAdmin
      .from('bookings')
      .select('id, status')
      .in('id', bookingIds)
      .in('status', ACTIVE_STATUSES)
    confirmedBookingIds = new Set((activeBookings ?? []).map(b => b.id))
  }

  const enriched = (data ?? []).map(q => ({
    ...q,
    effective_status: confirmedBookingIds.has(q.booking_id ?? '') ? 'confirmed' : q.status,
  }))

  return NextResponse.json({ quotes: enriched, total: count, page, limit })
}

export async function POST(req: NextRequest) {
  if (!requireAdminAuth(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = await req.json().catch(() => null)
  if (!body?.customer_name || !body?.customer_phone || !body?.service_type || !body?.from_city || !body?.to_city) {
    return NextResponse.json(
      { error: 'customer_name, customer_phone, service_type, from_city, to_city are required' },
      { status: 400 }
    )
  }

  const dateProblem = firstDateYearProblem({ 'Pickup date': body.pickup_date })
  if (dateProblem) return NextResponse.json({ error: dateProblem }, { status: 400 })

  const basePrice   = Number(body.base_price)  || 0
  const cgst        = parseFloat((basePrice * 0.025).toFixed(2))
  const sgst        = parseFloat((basePrice * 0.025).toFixed(2))
  const totalAmount = parseFloat((basePrice + cgst + sgst).toFixed(2))
  const bookingId   = body.booking_id ?? null
  const sendStatus  = body.status ?? 'draft'

  const quoteTitle: TitleId = TITLE_OPTIONS.includes(body.title) ? body.title : DEFAULT_TITLE

  const quoteFields = {
    title:          quoteTitle,
    customer_name:  body.customer_name.trim(),
    customer_phone: body.customer_phone.trim(),
    customer_email: body.customer_email?.trim() || null,
    service_type:   body.service_type,
    from_city:      body.from_city,
    to_city:        body.to_city,
    pickup_date:    body.pickup_date   ?? null,
    time_slot:      body.time_slot     ?? null,
    total_bags:     Number(body.total_bags) || 1,
    base_price:     basePrice,
    cgst,
    sgst,
    total_amount:   totalAmount,
    status:         sendStatus,
    valid_until:    body.valid_until   ?? null,
    notes:          body.notes?.trim() || null,
    booking_id:     bookingId,
  }

  const serviceLabelMap: Record<string, string> = {
    'airport-to-door':       'Airport → Doorstep',
    'airport-to-doorstep':   'Airport → Doorstep',
    'door-to-airport':       'Doorstep → Airport',
    'doorstep-to-airport':   'Doorstep → Airport',
    'doorstep-to-doorstep':  'Doorstep → Doorstep',
    'airport-to-airport':    'Airport → Airport',
    'intercity':             'Intercity',
  }
  const serviceLabel  = serviceLabelMap[quoteFields.service_type] ?? quoteFields.service_type
  const bookingStatus = sendStatus === 'sent' ? 'quote_sent' : 'quote_created'

  // ── Resolve which booking to link to ────────────────────────────────────────
  // Priority: booking_id (direct) > lead_id (via lead.booking_id)
  // In BOTH cases we UPDATE the existing booking — never create a duplicate.
  let linkedBookingId: string | null = bookingId  // may be null
  let trackingId = ''

  // If booking_id not supplied directly, try to derive it from lead_id
  if (!linkedBookingId && body.lead_id) {
    const { data: lead } = await supabaseAdmin
      .from('leads')
      .select('booking_id')
      .eq('id', body.lead_id)
      .maybeSingle()

    if (lead?.booking_id) linkedBookingId = lead.booking_id
  }

  // ── If we have an existing booking, check for an existing quote to upsert ──
  if (linkedBookingId) {
    const { data: existingQuote } = await supabaseAdmin
      .from('quotes')
      .select('id, quote_number, version')
      .eq('booking_id', linkedBookingId)
      .maybeSingle()

    // Fetch booking for history + tracking_id
    const { data: existingBooking } = await supabaseAdmin
      .from('bookings')
      .select('tracking_id, status, status_history')
      .eq('id', linkedBookingId)
      .maybeSingle()

    trackingId = existingBooking?.tracking_id ?? ''
    const history = (existingBooking?.status_history ?? []) as object[]
    history.push({
      from:       existingBooking?.status ?? null,
      to:         bookingStatus,
      timestamp:  new Date().toISOString(),
      changed_by: 'system',
      note:       'Status updated when quote was created/sent',
    })

    // Always update the existing booking — never create a second one
    await supabaseAdmin.from('bookings').update({
      status:         bookingStatus,
      title:          quoteTitle,
      total_amount:   totalAmount,
      service_type:   quoteFields.service_type,
      service_label:  serviceLabel,
      pickup_date:    quoteFields.pickup_date,
      time_slot:      quoteFields.time_slot,
      total_bags:     quoteFields.total_bags,
      notes:          quoteFields.notes,
      status_history: history,
    }).eq('id', linkedBookingId)

    if (existingQuote) {
      // UPDATE the quote (new version)
      const { data, error } = await supabaseAdmin
        .from('quotes')
        .update({ ...quoteFields, booking_id: linkedBookingId, version: ((existingQuote.version ?? 1) as number) + 1 })
        .eq('id', existingQuote.id)
        .select()
        .single()

      if (error) return NextResponse.json({ error: error.message }, { status: 500 })

      let email_sent = false
      if (sendStatus === 'sent' && quoteFields.customer_email) {
        email_sent = await sendQuoteEmail({
          to: quoteFields.customer_email, customerTitle: quoteFields.title, customerName: quoteFields.customer_name,
          quoteNumber: existingQuote.quote_number, serviceType: quoteFields.service_type,
          fromCity: quoteFields.from_city, toCity: quoteFields.to_city,
          pickupDate: quoteFields.pickup_date, totalBags: quoteFields.total_bags,
          basePrice, cgst, sgst, totalAmount, notes: quoteFields.notes,
        })
      }

      return NextResponse.json({ quote: data, booking_id: linkedBookingId, tracking_id: trackingId, action: 'updated', email_sent }, { status: 200 })
    }

    // No existing quote yet — INSERT a new quote linked to the existing booking
    // (fall through to the INSERT block below with linkedBookingId already set)
  }

  // ── No lead (or lead had no booking) → create a fresh booking ──
  if (!linkedBookingId) {
    // Atomic, race-safe BDA-YYYY-NNNN tracking ID — same shared sequence
    // every other inquiry source uses. Was a locally-computed "BDQ-NNNN"
    // (no year segment at all, and a race-prone MAX query) — this whole
    // branch currently has no live frontend caller, but is fixed here too
    // for consistency in case that changes.
    trackingId = await nextTrackingId()

    const { data: newBooking, error: bookingErr } = await supabaseAdmin
      .from('bookings')
      .insert({
        tracking_id:    trackingId,
        status:         bookingStatus,
        title:          quoteTitle,
        customer_name:  quoteFields.customer_name,
        customer_phone: quoteFields.customer_phone,
        customer_email: quoteFields.customer_email,
        service_type:   quoteFields.service_type,
        service_label:  serviceLabel,
        from_city:      quoteFields.from_city,
        to_city:        quoteFields.to_city,
        pickup_date:    quoteFields.pickup_date,
        time_slot:      quoteFields.time_slot,
        total_bags:     quoteFields.total_bags,
        total_amount:   totalAmount,
        currency:       'INR',
        notes:          quoteFields.notes,
        status_history: [{ from: null, to: bookingStatus, timestamp: new Date().toISOString(), changed_by: 'system', note: 'Auto-created from quote' }],
      })
      .select('id')
      .single()

    if (bookingErr || !newBooking) {
      console.error('[quotes POST] booking creation failed:', bookingErr?.message)
    }
    linkedBookingId = newBooking?.id ?? null

    // ── Also create a Lead row + notify admins ──────────────────────────
    // The "+ New Quote" button in the Leads tab (no lead_id) jumps straight
    // here without going through POST /api/admin/leads first. That meant
    // quotes created this way never got a leads-table row (invisible in the
    // Leads tab) and never triggered sendInquiryNotification (info@ /
    // aditya@ never heard about it) — the exact gap reported 2026-07-24.
    // Mirror what /api/admin/leads does so every new-customer entry point
    // behaves identically regardless of which button was clicked.
    if (linkedBookingId) {
      try {
        // Derive from the tracking ID already minted for this booking
        // above — was a locally-computed "SELECT MAX(lead_number) ... +1"
        // (race-prone, and independent of the BDA counter besides), fixed
        // here too for consistency even though this branch has no live
        // caller today. See nextInquiryNumberPair's comment in
        // lib/number-series.ts for why deriving from the already-minted
        // number is the only way to guarantee the two match.
        const leadNumber = trackingId.replace(/^BDA-/, 'BDL-')

        const { data: newLead, error: leadInsertErr } = await supabaseAdmin
          .from('leads')
          .insert({
            lead_number:       leadNumber,
            title:              quoteTitle,
            name:               quoteFields.customer_name,
            phone:              quoteFields.customer_phone,
            email:              quoteFields.customer_email,
            source:             'admin',
            status:             'new',
            service_interest:   serviceLabel,
            service_type:       quoteFields.service_type,
            from_city:          quoteFields.from_city,
            to_city:            quoteFields.to_city,
            pickup_date:        quoteFields.pickup_date,
            pickup_time:        quoteFields.time_slot,
            bags_count:         quoteFields.total_bags,
            notes:              quoteFields.notes,
            booking_id:         linkedBookingId,
          })
          .select('id')
          .single()

        if (leadInsertErr) {
          console.error('[quotes POST] lead insert failed (non-fatal — quote still created):', leadInsertErr.message)
        } else {
          const inquiryData = {
            inquiryNumber:  leadNumber,
            source:         'admin',
            customerTitle:  quoteTitle,
            customerName:   quoteFields.customer_name,
            customerPhone:  quoteFields.customer_phone,
            customerEmail:  quoteFields.customer_email,
            serviceType:    quoteFields.service_type,
            fromCity:       quoteFields.from_city,
            toCity:         quoteFields.to_city,
            bagsCount:      quoteFields.total_bags,
            pickupDate:     quoteFields.pickup_date,
            notes:          quoteFields.notes,
            submittedAt:    new Date().toISOString(),
          }

          await Promise.allSettled([
            sendInquiryNotification(inquiryData),
            // Internal ops WhatsApp ping — mirrors the admin email above.
            // See lib/new-inquiry-notification.ts.
            sendNewInquiryWhatsApp(inquiryData),
            newLead
              ? sendLeadAcknowledgment({
                  id:    newLead.id,
                  title: quoteTitle,
                  name:  quoteFields.customer_name,
                  phone: quoteFields.customer_phone,
                  email: quoteFields.customer_email,
                })
              : Promise.resolve(),
          ])
        }
      } catch (notifyErr) {
        console.error('[quotes POST] lead/notification step failed (non-fatal — quote still created):', notifyErr)
      }
    }
  }

  // ── INSERT: new quote (retry up to 3× on quote_number collision) ──
  let data: Record<string, unknown> | null = null
  let error: { message: string; code?: string } | null = null

  for (let attempt = 0; attempt < 3; attempt++) {
    const quoteNumber = await nextQuoteNumber()
    const result = await supabaseAdmin
      .from('quotes')
      .insert({
        quote_number: quoteNumber,
        lead_id:      body.lead_id ?? null,
        ...quoteFields,
        booking_id:   linkedBookingId,   // link quote ↔ booking
      })
      .select()
      .single()

    data  = result.data as Record<string, unknown> | null
    error = result.error as { message: string; code?: string } | null

    if (!error || (error as { code?: string }).code !== '23505') break
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Send email
  let email_sent = false
  if (sendStatus === 'sent' && quoteFields.customer_email) {
    email_sent = await sendQuoteEmail({
      to: quoteFields.customer_email, customerTitle: quoteFields.title, customerName: quoteFields.customer_name,
      quoteNumber: (data as Record<string, unknown>)?.quote_number as string ?? '',
      serviceType: quoteFields.service_type,
      fromCity: quoteFields.from_city, toCity: quoteFields.to_city,
      pickupDate: quoteFields.pickup_date, totalBags: quoteFields.total_bags,
      basePrice, cgst, sgst, totalAmount, notes: quoteFields.notes,
    })
  }

  return NextResponse.json({ quote: data, booking_id: linkedBookingId, tracking_id: trackingId, action: 'created', email_sent }, { status: 201 })
}

// ── Send quote email via Resend ───────────────────────────────────
async function sendQuoteEmail(p: {
  to: string; customerTitle?: string | null; customerName: string; quoteNumber: string; serviceType: string
  fromCity: string; toCity: string; pickupDate: string | null; totalBags: number
  basePrice: number; cgst: number; sgst: number; totalAmount: number; notes: string | null
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) { console.warn('[quotes] RESEND_API_KEY not set'); return false }

  const displayName = formatCustomerName(p.customerTitle, p.customerName) || p.customerName
  const fmt = (n: number) => '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: 2 })
  const pickupLine = p.pickupDate
    ? new Date(p.pickupDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
    : 'To be confirmed'

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#f9fafb;font-family:Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;padding:32px 0">
<tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08);max-width:600px">
<tr><td style="background:#FF6300;padding:28px 32px">
  <p style="margin:0;font-size:26px;font-weight:700;color:#fff">Bagdrop</p>
  <p style="margin:4px 0 0;font-size:13px;color:#ffe0cc">Baggage Delivered. Journey Simplified.</p>
</td></tr>
<tr><td style="padding:32px">
  <p style="margin:0 0 8px;font-size:15px;color:#374151">Hi <strong>${displayName}</strong>,</p>
  <p style="margin:0 0 24px;font-size:15px;color:#374151;line-height:1.6">Thank you for choosing Bagdrop. Please find your service quote below.</p>
  <div style="background:#fff7f0;border:1px solid #ffedd5;border-radius:8px;padding:12px 16px;margin-bottom:24px;display:inline-block">
    <span style="font-size:12px;color:#9a3412;font-weight:600;text-transform:uppercase;letter-spacing:1px">Quote Number</span><br>
    <span style="font-size:20px;font-weight:700;color:#FF6300;font-family:monospace">${p.quoteNumber}</span>
  </div>
  <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;margin-bottom:24px">
    <tr style="background:#f9fafb"><td colspan="2" style="padding:12px 16px;font-size:11px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:1px">Service Details</td></tr>
    <tr><td style="padding:10px 16px;font-size:13px;color:#6b7280;border-top:1px solid #f3f4f6;width:40%">Customer</td><td style="padding:10px 16px;font-size:14px;color:#111827;font-weight:800;border-top:1px solid #f3f4f6">${displayName}</td></tr>
    <tr><td style="padding:10px 16px;font-size:13px;color:#6b7280;border-top:1px solid #f3f4f6;width:40%">Service</td><td style="padding:10px 16px;font-size:13px;color:#111827;font-weight:600;border-top:1px solid #f3f4f6">${p.serviceType}</td></tr>
    <tr><td style="padding:10px 16px;font-size:13px;color:#6b7280;border-top:1px solid #f3f4f6">Route</td><td style="padding:10px 16px;font-size:13px;color:#111827;font-weight:600;border-top:1px solid #f3f4f6">${p.fromCity} → ${p.toCity}</td></tr>
    <tr><td style="padding:10px 16px;font-size:13px;color:#6b7280;border-top:1px solid #f3f4f6">Pickup Date</td><td style="padding:10px 16px;font-size:13px;color:#111827;font-weight:600;border-top:1px solid #f3f4f6">${pickupLine}</td></tr>
    <tr><td style="padding:10px 16px;font-size:13px;color:#6b7280;border-top:1px solid #f3f4f6">Bags</td><td style="padding:10px 16px;font-size:13px;color:#111827;font-weight:600;border-top:1px solid #f3f4f6">${p.totalBags}</td></tr>
  </table>
  <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;margin-bottom:24px">
    <tr style="background:#f9fafb"><td colspan="2" style="padding:12px 16px;font-size:11px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:1px">Pricing</td></tr>
    <tr><td style="padding:10px 16px;font-size:13px;color:#6b7280;border-top:1px solid #f3f4f6">Base Price</td><td style="padding:10px 16px;font-size:13px;color:#111827;text-align:right;border-top:1px solid #f3f4f6">${fmt(p.basePrice)}</td></tr>
    <tr><td style="padding:10px 16px;font-size:13px;color:#6b7280;border-top:1px solid #f3f4f6">CGST 2.5%</td><td style="padding:10px 16px;font-size:13px;color:#111827;text-align:right;border-top:1px solid #f3f4f6">${fmt(p.cgst)}</td></tr>
    <tr><td style="padding:10px 16px;font-size:13px;color:#6b7280;border-top:1px solid #f3f4f6">SGST 2.5%</td><td style="padding:10px 16px;font-size:13px;color:#111827;text-align:right;border-top:1px solid #f3f4f6">${fmt(p.sgst)}</td></tr>
    <tr style="background:#fff7f0"><td style="padding:14px 16px;font-size:15px;font-weight:700;color:#111827;border-top:2px solid #ffedd5">Total</td><td style="padding:14px 16px;font-size:18px;font-weight:700;color:#FF6300;text-align:right;border-top:2px solid #ffedd5">${fmt(p.totalAmount)}</td></tr>
  </table>
  ${p.notes ? `<div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:14px 16px;margin-bottom:24px"><p style="margin:0;font-size:12px;font-weight:700;color:#166534;text-transform:uppercase">Notes</p><p style="margin:6px 0 0;font-size:13px;color:#15803d">${p.notes}</p></div>` : ''}
  <p style="margin:0 0 4px;font-size:14px;color:#374151">To confirm, contact us at:</p>
  <p style="margin:0;font-size:14px;color:#374151">📞 <a href="tel:+916357115711" style="color:#FF6300;text-decoration:none">+91 63571 15711</a> &nbsp; 📧 <a href="mailto:info@bagdrop.co" style="color:#FF6300;text-decoration:none">info@bagdrop.co</a></p>
</td></tr>
<tr><td style="background:#f9fafb;border-top:1px solid #e5e7eb;padding:20px 32px;text-align:center">
  <p style="margin:0;font-size:12px;color:#9ca3af">© ${new Date().getFullYear()} Bagdrop Logistics Solutions Pvt. Ltd. · Quote valid for 7 days.</p>
</td></tr>
</table></td></tr></table>
</body></html>`

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from:    'Bagdrop <info@bagdrop.co>',
        to:      p.to,
        subject: `Your Bagdrop Quote — ${p.quoteNumber} (${fmt(p.totalAmount)})`,
        html,
      }),
    })
    return res.ok
  } catch {
    return false
  }
}

