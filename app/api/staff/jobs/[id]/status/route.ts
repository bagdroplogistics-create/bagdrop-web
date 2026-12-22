// BAGDROP — Field staff status update (phase 2).
// POST /api/staff/jobs/{id}/status  body: { type, status, remarks? }
// Changes only the field status column. The booking's main status,
// payment and quote fields are never touched. No customer messages are sent.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { getStaffFromRequest } from '@/lib/staff-auth'
import { PICKUP_STEPS, DELIVERY_STEPS, checkTransition } from '@/lib/staff-jobs'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaffFromRequest(req)
  if (!staff) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await req.json().catch(() => null) as { type?: string; status?: string } | null
  const isPickup = body?.type !== 'delivery'
  const steps = isPickup ? PICKUP_STEPS : DELIVERY_STEPS
  const statusCol = isPickup ? 'pickup_job_status' : 'delivery_job_status'
  const next = body?.status ?? ''

  const { data: booking } = await supabaseAdmin
    .from('bookings')
    .select(`id, assigned_staff_id, ${statusCol}`)
    .eq('id', id)
    .maybeSingle()

  // Same answer for "not found" and "not yours", so job ids cannot be probed.
  if (!booking || booking.assigned_staff_id !== staff.id) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 })
  }

  const current = (booking as unknown as Record<string, string | null>)[statusCol] ?? null
  const problem = checkTransition(steps, current, next)
  if (problem) return NextResponse.json({ error: problem }, { status: 409 })

  let query = supabaseAdmin
    .from('bookings')
    .update({ [statusCol]: next })
    .eq('id', id)
    .eq('assigned_staff_id', staff.id)
  query = current === null ? query.is(statusCol, null) : query.eq(statusCol, current)

  const { data: updated, error } = await query.select('id')
  if (error) return NextResponse.json({ error: 'Update failed' }, { status: 500 })
  if (!updated || updated.length === 0) {
    return NextResponse.json({ error: 'Status changed by someone else. Reload and try again.' }, { status: 409 })
  }

  return NextResponse.json({ ok: true, status: next, updated_by: staff.full_name })
}
