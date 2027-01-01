import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { isMumbaiT2Arrival } from '@/lib/t2-arrival'
import { requireAdminAuth } from '@/lib/admin-auth'

// ── Source attachment ───────────────────────────────────────────────────
// `bookings` has never had a `source` column — only `leads.source` does
// (supabase/migrations/20260618_crm_tables.sql). The Dashboard used to
// guess a booking's source from its tracking_id prefix instead, which
// mislabeled website/contact-form inquiries as "Lead" (see lib/lead-
// source.ts's module comment for the full root-cause writeup, and the
// 2026-08-24 fix). This attaches the REAL source by joining to each
// booking's linked lead via leads.booking_id — the one FK direction that's
// reliably populated at creation (bookings.lead_id is intentionally left
// unset by every current creation path; see the "lead_id on bookings is
// omitted" comments in app/api/bookings/route.ts and app/api/admin/leads/
// route.ts). No data backfill needed: every historical lead already has
// the correct source value, this just makes bookings read it.
async function attachLeadSource<T extends { id: string }>(bookings: T[]): Promise<(T & { source: string | null })[]> {
  const ids = bookings.map(b => b.id).filter(Boolean)
  if (ids.length === 0) return bookings.map(b => ({ ...b, source: null }))

  const { data: leadRows, error } = await supabaseAdmin
    .from('leads')
    .select('booking_id, source')
    .in('booking_id', ids)

  if (error) {
    // Non-fatal — surface bookings without source rather than failing the
    // whole list.
    console.error('[admin/bookings] attachLeadSource lookup failed:', error.message)
    return bookings.map(b => ({ ...b, source: null }))
  }

  const sourceByBookingId = new Map<string, string | null>()
  for (const row of leadRows ?? []) {
    if (row.booking_id) sourceByBookingId.set(row.booking_id, row.source ?? null)
  }
  return bookings.map(b => ({ ...b, source: sourceByBookingId.get(b.id) ?? null }))
}

// Mumbai T2 arrivals only: attach the existing MGAS record (read only, best effort).
async function attachMgas<T extends { id: string }>(rows: T[]): Promise<T[]> {
  const ids = rows.filter(r => {
    const b = r as T & { from_city?: string | null; pickup_address?: string | null; service_type?: string | null }
    return isMumbaiT2Arrival(b.from_city, b.pickup_address, b.service_type)
  }).map(r => r.id)
  if (!ids.length) return rows
  const { data } = await supabaseAdmin.from('mgas_requests').select('booking_id, gen_status, wa_status, codes').in('booking_id', ids)
  const map = new Map((data ?? []).map(m => [m.booking_id as string, m]))
  return rows.map(r => (ids.includes(r.id) ? { ...r, mgas: map.get(r.id) ?? null } : r))
}

