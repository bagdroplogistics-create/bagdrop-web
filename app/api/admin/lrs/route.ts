import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { findRouteMatch } from '@/lib/city-normalize'
import { computeLrCharges, isValidTiTag } from '@/lib/lr-constants'
import { nextLrNumber, createOrGetLrForBooking, resolveBranchForLr, nextBranchLrNumber, branchSnapshotFields } from '@/lib/lr-auto-create'
import { indianFinancialYear } from '@/lib/financial-year'
import { getBranchAccess } from '@/lib/branch-auth'
import { ilikeValue, normalizeSearch } from '@/lib/lead-search'

export const runtime = 'nodejs'

// ── GET /api/admin/lrs ────────────────────────────────────────
export async function GET(req: NextRequest) {
  const access = await getBranchAccess(req)
  if (!access) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = req.nextUrl
  const status    = searchParams.get('status')
  const search    = searchParams.get('search')
  const branchId  = searchParams.get('branch_id')
  const fy        = searchParams.get('financial_year')
  const bookingId = searchParams.get('booking_id')
  // Pagination is bounded server-side so no caller (old or new) can ask for the
  // whole table in one request — that unbounded read was the root cause of the
  // dashboard slowing down as the lrs table grew.
  const page   = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10) || 1)
  const limit  = Math.min(200, Math.max(1, parseInt(searchParams.get('limit') ?? '50', 10) || 50))
  const offset = (page - 1) * limit
  const bookingIdsParam = (searchParams.get('booking_ids') ?? '').split(',').map(x => x.trim()).filter(Boolean).slice(0, 500)
  const wantSummary = searchParams.get('summary') === '1'

  // ── Search clauses (computed once, shared by the page query and the summary) ──
  const q = normalizeSearch(search)
  let searchClauses: string[] | null = null
  if (q) {
    // Besides the LR's own columns, match the linked booking's Tracking ID
    // and the linked inquiry's Inquiry ID / customer phone, so the table can
    // be searched by any of the identifiers it displays.
    const [bk, ld] = await Promise.all([
      supabaseAdmin.from('bookings').select('id').or(`tracking_id.ilike.${ilikeValue(q)},customer_phone.ilike.${ilikeValue(q)}`).limit(200),
      supabaseAdmin.from('leads').select('booking_id').not('booking_id', 'is', null)
        .or(`lead_number.ilike.${ilikeValue(q)},quote_number.ilike.${ilikeValue(q)}`).limit(200),
    ])
    const linkedBookingIds = Array.from(new Set([
      ...((bk.data ?? []).map(b => b.id as string)),
      ...((ld.data ?? []).map(l => l.booking_id as string)),
    ]))
    const v = ilikeValue(q)
    searchClauses = [
      `lr_number.ilike.${v}`, `consignor_name.ilike.${v}`, `consignee_name.ilike.${v}`,
      `vehicle_number.ilike.${v}`, `eway_bill_number.ilike.${v}`, `consignor_mobile.ilike.${v}`,
      `branch_code.ilike.${v}`, `from_city.ilike.${v}`, `to_city.ilike.${v}`,
    ]
    if (linkedBookingIds.length > 0) searchClauses.push(`booking_id.in.(${linkedBookingIds.join(',')})`)
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const applyFilters = (qb: any) => {
    // Branch-scoped keys only ever see their own branch's LRs — enforced
    // here at the query level (spec section 11: "must be enforced at the
    // backend/database level, not only by frontend filtering"), so this
    // can't be bypassed by a crafted request that omits/changes branch_id.
    // A super_admin (existing admin/staff key) can still additionally
    // narrow by branch_id via the query param, same as any other filter.
    if (access.role === 'branch') qb = qb.eq('branch_id', access.branchId)
    else if (branchId) qb = qb.eq('branch_id', branchId)
    if (fy) qb = qb.eq('financial_year', fy)
    // Used by the New LR form's "Select Booking" mode to proactively show
    // "LR Already Created" before the admin even clicks Generate — spec
    // section 9's 1-booking-to-1-LR duplicate guard.
    if (bookingId) qb = qb.eq('booking_id', bookingId)
    // Used by the "awaiting LR" queue: only the LRs of the bookings it is checking.
    if (bookingIdsParam.length) qb = qb.in('booking_id', bookingIdsParam)
    if (status && status !== 'all') qb = qb.eq('status', status)
    if (searchClauses) qb = qb.or(searchClauses.join(','))
    return qb
  }

  // sort=delivery: upcoming deliveries first (today, tomorrow, … ascending),
  // then LRs with no delivery date, then past deliveries (most recent first).
  // Delivery date lives on the booking/inquiry, not on lrs, so the order is
  // computed from a slim read of the filtered set and then paged.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let rawData: any[] | null = null
  let error: { message: string } | null = null
  let count: number | null = null
  if (searchParams.get('sort') === 'delivery') {
    const slim: { id: string; booking_id: string | null; created_at: string }[] = []
    for (let from = 0; from < 20000; from += 1000) {
      const { data: rows, error: sErr } = await applyFilters(
        supabaseAdmin.from('lrs').select('id, booking_id, created_at')
      ).order('id', { ascending: true }).range(from, from + 999)
      if (sErr) { error = sErr; break }
      if (!rows?.length) break
      slim.push(...rows)
      if (rows.length < 1000) break
    }
    if (!error) {
      const bIds = Array.from(new Set(slim.map(r => r.booking_id).filter((x): x is string => !!x)))
      const delByBooking = new Map<string, string>()
      const chunks: string[][] = []
      for (let i = 0; i < bIds.length; i += 100) chunks.push(bIds.slice(i, i + 100))
      const res = await Promise.all(chunks.map(c => Promise.all([
        supabaseAdmin.from('bookings').select('id, delivery_date').in('id', c),
        supabaseAdmin.from('leads').select('booking_id, delivery_date').in('booking_id', c),
      ])))
      for (const [bk, ld] of res) {
        for (const l of ld.data ?? []) if (l.booking_id && l.delivery_date && !delByBooking.has(l.booking_id)) delByBooking.set(l.booking_id, String(l.delivery_date).slice(0, 10))
        for (const b of bk.data ?? []) if (b.delivery_date) delByBooking.set(b.id, String(b.delivery_date).slice(0, 10))
      }
      const todayIst = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)
      const keyed = slim.map(r => ({ id: r.id, created: r.created_at, d: r.booking_id ? (delByBooking.get(r.booking_id) ?? '') : '' }))
      const rank = (d: string) => (d === '' ? 1 : d >= todayIst ? 0 : 2)
      keyed.sort((a, b) => {
        const ra = rank(a.d), rb = rank(b.d)
        if (ra !== rb) return ra - rb
        if (ra === 0 && a.d !== b.d) return a.d < b.d ? -1 : 1      // upcoming: nearest first
        if (ra === 2 && a.d !== b.d) return a.d < b.d ? 1 : -1      // past: most recent first
        return a.created < b.created ? 1 : a.created > b.created ? -1 : 0
      })
      count = keyed.length
      const pageIds = keyed.slice(offset, offset + limit).map(k => k.id)
      if (pageIds.length) {
        const { data: full, error: fErr } = await supabaseAdmin.from('lrs').select('*').in('id', pageIds)
        if (fErr) error = fErr
        else {
          const byId = new Map((full ?? []).map(r => [r.id as string, r]))
          rawData = pageIds.map(id => byId.get(id)).filter(Boolean)
        }
      } else rawData = []
    }
  } else {
    const r = await applyFilters(
      supabaseAdmin.from('lrs').select('*', { count: 'exact' })
    ).order('created_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + limit - 1)
    rawData = r.data; error = r.error; count = r.count
  }
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = (rawData ?? null) as Array<Record<string, any>> | null

  // Totals across the WHOLE filtered set (not just this page) for the KPI cards.
  // Only two narrow columns are read, and only when the caller asks (filters changed).
  let summary: { total_amount: number; total_bags: number } | undefined
  if (wantSummary) {
    summary = { total_amount: 0, total_bags: 0 }
    for (let from = 0; from < 20000; from += 1000) {
      const { data: rows, error: sErr } = await applyFilters(
        supabaseAdmin.from('lrs').select('total_amount,total_bags')
      ).order('id', { ascending: true }).range(from, from + 999)
      if (sErr || !rows?.length) break
      for (const r of rows) { summary.total_amount += Number(r.total_amount) || 0; summary.total_bags += Number(r.total_bags) || 0 }
      if (rows.length < 1000) break
    }
  }

  // `slim=1` skips enrichment (used by callers that only need booking_id /
  // lr_number, e.g. the "awaiting LR" queue).
  if (searchParams.get('slim') === '1') {
    return NextResponse.json({ lrs: data ?? [], total: count, page, limit, summary })
  }

  // ── Enrich with the linked booking + inquiry ────────────────────────
  // So the LR/GC table can show Inquiry ID, Tracking ID, customer phone,
  // service type, pickup/delivery dates. Ids are fetched in chunks of 100 to
  // keep request URLs short.
  const bookingIds = Array.from(new Set((data ?? []).map(l => l.booking_id as string | null).filter((x): x is string => !!x)))
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bookingMap = new Map<string, any>()
  const leadMap = new Map<string, { id: string; lead_number: string | null; delivery_date: string | null }>()
  // Chunks run in PARALLEL (was a sequential await per 100 ids).
  const chunks: string[][] = []
  for (let i = 0; i < bookingIds.length; i += 100) chunks.push(bookingIds.slice(i, i + 100))
  const results = await Promise.all(chunks.map(chunk => Promise.all([
    supabaseAdmin.from('bookings')
      .select('id, tracking_id, customer_name, customer_phone, service_type, pickup_date, delivery_date, status, total_bags')
      .in('id', chunk),
    supabaseAdmin.from('leads').select('id, booking_id, lead_number, delivery_date').in('booking_id', chunk),
  ])))
  for (const [bk, ld] of results) {
    for (const b of bk.data ?? []) bookingMap.set(b.id, b)
    for (const l of ld.data ?? []) if (l.booking_id && !leadMap.has(l.booking_id)) leadMap.set(l.booking_id, l)
  }
  const lrs = (data ?? []).map(l => {
    const b = l.booking_id ? bookingMap.get(l.booking_id) : null
    const ld = l.booking_id ? leadMap.get(l.booking_id) : null
    return {
      ...l,
      tracking_id:     b?.tracking_id ?? null,
      inquiry_id:      ld?.lead_number ?? null,
      lead_id:         ld?.id ?? null,
      customer_name:   b?.customer_name ?? null,
      customer_phone:  b?.customer_phone ?? l.consignor_mobile ?? null,
      service_type:    b?.service_type ?? null,
      pickup_date:     b?.pickup_date ?? l.lr_date ?? null,
      delivery_date:   b?.delivery_date ?? ld?.delivery_date ?? null,
      booking_status:  b?.status ?? null,
    }
  })

  return NextResponse.json({ lrs, total: count, page, limit, summary })
}

