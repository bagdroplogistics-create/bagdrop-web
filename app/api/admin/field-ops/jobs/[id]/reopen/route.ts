// BAGDROP — Field Ops: reopen a job the staff reported as failed / rescheduled (admin only).
// POST { type, remarks? }  -> field status goes back to "assigned" so the same
// person (or, after a reassign, someone else) can try again. Completed jobs are final.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { requireAdmin } from '@/lib/admin-auth'
import { audit } from '@/lib/booking-documents'
import { JOB, isException, type JobType } from '@/lib/staff-jobs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!requireAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const body = await req.json().catch(() => null) as { type?: string; remarks?: string } | null
  const type: JobType = body?.type === 'delivery' ? 'delivery' : 'pickup'
  const c = JOB[type]

  const { data } = await supabaseAdmin.from('bookings').select(`id, ${c.staffCol}, ${c.statusCol}`).eq('id', id).maybeSingle()
  const b = data as unknown as Record<string, unknown> | null
  if (!b) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const current = (b[c.statusCol] as string | null) ?? null
  if (!isException(current)) return NextResponse.json({ error: 'Only failed or rescheduled jobs can be reopened.' }, { status: 409 })

  const { data: upd, error } = await supabaseAdmin.from('bookings')
    .update({ [c.statusCol]: b[c.staffCol] ? 'assigned' : null, [c.updatedCol]: new Date().toISOString() })
    .eq('id', id).eq(c.statusCol, current as string).select('id')
  if (error || !upd?.length) return NextResponse.json({ error: 'Could not reopen (changed meanwhile).' }, { status: 409 })

  const remarks = body?.remarks?.trim().slice(0, 500) || null
  await supabaseAdmin.from('field_job_events').insert({
    booking_id: id, job_type: type, staff_id: (b[c.staffCol] as string | null) ?? null, actor: 'admin',
    from_status: current, to_status: 'assigned', remarks: remarks ?? 'Reopened by admin',
  })
  await audit(id, 'admin', `${c.noun} reopened`, remarks ?? undefined, current ?? undefined, 'assigned')
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
}
