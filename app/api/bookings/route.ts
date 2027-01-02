import { NextResponse, after } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { sendCustomerConfirmation, sendInquiryNotification, type BookingEmailData } from '@/lib/email'
import { sendNewInquiryWhatsApp } from '@/lib/new-inquiry-notification'
import { sendLeadAcknowledgment } from '@/lib/lead-acknowledgment'
import { isAirportDrop, pickupWindowText, windowLabel } from '@/lib/pickup-window'
import { ADDON_SERVICES, SERVICE_TYPES, COVERAGE_CITIES, TIME_SLOTS, TITLE_OPTIONS, DEFAULT_TITLE, type TitleId } from '@/lib/constants'
import { isValidPhoneForCountry, toE164 } from '@/lib/phone-format'
import { DEFAULT_COUNTRY_ISO2 } from '@/lib/phone-countries'
import { nextTrackingId } from '@/lib/number-series'
import { alertCreationFailure } from '@/lib/creation-failure-alert'
import { generateAutoQuoteForLead } from '@/lib/auto-quote'
import { calculatePrice } from '@/lib/pricing'
import { flowQuote, zoneForCityId } from '@/lib/flow-pricing'
import { useCaseById } from '@/lib/use-cases'
import { T2_ARRIVAL_ERROR, asIst, hasArrivalTime, isMumbaiT2Arrival } from '@/lib/t2-arrival'
import { adjustPickup } from '@/lib/pickup-adjust'
import { getAuthUser, identityGateEnabled } from '@/lib/booking-session'

// Defensive last line of defense for bookings.flight_datetime (timestamptz).
// A real incident (BDA-2026-0175, 2026-09-12) traced back to the flight
// time <select> on the booking form emitting a bare "HH:MM" string with no
// date when a customer picked a time before a date — that string went
// straight into this timestamptz column, Postgres rejected it outright,
// and the ENTIRE booking insert failed while the site still told the
// customer their inquiry was received (fixed at the source in
// components/booking/step-schedule.tsx). This only needs a 'T' to look
// like a real ISO datetime rather than a bare date/time fragment — kept
// deliberately loose so it never rejects a genuinely valid value, just the
// bare-time shape that broke the insert.
function sanitizeFlightDateTime(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  return value.includes('T') ? value : null
}

// Best-effort mapping from the old '+91'/'+1'/'+44'/'+1CA' dial-code-string
// convention to an ISO2 country — only hit if a client sends the pre-
// international-support `countryCode` field instead of the new `countryIso2`.
function legacyDialCodeToIso2(countryCode: string | undefined | null): string | null {
  switch (countryCode) {
    case '+91':   return 'IN'
    case '+1':    return 'US'
    case '+1CA':  return 'CA'
    case '+44':   return 'GB'
    default:      return null
  }
}

// ── Duplicate-submission guard ─────────────────────────────────────────────
// A double-click, a slow-network retry or a browser re-submit used to create TWO
// identical inquiries (two tracking numbers, two leads, two sets of alerts).
// Same customer phone + route + pickup date + service + bag count inside this
// window is treated as the SAME request.
const DUPLICATE_WINDOW_MS = 10 * 60 * 1000

type DupFingerprint = {
  phone: string; fromCity: string; toCity: string; pickupDate: string | null
  serviceType: string; totalBags: number
}

