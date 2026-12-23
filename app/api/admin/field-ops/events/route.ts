// BAGDROP — Field Ops: what the field team did (admin only).
// GET /api/admin/field-ops/events?[booking_id=<id>][&issues=1][&limit=60]
// With booking_id it also returns the two legs' current owner/status and short-lived
// signed links to that booking's photos. Photos are in a private bucket.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { requireAdmin } from '@/lib/admin-auth'
import { EVIDENCE_BUCKET } from '@/lib/field-ops'
import { effectiveJobStatus } from '@/lib/staff-jobs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!requireAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const sp = req.nextUrl.searchParams
  const bookingId = sp.get('booking_id')
  if (bookingId && !/^[0-9a-f-]{36}$/i.test(bookingId)) return NextResponse.json({ error: 'Invalid booking' }, { status: 400 })
  const limit = Math.min(Math.max(Number(sp.get('limit') ?? 60) || 60, 1), 200)

  let q = supabaseAdmin.from('field_job_events')
    .select('id, booking_id, job_type, staff_id, actor, from_status, to_status, remarks, bags_count, bags_mismatch, evidence_paths, created_at')
    .order('created_at', { ascending: false }).limit(limit)
  if (bookingId) q = q.eq('booking_id', bookingId)
  if (sp.get('issues') === '1') q = q.in('to_status', ['pickup_failed', 'delivery_failed', 'rescheduled_issue'])
  const { data: events, error } = await q
  if (error) return NextResponse.json({ error: 'Could not load updates' }, { status: 500 })

  // Booking references for the feed
  const bIds = [...new Set((events ?? []).map(e => e.booking_id))]
  const tracking = new Map<string, string | null>()
  if (!bookingId && bIds.length) {
    const { data } = await supabaseAdmin.from('bookings').select('id, tracking_id').in('id', bIds)
    for (const b of data ?? []) tracking.set(b.id, b.tracking_id)
  }

  const staffIds = [...new Set((events ?? []).map(e => e.staff_id).filter((x): x is string => !!x))]
  const names = new Map<string, string>()
  if (staffIds.length) {
    const { data } = await supabaseAdmin.from('staff_members').select('id, full_name').in('id', staffIds)
    for (const s of data ?? []) names.set(s.id, s.full_name)
  }

  const out = await Promise.all((events ?? []).map(async e => {
    let photos: string[] = []
    if (bookingId && e.evidence_paths?.length) {
      const signed = await supabaseAdmin.storage.from(EVIDENCE_BUCKET).createSignedUrls(e.evidence_paths as string[], 120)
      photos = (signed.data ?? []).map(s => s.signedUrl).filter((u): u is string => !!u)
    }
    return {
      id: e.id, booking_id: e.booking_id, tracking_id: tracking.get(e.booking_id) ?? null,
      job_type: e.job_type, staff_name: e.staff_id ? names.get(e.staff_id) ?? null : null, actor: e.actor,
      from_status: e.from_status, to_status: e.to_status, remarks: e.remarks,
      bags_count: e.bags_count, bags_mismatch: !!e.bags_mismatch,
      photo_count: e.evidence_paths?.length ?? 0, photos, created_at: e.created_at,
    }
  }))

  let legs: unknown = undefined
  if (bookingId) {
    const { data: b } = await supabaseAdmin.from('bookings')
      .select('status, pickup_staff_id, delivery_staff_id, pickup_job_status, delivery_job_status, total_bags').eq('id', bookingId).maybeSingle()
    if (b) {
      const ids = [b.pickup_staff_id, b.delivery_staff_id].filter((x): x is string => !!x)
      const nm = new Map<string, string>()
      if (ids.length) {
        const { data } = await supabaseAdmin.from('staff_members').select('id, full_name').in('id', ids)
        for (const s of data ?? []) nm.set(s.id, s.full_name)
      }
      legs = {
        booked_bags: b.total_bags, booking_status: b.status,
        pickup: { staff_id: b.pickup_staff_id, staff_name: b.pickup_staff_id ? nm.get(b.pickup_staff_id) ?? null : null, status: effectiveJobStatus('pickup', b.status, b.pickup_job_status) },
        delivery: { staff_id: b.delivery_staff_id, staff_name: b.delivery_staff_id ? nm.get(b.delivery_staff_id) ?? null : null, status: effectiveJobStatus('delivery', b.status, b.delivery_job_status) },
      }
    }
  }
  return NextResponse.json({ events: out, legs }, { headers: { 'Cache-Control': 'no-store' } })
}
