import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { requireAdminAuth } from '@/lib/admin-auth'
import { deliveryDateProblem, firstDateYearProblem } from '@/lib/date-guard'

export const runtime = 'nodejs'

// ── Trip number generator: BDT-YYYY-NNNN ────────────────────
async function nextTripNumber(): Promise<string> {
  const year   = new Date().getFullYear()
  const prefix = `BDT-${year}-`

  const { data } = await supabaseAdmin
    .from('trip_sheets')
    .select('trip_number')
    .like('trip_number', `${prefix}%`)
    .order('trip_number', { ascending: false })
    .limit(1)
    .maybeSingle()

  let nextSeq = 1
  if (data?.trip_number) {
    const last = parseInt(data.trip_number.split('-').pop() ?? '0', 10)
    if (!isNaN(last)) nextSeq = last + 1
  }
  return `${prefix}${String(nextSeq).padStart(4, '0')}`
}

// ── GET /api/admin/trip-sheets ───────────────────────────────
export async function GET(req: NextRequest) {
  if (!requireAdminAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = req.nextUrl
  const status     = searchParams.get('status')
  const vendor      = searchParams.get('vendor')
  const search      = searchParams.get('search')
  const bookingId   = searchParams.get('booking_id')
  // Explicit opt-in only — see the Test Mode exclusion below.
  const includeTest = searchParams.get('include_test') === 'true'
  // Bounded server-side: no caller can pull the whole table in one request.
  const page        = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10) || 1)
  const limit       = Math.min(200, Math.max(1, parseInt(searchParams.get('limit') ?? '50', 10) || 50))
  const offset      = (page - 1) * limit
  const wantSummary = searchParams.get('summary') === '1'

  // ── Test Mode exclusion ──────────────────────────────────────
  // trip_sheets has no is_test column of its own (unlike bookings/leads) —
  // a trip sheet's "test-ness" is entirely inherited from its linked
  // booking. Founder request (2026-09-12): a trip sheet built from a Test
  // Mode booking (e.g. to try out the vendor-notification feature on
  // GBL-2026-0001) must not leak into Dashboard totals or the Trip Sheets
  // list's own income/expense/profit sums — same cross-reference pattern
  // already used by app/api/admin/payments/route.ts for the same problem.
  // Skipped when a specific booking_id was asked for (that's a direct,
  // deliberate lookup — e.g. the "New Trip Sheet" wizard checking for an
  // existing sheet on the exact booking it already has selected) or when
  // the caller explicitly opts in via include_test=true.
  // Fetched unconditionally (not just when excluding) so every returned
  // sheet can also be annotated with is_test — lets the Trip Sheets list
  // page show a TEST badge on any sheet an admin explicitly opts to view
  // via include_test=true or a direct booking_id lookup.
  const { data: testBookings } = await supabaseAdmin
    .from('bookings')
    .select('id')
    .eq('is_test', true)
  const testBookingIdSet = new Set((testBookings ?? []).map(b => b.id as string))

  const excludedTestBookingIds = (!includeTest && !bookingId) ? [...testBookingIdSet] : []

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const applyFilters = (qb: any) => {
    if (status && status !== 'all') qb = qb.eq('status', status)
    if (vendor)     qb = qb.ilike('vendor', `%${vendor}%`)
    // Used by the "New Trip Sheet" wizard to detect whether the selected
    // booking/lead already has a trip sheet, so it can point the admin at
    // the existing one (with its real expenses) instead of them accidentally
    // trying to build a second, blank one for a booking that's already
    // been converted.
    if (bookingId)  qb = qb.eq('booking_id', bookingId)
    if (excludedTestBookingIds.length > 0) {
      // NULL-trap-safe — `NOT IN (...)` alone would also exclude manual trip
      // sheets (booking_id IS NULL), which were never test bookings at all.
      qb = qb.or(`booking_id.is.null,booking_id.not.in.(${excludedTestBookingIds.join(',')})`)
    }
    if (search) {
      qb = qb.or(
        `customer_name.ilike.%${search}%,customer_phone.ilike.%${search}%,trip_number.ilike.%${search}%,driver_name.ilike.%${search}%`
      )
    }
    return qb
  }

  const { data: rawData, error, count } = await applyFilters(
    supabaseAdmin.from('trip_sheets').select('*, trip_expenses(id, actual_cost)', { count: 'exact' })
  ).order('created_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + limit - 1)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = (rawData ?? null) as Array<Record<string, any>> | null

  // Income / expense totals across the WHOLE filtered set (not just this page),
  // for the summary cards. Computed only when the caller asks (filters changed).
  let summary: { total_income: number; total_expense: number } | undefined
  if (wantSummary) {
    summary = { total_income: 0, total_expense: 0 }
    for (let from = 0; from < 20000; from += 1000) {
      const { data: rows, error: sErr } = await applyFilters(
        supabaseAdmin.from('trip_sheets').select('total_income,total_expense,trip_expenses(actual_cost)')
      ).order('id', { ascending: true }).range(from, from + 999)
      if (sErr || !rows?.length) break
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (const r of rows as any[]) {
        summary.total_income += Number(r.total_income) || 0
        const exp = r.trip_expenses?.length
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ? r.trip_expenses.reduce((a: number, e: any) => a + (Number(e.actual_cost) || 0), 0)
          : Number(r.total_expense) || 0
        summary.total_expense += exp
      }
      if (rows.length < 1000) break
    }
  }

  // Compute totals for each sheet from its expenses
  const sheets = (data ?? []).map(s => ({
    ...s,
    total_expense: s.trip_expenses?.reduce((sum: number, e: { actual_cost: number }) => sum + (e.actual_cost || 0), 0) ?? s.total_expense,
    is_test: s.booking_id ? testBookingIdSet.has(s.booking_id) : false,
  }))

  return NextResponse.json({ trip_sheets: sheets, total: count, page, limit, summary })
}

