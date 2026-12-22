// BAGDROP — Field Ops: assign / reassign / unassign jobs (admin only).
// POST { type: 'pickup'|'delivery', staff_id: string|null, booking_ids: string[] }
// Pickup and delivery are assigned separately (different people / cities).
// A staff member can only be given bookings of their own mode (test staff <-> test
// bookings), and only operational bookings. Completed legs are never reassigned.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { requireAdmin } from '@/lib/admin-auth'
import { audit } from '@/lib/booking-documents'
import { JOB, OPERATIONAL_STATUSES, isDone, type JobType } from '@/lib/staff-jobs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  if (!requireAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => null) as { type?: string; staff_id?: string | null; booking_ids?: string[] } | null
  const type: JobType = body?.type === 'delivery' ? 'delivery' : 'pickup'
  const c = JOB[type]
  const ids = Array.isArray(body?.booking_ids) ? [...new Set(body!.booking_ids.filter(x => /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 100) : []
  if (!ids.length) return NextResponse.json({ error: 'Select at least one booking.' }, { status: 400 })
  const staffId = body?.staff_id ?? null

  let staffName = 'unassigned'
  let staffTest = false
  if (staffId) {
    const { data: s } = await supabaseAdmin.from('staff_members').select('id, full_name, active, is_test').eq('id', staffId).maybeSingle()
    if (!s) return NextResponse.json({ error: 'Staff member not found.' }, { status: 404 })
    if (!s.active) return NextResponse.json({ error: 'That staff member is deactivated.' }, { status: 400 })
    staffName = s.full_name; staffTest = !!s.is_test
  }

  const { data: bookings, error } = await supabaseAdmin.from('bookings')
    .select(`id, status, is_test, ${c.staffCol}, ${c.statusCol}`).in('id', ids)
  if (error) return NextResponse.json({ error: 'Could not load bookings' }, { status: 500 })

  const done: string[] = []
  const skipped: { id: string; reason: string }[] = []
  for (const b of (bookings ?? []) as unknown as Array<Record<string, unknown>>) {
    const id = String(b.id)
    if (!OPERATIONAL_STATUSES.includes(String(b.status))) { skipped.push({ id, reason: 'Booking is not confirmed yet' }); continue }
    if (staffId && !!b.is_test !== staffTest) { skipped.push({ id, reason: staffTest ? 'Test staff can only take test bookings' : 'Real staff cannot take test bookings' }); continue }
    if (isDone(type, b[c.statusCol] as string | null)) { skipped.push({ id, reason: `${c.noun} already completed` }); continue }
    if (b[c.staffCol] === staffId) { skipped.push({ id, reason: 'Already assigned to this person' }); continue }

    const { error: uErr } = await supabaseAdmin.from('bookings').update({
      [c.staffCol]: staffId,
      [c.statusCol]: staffId ? 'assigned' : null,       // a new owner always starts at "Assigned"
      [c.updatedCol]: new Date().toISOString(),
    }).eq('id', id)
    if (uErr) { skipped.push({ id, reason: 'Update failed' }); continue }

    await supabaseAdmin.from('field_job_events').insert({
      booking_id: id, job_type: type, staff_id: staffId, actor: 'admin',
      from_status: (b[c.statusCol] as string | null) ?? null, to_status: staffId ? 'assigned' : 'unassigned',
      remarks: staffId ? `Assigned to ${staffName}` : 'Assignment removed',
    })
    await audit(id, 'admin', `${c.noun} ${staffId ? `assigned to ${staffName}` : 'unassigned'}`)
    done.push(id)
  }
  return NextResponse.json({ ok: true, assigned: done.length, skipped }, { headers: { 'Cache-Control': 'no-store' } })
}