// Earliest matching, still-open booking created inside the window (optionally
// ignoring one id — the booking we just inserted).
async function findEarlierDuplicate(fp: DupFingerprint, excludeId?: string) {
  const since = new Date(Date.now() - DUPLICATE_WINDOW_MS).toISOString()
  let q = supabaseAdmin
    .from('bookings')
    .select('id, tracking_id, created_at')
    .eq('customer_phone', fp.phone)
    .eq('from_city', fp.fromCity)
    .eq('to_city', fp.toCity)
    .eq('service_type', fp.serviceType)
    .eq('total_bags', fp.totalBags)
    .gte('created_at', since)
    .neq('status', 'cancelled')
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
    .limit(1)
  q = fp.pickupDate ? q.eq('pickup_date', fp.pickupDate) : q.is('pickup_date', null)
  if (excludeId) q = q.neq('id', excludeId)
  const { data } = await q
  return (data?.[0] as { id: string; tracking_id: string; created_at: string } | undefined) ?? null
}

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { booking } = body
    // Server-side pricing: never trust the browser's numbers. Falls back to the
    // submitted values only if the shared calculator cannot run on this payload.
    let pricing = body.pricing
    if (booking?.useCaseId && typeof booking.flowStd === 'number') {
      // New customer flow: blueprint estimate (lib/flow-pricing.ts), recomputed here from the
      // submitted route / pieces / slot / date. "Others" cities have no zone → no estimate (0);
      // the team prices those by hand.
      const q = flowQuote({
        mode: useCaseById(booking.useCaseId)?.mode ?? 'road',
        uc: booking.useCaseId,
        zoneFrom: zoneForCityId(booking.fromCity), zoneTo: zoneForCityId(booking.toCity),
        std: Number(booking.flowStd) || 0, odd: Number(booking.flowOdd) || 0,
        slotFrom: booking.flowSlot ?? null, date: booking.date ?? '',
      })
      const pieces = (Number(booking.flowStd) || 0) + (Number(booking.flowOdd) || 0)
      pricing = { total: q ? Math.round(q.total) : 0, totalBags: Math.max(1, pieces) }
    } else {
      try { pricing = calculatePrice(booking) } catch { /* keep client pricing */ }
    }
    const intlTraveller = body.residency === 'intl'
    const identityVerificationId: string | undefined =
      typeof body.identityVerificationId === 'string' ? body.identityVerificationId : undefined

    const rawPhoneCheck = booking?.phone?.replace(/\D/g, '') ?? ''
    // countryIso2 is what the booking flow now sends (e.g. 'IN', 'US', 'GB')
    // — countryCode is kept as a fallback so any not-yet-updated caller
    // (older cached client bundle, direct API integration) still works,
    // interpreting a legacy '+1CA'/'+91'-style dial-code string as best-effort.
    const countryIso2 = booking?.countryIso2 || legacyDialCodeToIso2(booking?.countryCode) || DEFAULT_COUNTRY_ISO2
    const phoneValid = isValidPhoneForCountry(rawPhoneCheck, countryIso2)
    if (!booking?.name || !phoneValid) {
      return NextResponse.json(
        { error: 'Name and a valid mobile number are required' },
        { status: 400 }
      )
    }

    // Mumbai T2 arrivals: no scheduled flight arrival time, no inquiry (needed for the MGAS code).
    // Checked before a tracking number is used. Installed mobile apps have this as an optional field
    // and cannot be updated at once, so those are accepted and flagged "Arrival time missing" in admin.
    const t2Arrival = isMumbaiT2Arrival(booking.fromCity, booking.pickupAddress, booking.serviceId)
    if (t2Arrival && booking?.source !== 'mobile-app' && !hasArrivalTime(booking.flightDateTime)) {
      return NextResponse.json({ error: T2_ARRIVAL_ERROR, field: 'flightArrivalTime' }, { status: 400 })
    }
    // Never reject an inquiry over a pickup set before landing: move it to just after (the form already does this).
    if (booking?.source !== 'mobile-app') Object.assign(booking, adjustPickup(booking) ?? {})

    const serviceLabel  = SERVICE_TYPES.find((s: { id: string; label: string }) => s.id === booking.serviceId)?.label ?? booking.serviceId ?? 'Standard Delivery'
    const fromCityLabel = COVERAGE_CITIES.find((c: { id: string; label: string }) => c.id === booking.fromCity)?.label ?? booking.fromCity ?? ''
    const toCityLabel   = COVERAGE_CITIES.find((c: { id: string; label: string }) => c.id === booking.toCity)?.label   ?? booking.toCity   ?? ''
    const timeSlotObj   = TIME_SLOTS.find((t: { id: string; label: string; range?: string }) => t.id === booking.timeSlotId)
    const timeSlotLabel = timeSlotObj
      ? (timeSlotObj.label + (timeSlotObj.range ? ' (' + timeSlotObj.range + ')' : ''))
      : (booking.timeSlotId ?? '')
    // 3-hour windows (homes, hotels) and add-ons have no column of their own, so the team reads them in the notes.
    const pickupWindow = pickupWindowText(booking)
    const dropWindow   = isAirportDrop(booking) ? null : windowLabel(booking.deliveryWindow)
    const addOnNames   = ADDON_SERVICES.filter(a => Array.isArray(booking.addonIds) && booking.addonIds.includes(a.id)).map(a => a.label)
    const requestNotes = [
      pickupWindow && `Pickup window: ${pickupWindow}`,
      dropWindow && `Delivery window: ${dropWindow}`,
      addOnNames.length && `Add-on requested: ${addOnNames.join(', ')}`,
    ].filter(Boolean) as string[]

    let customerTitle: TitleId = TITLE_OPTIONS.includes(booking?.title) ? booking.title : DEFAULT_TITLE
    let customerName    = booking.name.trim()
    let nameNote        = ''   // set when the booking name is replaced by the Aadhaar-verified name
    const customerEmail = booking.email?.trim().toLowerCase() ?? ''
    const rawPhone      = booking.phone?.replace(/\D/g, '') ?? ''
    const customerPhone = toE164(rawPhone, countryIso2)

    // Booking source: the mobile app explicitly sends { booking: { source: 'mobile-app', ... } }.
    // Anything else (including the real website, which sends no source field at all)
    // is treated as 'website'. Whitelisted so an unexpected value can't leak into
    // the tracking ID prefix or lead/CRM source fields.
    const bookingSource: 'mobile-app' | 'website' = booking?.source === 'mobile-app' ? 'mobile-app' : 'website'
    // Atomic, race-safe BDA-YYYY-NNNN tracking ID — was a random 6-char
    // string with a BD-/BDM- prefix per source (e.g. "BD-OGQYCM"), which
    // broke the continuous numbering every other inquiry source uses and
    // isn't sortable/predictable. Source is still fully preserved on the
    // linked lead's `source` column below, so nothing is lost by dropping
    // the source-specific prefix. See lib/number-series.ts.
    // ── Identity gate (only when enabled in settings; otherwise skipped entirely) ──
    // Checked BEFORE a tracking number is consumed. Server-side only: the verified
    // OTP session, the provider-verified identity and the name match are all
    // re-read from the database — nothing the browser says is trusted.
    let gateSessionId: string | null = null
    const gateExtra: Record<string, unknown> = {}
    if (await identityGateEnabled()) {
      const user = await getAuthUser(req)
      if (!user) {
        return NextResponse.json({ error: 'Please verify your mobile number to continue.', reason: 'otp_required' }, { status: 401 })
      }
      if (user.contact !== customerPhone) {
        return NextResponse.json({ error: 'The verified mobile number must match the booking mobile number.', reason: 'phone_mismatch' }, { status: 403 })
      }
      // International travellers: Aadhaar does not apply. They still need the verified OTP session
      // above; the passport is verified manually by the team (flagged in the booking notes).
      if (intlTraveller) {
        const { data: s } = await supabaseAdmin.from('booking_sessions').select('id').eq('user_id', user.id)
          .is('consumed_booking_id', null).order('created_at', { ascending: false }).limit(1).maybeSingle()
        if (s?.id) { gateSessionId = s.id; gateExtra.booking_session_id = s.id }
      }
      // Indian travellers: Aadhaar is verified AFTER the request is saved (/book/verify →
      // /api/identity/start links the verification to this booking). The booking name is replaced
      // by the Aadhaar-verified name at that point (lib/identity/apply-to-booking.ts).
    }
    if (typeof booking?.useCaseId === 'string' && booking.useCaseId) gateExtra.use_case = booking.useCaseId
    if (typeof booking?.travelReference === 'string' && booking.travelReference.trim()) gateExtra.travel_reference = booking.travelReference.trim()

    const dupFp: DupFingerprint = {
      phone: customerPhone, fromCity: fromCityLabel, toCity: toCityLabel,
      pickupDate: booking.date ?? null, serviceType: booking.serviceId ?? '',
      totalBags: Number(pricing?.totalBags ?? booking.bags ?? 1),
    }
    const alreadySaved = await findEarlierDuplicate(dupFp)
    if (alreadySaved) {
      console.log(`[Bookings] Duplicate submission ignored — returning existing ${alreadySaved.tracking_id}`)
      return NextResponse.json({ success: true, trackingId: alreadySaved.tracking_id, id: alreadySaved.id, duplicate: true })
    }

    const trackingId = await nextTrackingId()

    const insertBooking = () => supabaseAdmin
      .from('bookings')
      .insert({
        ...gateExtra,
        tracking_id:    trackingId,
        // Must be a valid admin Booking Workflow status (see STATUS_ORDER_BASE
        // in app/(admin)/admin/quotes/view/[lead_id]/page.tsx) — 'pending' was
        // never one of those steps, so bookings created here silently never
        // matched any workflow step card. 'inquiry' is step 1, same starting
        // point admin-created leads use.
        status:         'inquiry',
        title:          customerTitle,
        customer_name:  customerName,
        customer_email: customerEmail,
        customer_phone: customerPhone,
        customer_phone_country_code: countryIso2,
        customer_phone_national:     rawPhone,
        service_type:   booking.serviceId   ?? '',
        service_label:  serviceLabel,
        from_city:      fromCityLabel,
        to_city:        toCityLabel,
        pickup_address: booking.pickupAddress   ?? null,
        drop_address:   booking.dropAddress    ?? null,
        pickup_date:    booking.date           ?? null,
        delivery_date:  booking.deliveryDate   || null,
        time_slot:      timeSlotLabel,
        flight_number:  booking.flightNumber   ?? null,
        // Collected on step 3 for airport-delivery (BookingState.flightDateTime)
        // but previously never persisted — needed for the "Driver Details
        // Shared" 4-hours-before-arrival automation (see lib/driver-details.ts).
        // Sanitized — see sanitizeFlightDateTime's comment above.
        // T2 arrivals are stored with their real zone (IST) so MGAS screens and messages show the time entered.
        flight_datetime: t2Arrival && hasArrivalTime(booking.flightDateTime) ? asIst(booking.flightDateTime) : sanitizeFlightDateTime(booking.flightDateTime),
        total_bags:     pricing?.totalBags     ?? booking.bags ?? 1,
        bag_details:    (() => {
          const base = booking.bagDetails ?? null
          const hasWedding = Array.isArray(booking.bags)
            ? booking.bags.some((b: { type: string }) => b.type === 'wedding')
            : false
          if (!hasWedding) return base
          return {
            ...(typeof base === 'object' && base !== null ? base : {}),
            weddingGuests:              booking.weddingGuests              ?? null,
            weddingEventType:           booking.weddingEventType           ?? null,
            weddingEventDate:           booking.weddingEventDate           ?? null,
            weddingPickupLocation:      booking.weddingPickupLocation      ?? null,
            weddingDropLocation:        booking.weddingDropLocation        ?? null,
            weddingSpecialInstructions: booking.weddingSpecialInstructions ?? null,
          }
        })(),
        total_amount:   pricing?.total         ?? 0,
        currency:       'INR',
        add_ons:        pricing?.addOns        ?? null,
        notes: (() => {
          const parts: string[] = []
          if (booking.notes?.trim()) parts.push(booking.notes.trim())
          parts.push(...requestNotes)
          if (nameNote) parts.push(nameNote)
          if (booking.weddingEventType) {
            parts.push(`[Wedding] Event: ${booking.weddingEventType}`)
            if (booking.weddingGuests)    parts.push(`Guests: ${booking.weddingGuests}`)
            if (booking.weddingEventDate) parts.push(`Event date: ${booking.weddingEventDate}`)
            if (booking.weddingSpecialInstructions) parts.push(`Notes: ${booking.weddingSpecialInstructions}`)
          }
          return parts.length ? parts.join(' | ') : null
        })(),
        status_history: [{ status: 'inquiry', timestamp: new Date().toISOString(), note: 'Booking request received' }],
      })
      .select()
      .single()

    let { data: savedBooking, error: dbError } = await insertBooking()
    // A title the database does not accept yet (e.g. 'Dr.' before 20270101_title_allow_dr.sql has
    // been run) must never cost us the inquiry, as 'M/S' did on 2026-09-23: save with the default.
    if (dbError?.message?.includes('title_check') && customerTitle !== DEFAULT_TITLE) {
      console.error(`[Bookings] Title '${customerTitle}' rejected by the database, saving ${trackingId} as '${DEFAULT_TITLE}'`)
      customerTitle = DEFAULT_TITLE
      ;({ data: savedBooking, error: dbError } = await insertBooking())
    }

    if (dbError || !savedBooking) {
      console.error('[Bookings] Supabase insert error:', dbError)
      // Booking insert failed outright — no lead is attempted below (gated
      // on savedBooking), so this tracking number vanishes with nothing
      // created anywhere at all, same failure class as the 2026-08-22
      // BDA-2026-0114/0115/0117 incident, on the highest-traffic creation
      // path in the app. Surface it immediately.
      await alertCreationFailure({
        source:        bookingSource === 'mobile-app' ? 'mobile-app-booking' : 'website-booking',
        trackingId,
        failureStage:  'booking_insert',
        customerName,
        customerPhone,
        customerEmail: customerEmail || null,
        errorMessage:  dbError?.message ?? 'Insert returned no row',
        // Full original submission (2026-09-14, post BDA-2026-0175) — lets
        // /api/admin/repair/recreate-lost-inquiry recreate this exactly
        // instead of retyping it from a screenshot.
        rawPayload:    { booking, pricing },
      })
      // 2026-09-12 fix (BDA-2026-0175 incident): this used to fall through
      // and still send the "New Inquiry Received" admin email + return
      // { success: true } to the customer's browser even though NOTHING
      // was saved — the customer saw a normal "thank you" while their
      // inquiry silently vanished, discoverable only via the failure-alert
      // email (which the founder has to notice and manually repair). Now
      // matches app/api/skybird/bookings/route.ts's already-correct
      // behavior: surface it as a real error so the booking form shows the
      // customer something failed and to retry/contact support, instead of
      // a false "success" that hides real data loss.
      return NextResponse.json(
        { error: 'Something went wrong saving your inquiry. Please try again, or contact us directly if it keeps happening.' },
        { status: 500 }
      )
    }

    // Race guard: two identical requests that arrive at the same instant can both pass the
    // pre-check above. If an EARLIER identical booking now exists, this one is the duplicate —
    // remove it before any lead, email or WhatsApp is created, and return the original.
    // The earlier request never deletes itself, so exactly one booking survives.
    try {
      const earlier = await findEarlierDuplicate(dupFp, savedBooking.id)
      if (earlier && (earlier.created_at < savedBooking.created_at ||
          (earlier.created_at === savedBooking.created_at && earlier.id < savedBooking.id))) {
        await supabaseAdmin.from('bookings').delete().eq('id', savedBooking.id)
        console.log(`[Bookings] Race duplicate ${trackingId} removed — keeping ${earlier.tracking_id}`)
        return NextResponse.json({ success: true, trackingId: earlier.tracking_id, id: earlier.id, duplicate: true })
      }
    } catch (dupErr) {
      console.warn('[Bookings] duplicate race check failed (non-fatal):', dupErr)
    }

    // Identity gate: burn the session so this verification cannot create a second booking.
    if (gateSessionId) {
      await supabaseAdmin.from('booking_sessions')
        .update({ consumed_booking_id: savedBooking.id, updated_at: new Date().toISOString() })
        .eq('id', gateSessionId)
        .is('consumed_booking_id', null)
    }

    // ── Auto-create Lead ────────────────────────────────────────────
    // Every website booking gets its own lead row.
    // We check by booking_id (not phone) so repeat customers also appear in leads.
    let ackPromise: Promise<void> = Promise.resolve()
    let estimatePromise: Promise<void> = Promise.resolve()
    if (savedBooking) {
      try {
        // Guard against duplicate lead on API retry: check by booking_id
        const { data: existingLeadForBooking } = await supabaseAdmin
          .from('leads')
          .select('id')
          .eq('booking_id', savedBooking.id)
          .maybeSingle()

        if (!existingLeadForBooking) {
          // Derive from the tracking ID already minted for this booking
          // above — not an independent nextLeadNumber() call, which can
          // drift out of sync with the BDA counter (see
          // nextInquiryNumberPair's comment in lib/number-series.ts).
          const leadNumber = trackingId.replace(/^BDA-/, 'BDL-')

          const { data: newLead, error: leadInsertErr } = await supabaseAdmin.from('leads').insert({
            lead_number:      leadNumber,
            title:            customerTitle,
            name:             customerName,
            phone:            customerPhone,
            email:            customerEmail || null,
            source:           bookingSource,
            status:           'new',
            service_type:     booking.serviceId ?? '',
            service_interest: booking.serviceId ?? '',
            from_city:        fromCityLabel,
            to_city:          toCityLabel,
            pickup_date:      booking.date ?? null,
            travel_date:      booking.date ?? null,
            delivery_date:    booking.deliveryDate || null,
            pickup_address:   booking.pickupAddress ?? null,
            drop_address:     booking.dropAddress ?? null,
            bags_count:       pricing?.totalBags ?? booking.bags ?? 1,
            flight_number:    booking.flightNumber ?? null,
            notes:            `Auto-created from ${bookingSource === 'mobile-app' ? 'mobile app' : 'website'} booking ${trackingId}${requestNotes.length ? ' | ' + requestNotes.join(' | ') : ''}`,
            booking_id:       savedBooking.id,
          }).select('id').single()

          if (leadInsertErr) {
            console.error('[Bookings] Lead insert error:', leadInsertErr.message)
            // Deliberately NOT rolled back — same reasoning as
            // app/api/contact/route.ts: this is a real customer's booking
            // (often with money about to change hands), and deleting it
            // over a rare backend hiccup on the lead side would be far
            // worse than leaving it orphaned-but-visible on the Dashboard,
            // repairable via /api/admin/repair/create-lead-for-booking.
            await alertCreationFailure({
              source:        bookingSource === 'mobile-app' ? 'mobile-app-booking' : 'website-booking',
              trackingId,
              leadNumber,
              failureStage:  'lead_insert',
              customerName,
              customerPhone,
              customerEmail: customerEmail || null,
              errorMessage:  leadInsertErr.message,
              rawPayload:    { booking, pricing },
            })
          } else {
            // Note: lead_id on bookings omitted (column may not exist in all DB schemas).
            // Relationship is maintained via leads.booking_id set above.
            console.log(`[Bookings] Auto-created lead ${leadNumber} for booking ${trackingId}`)
            if (newLead) {
              ackPromise = sendLeadAcknowledgment({
                id:    newLead.id,
                title: customerTitle,
                name:  customerName,
                phone: customerPhone,
                email: customerEmail,
              })
              // Automatic Quote Generation (Founder spec, 2026-10-03) —
              // creates a REAL quote (QT-YYYY-NNNN) + updates the linked
              // booking, using route pricing when known or a flagged
              // ₹10,000 starting figure when not. Never emails/WhatsApps
              // the customer. See lib/auto-quote.ts. Awaited below (via
              // emailResults) same as ackPromise, so Vercel doesn't
              // terminate the function before the write lands.
              estimatePromise = generateAutoQuoteForLead(newLead.id)
            }
          }
        } else {
          // Lead already exists for this booking (API retry or race) — no-op.
          console.log(`[Bookings] Lead already exists for booking ${trackingId} — skipping duplicate`)
        }
      } catch (leadErr) {
        // Non-fatal — booking already saved, just log the lead creation failure
        console.error('[Bookings] Lead auto-create failed (non-fatal):', leadErr)
      }
    }
    // ── End Auto-create Lead ────────────────────────────────────────

    const emailData: BookingEmailData = {
      customerTitle,
      customerName,
      customerEmail,
      customerPhone,
      trackingId,
      serviceLabel,
      fromCity:    fromCityLabel,
      toCity:      toCityLabel,
      date:        booking.date     ?? '',
      timeSlot:    pickupWindow ?? timeSlotLabel,
      totalBags:   pricing?.totalBags ?? booking.bags ?? 1,
      orderId:     savedBooking?.id   ?? trackingId,
    }

    // Notifications and the automatic quote run AFTER the response (Next's after() keeps the function alive
    // until they finish). The booking is already saved, and waiting for them held customers on
    // "Submitting…" for 20+ seconds (BDA-2027-0006, 2027-01-01).
    const inquiryData = {
      inquiryNumber:   trackingId,
      source:          bookingSource,
      customerTitle,
      customerName,
      customerPhone,
      customerEmail,
      serviceType:     booking.serviceId ?? '',
      fromCity:        fromCityLabel,
      toCity:          toCityLabel,
      pickupAddress:   booking.pickupAddress ?? null,
      deliveryAddress: booking.dropAddress   ?? null,
      bagsCount:       pricing?.totalBags ?? booking.bags ?? 1,
      travelDate:      booking.date           ?? null,
      pickupDate:      booking.date           ?? null,
      deliveryDate:    booking.deliveryDate   || null,
      flightNumber:    booking.flightNumber   ?? null,
      notes: (() => {
        const parts: string[] = []
        if (booking.notes?.trim()) parts.push(booking.notes.trim())
        parts.push(...requestNotes)
        if (booking.weddingEventType) parts.push('[Wedding] ' + booking.weddingEventType)
        return parts.join(' | ') || null
      })(),
      submittedAt: new Date().toISOString(),
    }

    const notifications = Promise.allSettled([
      // Customer confirmation (only if email provided)
      ...(customerEmail ? [sendCustomerConfirmation(emailData)] : []),
      // Admin inquiry notification to both info@ and aditya@ with full details
      sendInquiryNotification(inquiryData),
      // Internal ops WhatsApp ping — mirrors the admin email above. See
      // lib/new-inquiry-notification.ts.
      sendNewInquiryWhatsApp(inquiryData),
      // Customer acknowledgment (email + WhatsApp) — see lib/lead-acknowledgment.ts
      ackPromise,
      // Auto Estimate Quote — see lib/estimate-quote.ts
      estimatePromise,
    ]).then(results => results.forEach((r, i) => {
      if (r.status === 'rejected') {
        console.error(`[bookings] email[${i}] rejected:`, r.reason)
      } else {
        console.log(`[bookings] email[${i}] fulfilled`)
      }
    }))
    after(notifications)

    return NextResponse.json({ success: true, trackingId, id: savedBooking?.id })
  } catch (err) {
    console.error('[Bookings] Unexpected error:', err)
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
