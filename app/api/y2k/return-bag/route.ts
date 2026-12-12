import { PROHIBITED_ITEMS_VERSION, PROHIBITED_ACK_TEXT } from '@/lib/prohibited-items'
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { nextTrackingId } from '@/lib/number-series'
import { alertCreationFailure } from '@/lib/creation-failure-alert'

// ─────────────────────────────────────────────────────────────────────────
// Y2K Wedding — Return Bag (Udaipur → Mumbai), one-way, STANDALONE.
//
// Deliberately a SEPARATE route from app/api/y2k/inquiry/route.ts (the
// onward-booking + in-wizard return-leg route). This route:
//   - does not read, write, or depend on anything in y2k/inquiry/route.ts
//   - never requires an onward booking to exist
//   - never auto-confirms (no host-billed pricing assumption carries over —
//     see Founder spec item 8). Every submission lands as a plain 'inquiry'
//     for the admin team to review and action manually.
//   - never invents a price, a payment status, or a delivery guarantee.
//
// Distinguished in the DB purely by existing free-text columns — no schema
// migration needed (service_type/source are `text`, not enums; see
// supabase/migrations/001_bookings.sql and 20260618_crm_tables.sql):
//   bookings.service_type = 'y2k-return-bag'
//   leads.source          = 'y2k-return-inquiry'   (see lib/lead-source.ts)
//   bookings.family_details.type = 'Y2K_WEDDING_RETURN_ONE_WAY'
//
// Notifications (ops WhatsApp ping + guest confirmation email) are wired
// but DORMANT — gated on Y2K_RETURN_NOTIFY_ENABLED, which is not set
// anywhere, so nothing sends until the Founder explicitly turns it on.
// alertCreationFailure() is the one exception: it's the existing ops
// failure-alert safety net every other booking route already uses on a DB
// error, not a customer-facing or routine send, so it stays active.
// ─────────────────────────────────────────────────────────────────────────

// Fixed return-pickup date — mirrors Y2K_RETURN_PICKUP_DATE in app/y2k/
// BookingWizard.tsx (bags collected from the venue the day after the
// wedding ends). Kept as a single fixed date, same convention as the
// existing in-wizard return leg, rather than a free date picker — ops
// capacity for the Udaipur pickup run is planned around this one day.
const RETURN_PICKUP_DATE = '2026-12-19'
const PICKUP_CITY = 'Udaipur'