// ── POST /api/admin/trip-sheets ──────────────────────────────
// Two entry points, both produce the exact same trip_sheets row shape:
//  (a) booking_id provided  — auto-fills customer/route fields from the
//      linked booking (original behavior), and advances that booking's
//      status to trip_created.
//  (b) manual: true         — no booking/lead exists yet for this trip
//      (e.g. an ad-hoc job, a corrigendum, a customer handled entirely
//      offline). Customer/route fields come straight from the request body
//      instead. booking_id/quote_id stay null — the trip_sheets.booking_id
//      column is nullable (ON DELETE SET NULL) specifically to support this.
//      No booking exists, so there's nothing to advance to trip_created.
export async function POST(req: NextRequest) {
  if (!requireAdminAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => null)
  if (!body?.booking_id && !body?.manual) {
    return NextResponse.json({ error: 'booking_id is required (or set manual: true for a manual entry)' }, { status: 400 })
  }

  let booking: Record<string, unknown> | null = null
  let quote:   { id: string; total_amount: number | null } | null = null
  let quoteAmount = 0

  if (body.booking_id) {
    // Fetch the confirmed booking to auto-fill fields
    const { data: bk, error: bookingErr } = await supabaseAdmin
      .from('bookings')
      .select('*')
      .eq('id', body.booking_id)
      .single()

    if (bookingErr || !bk) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
    }
    booking = bk

    // Fetch linked quote for quote_id and quote_amount
    const { data: q } = await supabaseAdmin
      .from('quotes')
      .select('id, total_amount, quote_number')
      .eq('booking_id', body.booking_id)
      .maybeSingle()
    quote = q
    quoteAmount = quote?.total_amount ?? Number(bk.total_amount ?? 0)
  } else {
    // Manual entry — no booking/lead backing this trip at all.
    if (!body.customer_name?.trim() || !body.customer_phone?.trim()) {
      return NextResponse.json({ error: 'Customer name and phone are required for a manual trip sheet' }, { status: 400 })
    }
    const dateProblem = firstDateYearProblem({ 'Pickup date': body.pickup_date, 'Delivery date': body.delivery_date })
      ?? deliveryDateProblem({ pickup: body.pickup_date, delivery: body.delivery_date })
    if (dateProblem) return NextResponse.json({ error: dateProblem }, { status: 400 })
    quoteAmount = Number(body.quote_amount) || 0
  }

  // ── Duplicate-trip-sheet guard ──────────────────────────────
  // Found two identical trip sheets in production (same customer, same
  // route, same pickup/delivery date, same income) — almost certainly a
  // double-click or double-submit on "New Trip Sheet" rather than two real
  // shipments, and every roll-up that sums trip_sheets (Dashboard, Trip
  // Sheets totals, the Revenue Report) silently double-counts that income
  // when it happens. Block on an exact match of customer_phone + from_city
  // + to_city + pickup_date (the same fields the user asked for a
  // uniqueness constraint on) unless the caller explicitly passes
  // force: true — kept as an escape hatch for the rare legitimate case of
  // a genuine second shipment for the same customer/route on the same day.
  const dupCustomerPhone = booking ? (booking.customer_phone as string | null) : body.customer_phone?.trim()
  const dupFromCity      = booking ? (booking.from_city      as string | null) : (body.from_city || null)
  const dupToCity        = booking ? (booking.to_city        as string | null) : (body.to_city   || null)
  const dupPickupDate    = booking ? (booking.pickup_date    as string | null) : (body.pickup_date || null)

  if (!body.force && dupCustomerPhone && dupFromCity && dupToCity && dupPickupDate) {
    const { data: dupes } = await supabaseAdmin
      .from('trip_sheets')
      .select('id, trip_number')
      .eq('customer_phone', dupCustomerPhone)
      .eq('from_city', dupFromCity)
      .eq('to_city', dupToCity)
      .eq('pickup_date', dupPickupDate)
      .neq('status', 'cancelled')
      .limit(1)

    if (dupes && dupes.length > 0) {
      return NextResponse.json({
        error: `A trip sheet already exists for this customer, route, and pickup date: ${dupes[0].trip_number}. Check the Trip Sheets list before creating another — if this really is a separate shipment, double-check the pickup date is correct.`,
      }, { status: 409 })
    }
  }

  const tripNumber = await nextTripNumber()

  const { data: sheet, error } = await supabaseAdmin
    .from('trip_sheets')
    .insert({
      trip_number: tripNumber,

      booking_id:  booking?.id ?? null,
      quote_id:    quote?.id   ?? null,

      // Auto-filled from booking, or straight from the request body for a
      // manual entry — either way these are the same plain columns.
      customer_name:   booking ? booking.customer_name  : body.customer_name.trim(),
      customer_phone:  booking ? booking.customer_phone : body.customer_phone.trim(),
      customer_email:  booking ? (booking.customer_email ?? null) : (body.customer_email?.trim() || null),
      service_type:    booking ? booking.service_type  : (body.service_type  || null),
      service_label:   booking ? (booking.service_label ?? booking.service_type) : (body.service_label || body.service_type || null),
      from_city:       booking ? booking.from_city : (body.from_city || null),
      to_city:         booking ? booking.to_city   : (body.to_city   || null),
      pickup_address:  booking ? (booking.pickup_address ?? null) : (body.pickup_address || null),
      drop_address:    booking ? (booking.drop_address   ?? null) : (body.drop_address   || null),
      pickup_date:     booking ? (booking.pickup_date    ?? null) : (body.pickup_date    || null),
      delivery_date:   booking ? (booking.delivery_date  ?? null) : (body.delivery_date  || null),
      // Route Master (2026-09-15): the "select route + enter bags" wizard
      // step lets the admin set/override the bag count right at creation —
      // previously booking mode always forced total_bags to whatever the
      // booking already had, with no way to correct it here. body.total_bags
      // now wins when explicitly supplied, in both booking and manual mode;
      // falls back to the booking's own total_bags exactly as before when
      // it isn't.
      total_bags:      Number(body.total_bags) || (booking ? (booking.total_bags ?? 1) : 1),
      quote_amount:    quoteAmount,
      payment_status:  booking ? (booking.payment_status ?? null) : (body.payment_status || null),

      // Operational fields (from body if provided)
      vendor:             body.vendor             ?? null,
      driver_name:        body.driver_name        ?? null,
      vehicle_number:     body.vehicle_number     ?? null,
      consignment_number: body.consignment_number ?? null,
      luggage_code:       body.luggage_code       ?? null,
      cloak_room_number:  body.cloak_room_number  ?? null,
      pickup_person:      body.pickup_person      ?? null,
      pickup_contact:     body.pickup_contact     ?? null,
      delivery_person:    body.delivery_person    ?? null,
      delivery_contact:   body.delivery_contact   ?? null,
      notes:              body.notes              ?? null,
      remarks:            body.remarks            ?? null,

      // Income
      additional_charges: Number(body.additional_charges) || 0,
      discount:           Number(body.discount)           || 0,
      tax_amount:         Number(body.tax_amount)         || 0,
      total_income:       quoteAmount + (Number(body.additional_charges) || 0)
                          - (Number(body.discount) || 0) + (Number(body.tax_amount) || 0),
      total_expense:      0,
      net_profit:         quoteAmount + (Number(body.additional_charges) || 0)
                          - (Number(body.discount) || 0) + (Number(body.tax_amount) || 0),

      status: 'created',
      status_history: [{
        from:       null,
        to:         'created',
        timestamp:  new Date().toISOString(),
        changed_by: 'admin',
        note:       booking
          ? `Trip sheet created for booking ${(booking as { tracking_id?: string }).tracking_id ?? body.booking_id}`
          : `Trip sheet created manually (no linked booking)`,
      }],
      created_by: 'admin',
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Advance booking status to trip_created if it's at confirmed — only
  // applies when this trip sheet is actually linked to a booking.
  if (booking && ['confirmed', 'payment_approved'].includes(booking.status as string)) {
    const history = (booking.status_history ?? []) as object[]
    history.push({
      from:       booking.status,
      to:         'trip_created',
      timestamp:  new Date().toISOString(),
      changed_by: 'system',
      note:       `Trip sheet ${tripNumber} created`,
    })
    await supabaseAdmin
      .from('bookings')
      .update({ status: 'trip_created', status_history: history })
      .eq('id', booking.id as string)
  }

  return NextResponse.json({ trip_sheet: sheet, trip_number: tripNumber }, { status: 201 })
}