// ── POST /api/admin/lrs ───────────────────────────────────────
// Two entry points, same convention as trip_sheets:
//  (a) booking_id provided — auto-fills consignor/consignee/route/package
//      fields from the linked booking (the primary flow, used by the
//      "Generate LR" button on the Booking Workflow, and now also fired
//      automatically the moment a booking reaches Payment Received — see
//      lib/lr-auto-create.ts, which this delegates to so the manual and
//      automatic paths can never drift apart). Idempotent — if an LR
//      already exists for this booking_id, that one is returned instead
//      of creating a second (created: false in the response).
//  (b) manual: true — no booking exists yet; all fields come from the body.
export async function POST(req: NextRequest) {
  const access = await getBranchAccess(req)
  if (!access) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => null)
  if (!body?.booking_id && !body?.manual) {
    return NextResponse.json({ error: 'booking_id is required (or set manual: true for a manual LR)' }, { status: 400 })
  }

  // A branch-scoped key can only ever create LRs for its own branch —
  // forcing this here (rather than validating-and-rejecting whatever the
  // request sent) means it's impossible for a branch key to create an LR
  // under a different branch even by an honest mistake in the request body.
  if (access.role === 'branch') body.branch_id = access.branchId

  // Ti-Tag is optional — only validated (letters/digits only) if present,
  // for either creation path (booking-linked or manual).
  if (typeof body.ti_tag === 'string' && body.ti_tag.trim() && !isValidTiTag(body.ti_tag.trim())) {
    return NextResponse.json({ error: 'Ti-Tag must be alphanumeric (letters and numbers only)' }, { status: 400 })
  }

  if (body.booking_id) {
    const result = await createOrGetLrForBooking(body.booking_id, body)
    if (result.error) {
      const status = result.error === 'Booking not found' ? 404 : 400
      return NextResponse.json({ error: result.error }, { status })
    }
    return NextResponse.json(
      { lr: result.lr, lr_number: (result.lr as { lr_number?: string } | null)?.lr_number, created: result.created },
      { status: result.created ? 201 : 200 }
    )
  }

  // ── Manual LR — no linked booking ──────────────────────────────────
  if (!body.consignor_name?.trim() || !body.consignee_name?.trim()) {
    return NextResponse.json({ error: 'Consignor and consignee name are required for a manual LR' }, { status: 400 })
  }

  const fromCity = body.from_city || null
  const toCity   = body.to_city   || null

  // Match against Route Master to pick up booking office + GST treatment.
  let route: { id: string; from_branch_code: string | null; to_branch_code: string | null; gst_type: string } | null = null
  if (fromCity && toCity) {
    const { data: routes } = await supabaseAdmin
      .from('lr_routes')
      .select('id, from_city, to_city, from_branch_code, to_branch_code, gst_type')
      .eq('is_active', true)
    route = findRouteMatch(routes ?? [], fromCity, toCity)
  }
  const gstType = (route?.gst_type as 'intrastate' | 'interstate') ?? 'intrastate'

  const charges = {
    freight:       Number(body.freight)        || 0,
    surcharge:     Number(body.surcharge)      || 0,
    local_cartage: Number(body.local_cartage)  || 0,
    last_mile_frt: Number(body.last_mile_frt)  || 0,
    fov:           Number(body.fov)            || 0,
    loading_chg:   Number(body.loading_chg)    || 0,
    unloading_chg: Number(body.unloading_chg)  || 0,
    handling_chg:  Number(body.handling_chg)   || 0,
    gc_charge:     Number(body.gc_charge)      || 0,
    other_charge:  Number(body.other_charge)   || 0,
    eway_bill_chg: Number(body.eway_bill_chg)  || 0,
    aoc:           Number(body.aoc)            || 0,
  }
  const totals = computeLrCharges(charges, gstType)

  // Branch-Wise LR numbering — same resolution as the booking-linked path
  // (lib/lr-auto-create.ts's createOrGetLrForBooking): explicit
  // body.branch_id from the New LR form wins, otherwise auto-suggest from
  // from_city, falling back to the legacy global series if nothing
  // confidently matches.
  const resolvedBranch = await resolveBranchForLr(fromCity, body.branch_id || null)
  const lrNumber = resolvedBranch
    ? (await nextBranchLrNumber(resolvedBranch)).lrNumber
    : await nextLrNumber()
  const branchFields = {
    ...branchSnapshotFields(resolvedBranch),
    financial_year: resolvedBranch ? indianFinancialYear().label : null,
  }

  const consignorName    = body.consignor_name.trim()
  const consigneeName    = body.consignee_name.trim()

  const insertPayload = {
    lr_number:      lrNumber,
    booking_id:     null,
    route_id:       route?.id ?? null,
    ...branchFields,

    // No booking — no pickup_date to inherit, so a manual LR's date comes
    // from the admin's own input (or today, as a last resort). The
    // "LR Date = Pickup Date" mandatory rule only applies when an LR is
    // linked to a real booking (see lib/lr-auto-create.ts).
    lr_date:        body.lr_date || new Date().toISOString().split('T')[0],
    booking_office: body.booking_office || route?.from_branch_code || null,
    vehicle_number: body.vehicle_number || null,
    from_city:      fromCity,
    to_city:        toCity,
    mode:           body.mode || null,

    consignor_name:    consignorName,
    consignor_address: body.consignor_address?.trim() || null,
    consignor_mobile:  body.consignor_mobile?.trim()  || null,
    consignor_email:   body.consignor_email?.trim()   || null,
    consignor_gstin:   body.consignor_gstin?.trim()   || null,

    consignee_name:    consigneeName,
    consignee_address: body.consignee_address?.trim() || null,
    consignee_mobile:  body.consignee_mobile?.trim()  || null,
    consignee_gstin:   body.consignee_gstin?.trim()   || null,

    billed_to_name:    body.billed_to_name?.trim()  || consignorName,
    billed_to_gstin:   body.billed_to_gstin?.trim() || null,
    delivery_address:  body.delivery_address?.trim() || body.consignee_address?.trim() || null,

    invoice_number: body.invoice_number?.trim() || null,
    invoice_value:  body.invoice_value != null ? Number(body.invoice_value) : null,
    eway_bill_number: body.eway_bill_number?.trim() || null,

    total_bags:          Number(body.total_bags) || 1,
    content_description: body.content_description?.trim() || 'HOUSEHOLD BAGGAGE',
    actual_weight:       body.actual_weight     != null ? Number(body.actual_weight)     : null,
    chargeable_weight:   body.chargeable_weight != null ? Number(body.chargeable_weight) : null,
    size_l:              body.size_l != null ? Number(body.size_l) : null,
    size_w:              body.size_w != null ? Number(body.size_w) : null,
    size_h:              body.size_h != null ? Number(body.size_h) : null,
    private_mark:        body.private_mark?.trim() || null,
    ti_tag:              body.ti_tag?.trim() || null,

    ...charges,
    ...totals,

    insurance_by_customer: !!body.insurance_by_customer,
    gst_payable_by:        body.gst_payable_by || 'Consignor',
    payment_terms:          body.payment_terms  || 'To Pay',
    lr_type:                body.lr_type        || 'TBB (MANUAL)',
    delivery_at:             body.delivery_at    || 'Godown',
    remarks:                 body.remarks?.trim() || null,
    prepared_by:              body.prepared_by   || 'admin',

    flight_number: body.flight_number?.trim() || null,
    airline:       body.airline?.trim()       || null,
    arrival_date:  body.arrival_date          || null,
    arrival_time:  body.arrival_time          || null,

    driver_name:   body.driver_name?.trim()   || null,
    driver_mobile: body.driver_mobile?.trim() || null,
    vehicle_type:  body.vehicle_type?.trim()  || null,

    status: 'generated',
    status_history: [{
      from: null, to: 'generated',
      timestamp: new Date().toISOString(),
      changed_by: 'admin',
      note: 'LR created manually (no linked booking)',
    }],
    created_by: 'admin',
  }

  const { data: lr, error } = await supabaseAdmin
    .from('lrs')
    .insert(insertPayload)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ lr, lr_number: lrNumber, created: true }, { status: 201 })
}
