// BAGDROP — Admin Tracking Inspector (READ-ONLY).
// GET /api/admin/tracking[?stall=24][&q=text][&test=1]
// Every confirmed booking from Confirmed through Delivered, with SLA / attention flags. Never sends anything.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { requireAdmin } from '@/lib/admin-auth'
import { formatCustomerName } from '@/lib/constants'
import { STATUS_ORDER } from '@/lib/booking-status'
import { buildTrackRow } from '@/lib/tracking'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const STATUSES = STATUS_ORDER.slice(STATUS_ORDER.indexOf('confirmed'), STATUS_ORDER.indexOf('delivered') + 1)

export async function GET(req: NextRequest) {
  if (!requireAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const sp = req.nextUrl.searchParams
  const stall = Math.min(240, Math.max(1, Number(sp.get('stall')) || 24))
  const { data, error } = await supabaseAdmin.from('bookings').select('*')
    .in('status', STATUSES).eq('is_test', sp.get('test') === '1')
    .order('pickup_date', { ascending: true, nullsFirst: false }).limit(500)
  if (error) return NextResponse.json({ error: 'Could not load bookings' }, { status: 500 })
  const rows = (data ?? []) as Array<Record<string, unknown>>

  const ids = rows.map(r => String(r.id))
  const leadByBooking = new Map<string, string>()
  if (ids.length) {
    const { data: leads } = await supabaseAdmin.from('leads').select('id, booking_id').in('booking_id', ids)
    for (const l of leads ?? []) if (l.booking_id) leadByBooking.set(String(l.booking_id), String(l.id))
  }
  const staffIds = [...new Set(rows.map(r => r.pickup_staff_id as string | null).filter((x): x is string => !!x))]
  const staffNames = new Map<string, string>()
  if (staffIds.length) {
    const { data: st } = await supabaseAdmin.from('staff_members').select('id, full_name').in('id', staffIds)
    for (const s of st ?? []) staffNames.set(s.id, s.full_name)
  }

  const now = Date.now()
  const needle = (sp.get('q') ?? '').trim().toLowerCase()
  let shipments = rows.map(r => buildTrackRow(r, {
    now, stallHours: stall, leadId: leadByBooking.get(String(r.id)) ?? null,
    staffName: r.pickup_staff_id ? staffNames.get(r.pickup_staff_id as string) ?? null : null,
    displayName: formatCustomerName(r.title as string | null, r.customer_name as string | null) || String(r.customer_name ?? '—'),
  }))
  if (needle) shipments = shipments.filter(s => (s.tracking_id ?? '').toLowerCase().includes(needle) || s.customer_name.toLowerCase().includes(needle) || `${s.from_city} ${s.to_city}`.toLowerCase().includes(needle))

  const maxBreach = (s: { flags: { severity: string; hours: number }[] }) => Math.max(0, ...s.flags.filter(f => f.severity === 'breach').map(f => f.hours))
  const rank = { breached: 0, attention: 1, on_plan: 2 } as const
  shipments.sort((a, b) => rank[a.state] - rank[b.state] || maxBreach(b) - maxBreach(a))

  const summary = {
    in_motion: shipments.length,
    breached: shipments.filter(s => s.state === 'breached').length,
    attention: shipments.filter(s => s.state === 'attention').length,
    on_plan: shipments.filter(s => s.state === 'on_plan').length,
    stall_hours: stall,
  }
  return NextResponse.json({ summary, shipments, generated_at: new Date(now).toISOString() }, { headers: { 'Cache-Control': 'no-store' } })
}