export async function GET(req: NextRequest) {
  if (!requireAdminAuth(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { searchParams } = req.nextUrl
  const status         = searchParams.get('status')
  const statuses       = searchParams.get('statuses')        // comma-separated list for phase filter
  const requireQuote   = searchParams.get('require_quote') === 'true'  // Total Confirmed Bookings drill-down only — see KpiView.requireQuote in app/(admin)/admin/page.tsx
  const excludeStatus  = searchParams.get('exclude_status')  // single status to exclude (e.g. 'cancelled')
  const search         = searchParams.get('search')
  const leadId         = searchParams.get('lead_id')         // lookup by lead_id
  const dateFrom       = searchParams.get('date_from')       // inclusive, ISO date/datetime — filters created_at
  const dateTo         = searchParams.get('date_to')         // exclusive, ISO date/datetime — filters created_at
  const updatedFrom    = searchParams.get('updated_from')    // inclusive, ISO date/datetime — filters updated_at
  const updatedTo      = searchParams.get('updated_to')      // exclusive, ISO date/datetime — filters updated_at
  const completedFrom  = searchParams.get('completed_from')  // inclusive, "YYYY-MM-DD" — filters pickup_date, status='completed'
  const completedTo    = searchParams.get('completed_to')    // exclusive, "YYYY-MM-DD"
  // Explicit opt-in only — see the is_test filter below. Used by the New
  // Trip Sheet wizard (app/(admin)/admin/trip-sheets/new/page.tsx) so a
  // deliberately-created Test Mode booking (e.g. a Group Booking used to
  // test the vendor-notification feature) can still be picked to build a
  // trip sheet against, without reopening it to every other list/report
  // that reads this same endpoint.
  const includeTest    = searchParams.get('include_test') === 'true'
  // Bounded pagination: NaN-safe, page >= 1, limit clamped to 1..200 so no
  // caller can ask this endpoint for an unbounded result set.
  const page           = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10) || 1)
  const limit          = Math.min(200, Math.max(1, parseInt(searchParams.get('limit') ?? '50', 10) || 50))
  const offset         = (page - 1) * limit

  // ── Lead-id lookup: return single booking linked to this lead ──────────────
  // 2026-08-27 fix: this used to query bookings.lead_id directly, but that
  // column does not exist (confirmed in production — Postgres error 42703
  // — same root cause already documented and fixed in
  // lib/indemnity-token.ts's resolveIndemnityToken; that comment flagged
  // this exact endpoint as still broken but it was never actually fixed
  // until now). The relationship only exists in the other direction —
  // leads.booking_id references bookings.id — so resolve it from there:
  // look up the lead's booking_id first, then fetch that booking by its
  // real id. Matches app/(admin)/admin/quotes/view/[lead_id]/page.tsx's
  // own comment describing this as the fallback for when a lead's
  // booking_id column itself is null but a booking still references it —
  // that case simply has no booking to find here either way.
  if (leadId) {
    const { data: leadRow, error: leadErr } = await supabaseAdmin
      .from('leads')
      .select('booking_id')
      .eq('id', leadId)
      .maybeSingle()
    if (leadErr) return NextResponse.json({ error: leadErr.message }, { status: 500 })

    let data: Record<string, unknown> | null = null
    if (leadRow?.booking_id) {
      const bookingRes = await supabaseAdmin
        .from('bookings')
        .select('*')
        .eq('id', leadRow.booking_id)
        .maybeSingle()
      if (bookingRes.error) return NextResponse.json({ error: bookingRes.error.message }, { status: 500 })
      data = bookingRes.data
    }

    // Attach the real acquisition source (see attachLeadSource below) so
    // this branch stays consistent with the main list.
    const withSource = data ? (await attachMgas(await attachLeadSource([data as { id: string }])))[0] : null
    return NextResponse.json({ booking: withSource, bookings: withSource ? [withSource] : [], total: withSource ? 1 : 0 })
  }

  let query = supabaseAdmin
    .from('bookings')
    .select('*', { count: 'exact' })
    // Only show rows that are real bookings — must have a tracking_id (BD-XXXXXX)
    // This prevents any accidentally trigger-created rows from showing up
    .not('tracking_id', 'is', null)
    // Test Mode bookings (dummy inquiries created only to test a feature,
    // e.g. Monali Patel / GBL-2026-0001) never appear in the live Dashboard
    // Bookings list / Workflow Phase tabs — founder-reported 2026-09-05.
    // They're still fully manageable from their own dedicated screen
    // (Group Bookings admin list intentionally does NOT apply this filter),
    // and can opt back in here via ?include_test=true (see above).
    .order('created_at', { ascending: false })
    // Stable tiebreak so rows with identical created_at never shuffle or
    // repeat across pages.
    .order('id', { ascending: false })
    .range(offset, offset + limit - 1)

  if (!includeTest) query = query.eq('is_test', false)

  if (completedFrom && completedTo) {
    // Used by the Dashboard Analytics "Current/Last Month Completed
    // Bookings" KPI cards — matches the same pickup_date-based logic
    // (with a completed_month_override escape hatch for the rare booking
    // where pickup_date alone gets the reporting month wrong — see
    // app/api/admin/dashboard-analytics/route.ts's module comment, and
    // COMPLETED_MONTH_OVERRIDE_MIGRATION.sql) the KPI number itself is
    // computed from.
    query = query
      .eq('status', 'completed')
      .or(
        `and(completed_month_override.gte.${completedFrom},completed_month_override.lt.${completedTo}),` +
        `and(completed_month_override.is.null,pickup_date.gte.${completedFrom},pickup_date.lt.${completedTo})`
      )
  } else if (statuses) {
    // Phase filter: match any of the statuses in the list
    query = query.in('status', statuses.split(','))
  } else if (status && status !== 'all') {
    query = query.eq('status', status)
  } else if (excludeStatus) {
    // Default view: exclude a specific status (used to hide cancelled from normal view)
    query = query.neq('status', excludeStatus)
  }

  if (requireQuote) {
    // Total Confirmed Bookings drill-down only. A booking's status can be
    // advanced independently of whether its lead ever actually had a
    // quote generated — found via a real case (a booking sitting at
    // payment_approved whose quote had since been deleted, leaving
    // leads.quote_number null) where it kept showing in this list despite
    // the KPI card's own count already excluding it. Mirrors the same
    // hasQuote guard in app/api/admin/dashboard-analytics/route.ts's
    // 'active' bucket so this list always matches that number. Scoped to
    // this one param rather than applied globally — the Workflow Phase
    // tabs (Payment/Booking/Operations/etc.) deliberately still show
    // quote-less bookings so an admin can find and fix them.
    // Paged in 1000-row chunks: PostgREST silently caps a single response at
    // 1000 rows, which would drop quoted bookings once leads grow past that.
    const quotedBookingIds: string[] = []
    for (let from = 0; from < 50000; from += 1000) {
      const { data: chunk } = await supabaseAdmin
        .from('leads')
        .select('booking_id')
        .not('booking_id', 'is', null)
        .not('quote_number', 'is', null)
        .order('id', { ascending: true })
        .range(from, from + 999)
      for (const l of chunk ?? []) if (l.booking_id) quotedBookingIds.push(l.booking_id as string)
      if (!chunk || chunk.length < 1000) break
    }
    // Pass an impossible id when the list is empty rather than relying on
    // .in()-with-empty-array behavior — guarantees zero rows either way.
    query = query.in('id', quotedBookingIds.length ? quotedBookingIds : ['00000000-0000-0000-0000-000000000000'])
  }

  if (search) {
    query = query.or(
      `customer_name.ilike.%${search}%,customer_email.ilike.%${search}%,tracking_id.ilike.%${search}%,customer_phone.ilike.%${search}%`
    )
  }

  // Date-range filter (used by the Booking Funnel's range control on the
  // dashboard) — scopes counts/rows to bookings created in [date_from, date_to).
  if (dateFrom) query = query.gte('created_at', dateFrom)
  if (dateTo)   query = query.lt('created_at', dateTo)

  // updated_at range filter — used by the Dashboard Analytics "Current/Last
  // Month Completed Bookings" KPI cards, which count a booking toward a
  // month based on when it actually reached 'completed' (see
  // app/api/admin/dashboard-analytics/route.ts), not when it was created.
  // 'completed' is a locked terminal status, so updated_at stops changing
  // the moment a booking reaches it — safe to use as its completion date.
  if (updatedFrom) query = query.gte('updated_at', updatedFrom)
  if (updatedTo)   query = query.lt('updated_at', updatedTo)

  const { data, error, count } = await query

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const bookingsWithSource = await attachMgas(await attachLeadSource(data ?? []))

  return NextResponse.json({ bookings: bookingsWithSource, total: count, page, limit })
}