function generateTestTrackingId(): string {
  const suffix = Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase()
  return `BDA-TEST-${suffix}`
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const {
      name, phone, whatsapp, email,
      hasOnwardBooking, onwardBookingId,
      pickupAddress, deliveryAddress, deliveryCity,
      expectedDeliveryTimeline,
      totalBags, bagDetails,
      submissionId: rawSubmissionId,
      prohibitedAck, testMode,
    } = body

    const isTestMode = testMode === true

    // ── Idempotency: a retry of the same submission returns the original ──
    const submissionId = typeof rawSubmissionId === 'string' && /^[A-Za-z0-9_:-]{8,80}$/.test(rawSubmissionId) ? rawSubmissionId : null
    if (submissionId) {
      const { data: dup } = await supabaseAdmin.from('bookings').select('tracking_id').eq('client_submission_id', submissionId).maybeSingle()
      if (dup?.tracking_id) return NextResponse.json({ success: true, trackingId: dup.tracking_id, testMode: isTestMode, duplicate: true })
    }

    // ── Mandatory-field validation ──────────────────────────────────────
    const digits = String(phone ?? '').replace(/\D/g, '')
    if (!name?.trim() || !/^[6-9]\d{9}$/.test(digits)) {
      return NextResponse.json({ error: 'Name and a valid 10-digit Indian mobile number are required.' }, { status: 400 })
    }
    const waDigits = typeof whatsapp === 'string' ? whatsapp.replace(/\D/g, '') : ''
    if (waDigits && !/^[6-9]\d{9}$/.test(waDigits)) {
      return NextResponse.json({ error: 'WhatsApp number must be a valid 10-digit Indian mobile number, or left blank.' }, { status: 400 })
    }
    const emailTrim = typeof email === 'string' ? email.trim().toLowerCase() : ''
    if (emailTrim && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) {
      return NextResponse.json({ error: 'Please enter a valid email, or leave it blank.' }, { status: 400 })
    }
    if (!pickupAddress?.trim()) {
      return NextResponse.json({ error: 'Please provide the pickup address/location in Udaipur.' }, { status: 400 })
    }
    if (!deliveryAddress?.trim()) {
      return NextResponse.json({ error: 'Please provide the delivery address in Mumbai.' }, { status: 400 })
    }
    const bagsCount = Number(totalBags)
    if (!Number.isInteger(bagsCount) || bagsCount < 1 || bagsCount > 50) {
      return NextResponse.json({ error: 'Total bag count must be a whole number of 1 or more.' }, { status: 400 })
    }

    // Eligibility: hasOnwardBooking / onwardBookingId never block or gate
    // submission — every eligible guest can book, with or without a prior
    // onward booking (Founder spec item 4). onwardBookingId is stored
    // as-is, as a free-text link; it is never looked up or validated
    // against the real bookings table before the submission is accepted.
    const hasOnward = hasOnwardBooking === true || hasOnwardBooking === 'yes'
    const onwardIdTrim = typeof onwardBookingId === 'string' ? onwardBookingId.trim().slice(0, 60) : ''

    // ── Prohibited-items acknowledgement (required, same policy as every
    // other BagDrop booking form) ───────────────────────────────────────
    if (!prohibitedAck || prohibitedAck.accepted !== true || prohibitedAck.version !== PROHIBITED_ITEMS_VERSION) {
      return NextResponse.json({ error: 'Please confirm that you have read the prohibited-items list before submitting.' }, { status: 400 })
    }
    const ackAt = new Date().toISOString()
    const ackNote = `Prohibited-items policy acknowledged [${PROHIBITED_ITEMS_VERSION}] at ${ackAt}: "${PROHIBITED_ACK_TEXT}"`

    const deliveryCityTrim = typeof deliveryCity === 'string' && deliveryCity.trim() ? deliveryCity.trim().slice(0, 100) : 'Mumbai'
    const timelineTrim = typeof expectedDeliveryTimeline === 'string' ? expectedDeliveryTimeline.trim().slice(0, 200) : ''
    const bagDetailsTrim = typeof bagDetails === 'string' ? bagDetails.trim().slice(0, 1000) : ''

    const trackingId = isTestMode ? generateTestTrackingId() : await nextTrackingId()

    let savedBookingId: string | null = null
    try {
      const { data: savedBooking, error: dbError } = await supabaseAdmin.from('bookings').insert({
        tracking_id:    trackingId,
        status:         'inquiry',
        customer_name:  name.trim(),
        customer_email: emailTrim || null,
        customer_phone: '+91' + digits,
        service_type:   'y2k-return-bag',
        service_label:  'Y2K Wedding — Return Bag (Udaipur → Mumbai)' + (isTestMode ? ' [TEST]' : ''),
        from_city:      PICKUP_CITY,
        to_city:        deliveryCityTrim,
        pickup_address: pickupAddress.trim(),
        drop_address:   deliveryAddress.trim(),
        pickup_date:    RETURN_PICKUP_DATE,
        total_bags:     bagsCount,
        ...(submissionId ? { client_submission_id: submissionId } : {}),
        family_details: {
          type:                     'Y2K_WEDDING_RETURN_ONE_WAY',
          hasOnwardBooking:         hasOnward,
          onwardBookingId:          onwardIdTrim || null,
          whatsapp:                 waDigits ? '+91' + waDigits : null,
          expectedDeliveryTimeline: timelineTrim || null,
          bagDetails:               bagDetailsTrim || null,
          submitted_at:             new Date().toISOString(),
          version:                  'y2k-return-v1',
        },
        total_amount:   0,
        currency:       'INR',
        notes: [
          isTestMode ? '[TEST SUBMISSION — safe to delete, does not affect real tracking numbers]' : '',
          '[Y2K_WEDDING_RETURN_ONE_WAY — standalone return-bag booking, independent of onward booking]',
          hasOnward
            ? `Has existing onward booking${onwardIdTrim ? ` — ID provided: ${onwardIdTrim}` : ' — no ID provided'}`
            : 'No existing onward booking (eligible regardless)',
          `Pickup: ${pickupAddress.trim()} (Udaipur, ${RETURN_PICKUP_DATE})`,
          `Delivery: ${deliveryAddress.trim()}, ${deliveryCityTrim}`,
          timelineTrim ? `Expected delivery timeline: ${timelineTrim}` : '',
          bagDetailsTrim ? `Bag details / special instructions: ${bagDetailsTrim}` : '',
          `Total bags: ${bagsCount}`,
          'No price confirmed — pricing/payment not yet configured for this service. Admin to follow up manually.',
          `Prohibited-items policy acknowledged (${PROHIBITED_ITEMS_VERSION}) at ${ackAt}`,
        ].filter(Boolean).join(' | '),
        status_history: [
          { status: 'inquiry', timestamp: new Date().toISOString(), note: 'Y2K Wedding Return-Bag booking received (standalone facility, onward booking not required)' },
          { status: 'inquiry', timestamp: ackAt, note: ackNote, policy_version: PROHIBITED_ITEMS_VERSION, acknowledged_at: ackAt },
        ],
      }).select('id').single()

      if (dbError && (dbError as { code?: string }).code === '23505' && submissionId) {
        const { data: winner } = await supabaseAdmin.from('bookings').select('tracking_id').eq('client_submission_id', submissionId).maybeSingle()
        if (winner?.tracking_id) return NextResponse.json({ success: true, trackingId: winner.tracking_id, testMode: isTestMode, duplicate: true })
      }
      if (dbError) {
        console.error('[y2k/return-bag] DB save error:', dbError)
        await alertCreationFailure({
          source:        'y2k-return-bag',
          trackingId,
          failureStage:  'booking_insert',
          customerName:  name.trim(),
          customerPhone: '+91' + digits,
          customerEmail: emailTrim || null,
          errorMessage:  dbError.message,
          rawPayload:    body,
        })
        return NextResponse.json({ error: 'Could not save your booking. Please try again, or contact us on WhatsApp.' }, { status: 500 })
      }
      savedBookingId = savedBooking?.id ?? null
    } catch (dbErr) {
      console.error('[y2k/return-bag] DB save error:', dbErr)
      await alertCreationFailure({
        source:        'y2k-return-bag',
        trackingId,
        failureStage:  'booking_insert',
        customerName:  name.trim(),
        customerPhone: '+91' + digits,
        customerEmail: emailTrim || null,
        errorMessage:  dbErr instanceof Error ? dbErr.message : String(dbErr),
        rawPayload:    body,
      })
      return NextResponse.json({ error: 'Could not save your booking. Please try again, or contact us on WhatsApp.' }, { status: 500 })
    }

    // ── Auto-create Lead (same pattern as every other inquiry source) ──
    if (savedBookingId) {
      try {
        const { data: existingLeadForBooking } = await supabaseAdmin
          .from('leads').select('id').eq('booking_id', savedBookingId).maybeSingle()

        if (!existingLeadForBooking) {
          const leadNumber = trackingId.replace(/^BDA-/, 'BDL-')
          const { error: leadInsertErr } = await supabaseAdmin.from('leads').insert({
            lead_number:      leadNumber,
            name:             name.trim(),
            phone:            '+91' + digits,
            email:            emailTrim || null,
            // 'y2k-return-inquiry' — distinct from the onward 'y2k-inquiry'
            // source, so the two never collide in the Leads Source filter.
            // See lib/lead-source.ts for the "Y2K Return Bag" label.
            source:           'y2k-return-inquiry',
            status:           'new',
            service_type:     'y2k-return-bag',
            service_interest: 'y2k-return-bag',
            from_city:        PICKUP_CITY,
            to_city:          deliveryCityTrim,
            travel_date:      RETURN_PICKUP_DATE,
            pickup_date:      RETURN_PICKUP_DATE,
            pickup_address:   pickupAddress.trim(),
            drop_address:     deliveryAddress.trim(),
            bags_count:       bagsCount,
            notes: (hasOnward
              ? `Return-bag booking — has onward booking${onwardIdTrim ? ` (${onwardIdTrim})` : ' (no ID provided)'}`
              : 'Return-bag booking — no onward booking') +
              ` — Auto-created from Y2K Wedding Return-Bag page inquiry ${trackingId}` +
              ` | Prohibited-items policy acknowledged (${PROHIBITED_ITEMS_VERSION}) at ${ackAt}`,
            booking_id: savedBookingId,
          }).select('id').single()

          if (leadInsertErr) {
            console.error('[y2k/return-bag] Lead insert error:', leadInsertErr.message)
            await alertCreationFailure({
              source:        'y2k-return-bag',
              trackingId,
              leadNumber,
              failureStage:  'lead_insert',
              customerName:  name.trim(),
              customerPhone: '+91' + digits,
              customerEmail: emailTrim || null,
              errorMessage:  leadInsertErr.message,
              rawPayload:    body,
            })
          } else {
            console.log(`[y2k/return-bag] Auto-created lead ${leadNumber} for booking ${trackingId}`)

            // ── Notifications — DORMANT by default ───────────────────────
            // Nothing below sends unless Y2K_RETURN_NOTIFY_ENABLED=true is
            // explicitly set (it is not set anywhere in this build). This is
            // intentional per Founder spec item 7: build the wiring, but
            // never activate a new live customer-facing or ops send without
            // explicit approval. Flip the env var only after the Founder
            // signs off; nothing else needs to change.
            if (!isTestMode && process.env.Y2K_RETURN_NOTIFY_ENABLED === 'true') {
              try {
                const { sendNewInquiryWhatsApp } = await import('@/lib/new-inquiry-notification')
                await sendNewInquiryWhatsApp({
                  inquiryNumber:   leadNumber,
                  source:          'website',
                  customerName:    name.trim(),
                  customerPhone:   '+91' + digits,
                  customerEmail:   emailTrim || null,
                  serviceType:     'y2k-return-bag',
                  fromCity:        PICKUP_CITY,
                  toCity:          deliveryCityTrim,
                  pickupAddress:   pickupAddress.trim(),
                  deliveryAddress: deliveryAddress.trim(),
                  pickupDate:      RETURN_PICKUP_DATE,
                  bagsCount:       bagsCount,
                  deliveryDate:    RETURN_PICKUP_DATE,
                  notes:           `Y2K Wedding Return-Bag booking ${trackingId}${hasOnward ? ` (onward: ${onwardIdTrim || 'unspecified'})` : ' (no onward booking)'}`,
                  submittedAt:     new Date().toISOString(),
                })
              } catch (notifyErr) {
                console.error('[y2k/return-bag] ops notification failed (non-fatal):', notifyErr)
              }
            } else {
              console.log(`[y2k/return-bag] Notifications dormant (Y2K_RETURN_NOTIFY_ENABLED not set) — ${trackingId}`)
            }
          }
        }
      } catch (leadErr) {
        console.error('[y2k/return-bag] Lead auto-create failed (non-fatal):', leadErr)
      }
    }

    return NextResponse.json({ success: true, trackingId, testMode: isTestMode })
  } catch (err) {
    console.error('[y2k/return-bag] Unhandled error:', err)
    return NextResponse.json({ error: 'Server error. Please try again.' }, { status: 500 })
  }
}
