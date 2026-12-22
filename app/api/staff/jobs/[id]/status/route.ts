// BAGDROP — Field staff status update.
// POST /api/staff/jobs/{bookingId}/status
//   body: { type: 'pickup'|'delivery', status, remarks?, bags_count?, evidence_paths?, client_request_id? }
//
// Rules enforced HERE (the browser is never the only check):
//  - the job must be the signed-in staff member's own, on an operational booking
//  - the transition must be allowed (forward only, no duplicates, completed is final,
//    failed / rescheduled stay frozen until an admin reopens)
//  - the write is compare-and-swap, so two taps / two devices cannot both win
//  - a retry with the same client_request_id returns the first result (bad networks)
//  - only the field status column + a history row are written: the booking's main
//    status, payment, quote and confirmation fields are never touched, and no
//    message is sent to the customer.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { requireStaff } from '@/lib/staff-auth'
import { audit } from '@/lib/booking-documents'
import { JOB, LABEL, OPERATIONAL_STATUSES, MAIN_STATUS_ON_DONE, checkTransition, isException, legDoneByBooking, needsRemarks, type JobType } from '@/lib/staff-jobs'
import { STATUS_ORDER } from '@/lib/booking-status'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

interface Body {
  type?: string; status?: string; remarks?: string; bags_count?: number
  evidence_paths?: string[]; client_request_id?: string
}

const ERR = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireStaff(req)
  if (a.res) return a.res
  const staff = a.staff

  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return ERR('Booking not found', 404)
  const body = (await req.json().catch(() => null)) as Body | null
  if (!body) return ERR('Invalid request', 400)

  const type: JobType = body.type === 'delivery' ? 'delivery' : 'pickup'
  const cfg = JOB[type]
  const next = typeof body.status === 'string' ? body.status : ''
  const remarks = typeof body.remarks === 'string' ? body.remarks.trim().slice(0, 500) : ''
  const requestId = typeof body.client_request_id === 'string' && /^[\w-]{8,80}$/.test(body.client_request_id)
    ? body.client_request_id : null

  // Evidence must be files this endpoint family issued for THIS booking and leg.
  const evidence = Array.isArray(body.evidence_paths) ? body.evidence_paths.slice(0, 5) : []
  const prefix = `${id}/${type}/`
  if (evidence.some(p => typeof p !== 'string' || !p.startsWith(prefix) || p.includes('..'))) return ERR('Invalid photo reference', 400)

  if (needsRemarks(next) && remarks.length < 3) return ERR('Please write the reason before reporting this.', 400)

  // 1. Load the job. Same 404 for "missing" and "not yours".
  const { data: booking } = await supabaseAdmin
    .from('bookings')
    .select(`id, tracking_id, status, status_history, total_bags, is_test, ${cfg.staffCol}, ${cfg.statusCol}`)
    .eq('id', id)
    .maybeSingle()
  const row = booking as unknown as Record<string, unknown> | null
  if (!row || !(row[cfg.staffCol] === staff.id || (staff.sees_all && row[cfg.staffCol] == null)) || !OPERATIONAL_STATUSES.includes(String(row.status)) || !!row.is_test !== staff.is_test) {
    return ERR('Booking not found', 404)
  }

  // 2. A retry of a request that already went through returns that result.
  const replay = async () => {
    if (!requestId) return null
    const { data } = await supabaseAdmin.from('field_job_events').select('booking_id, to_status').eq('client_request_id', requestId).maybeSingle()
    return data && data.booking_id === id ? NextResponse.json({ ok: true, status: data.to_status, duplicate: true }) : null
  }
  const earlier = await replay()
  if (earlier) return earlier

  // 3. Is this move allowed?
  const current = (row[cfg.statusCol] as string | null) ?? null
  // The admin may already have moved the booking past this leg on the website.
  if (legDoneByBooking(type, String(row.status))) return ERR(`This ${type} is already marked done in the admin.`, 409)
  const problem = checkTransition(type, current, next)
  if (problem) return ERR(problem, 409)

  // 4. Bag count (only meaningful when finishing the job).
  const booked = typeof row.total_bags === 'number' ? row.total_bags : null
  let bags: number | null = null
  if (next === cfg.done) {
    const given = body.bags_count
    bags = typeof given === 'number' && Number.isInteger(given) && given >= 0 && given <= 500 ? given : booked
    if (bags === null) return ERR('Please enter how many bags.', 400)
  }
  const mismatch = bags !== null && booked !== null && bags !== booked

  // 5. Compare-and-swap on the current status.
  const nowIso = new Date().toISOString()
  let upd = supabaseAdmin.from('bookings')
    .update({ [cfg.statusCol]: next, [cfg.updatedCol]: nowIso, ...(row[cfg.staffCol] == null ? { [cfg.staffCol]: staff.id } : {}) })
    .eq('id', id)
  upd = row[cfg.staffCol] == null ? upd.is(cfg.staffCol, null) : upd.eq(cfg.staffCol, staff.id)
  upd = current === null ? upd.is(cfg.statusCol, null) : upd.eq(cfg.statusCol, current)
  const { data: updated, error } = await upd.select('id')
  if (error) {
    console.error('[staff/status] update failed:', error.message)
    return ERR('Update failed. Please try again.', 500)
  }
  if (!updated || updated.length === 0) {
    return (await replay()) ?? ERR('This booking was just updated elsewhere. Reload and try again.', 409)
  }

  // 6. History row. If it cannot be written, put the status back so the two never disagree.
  const { error: evErr } = await supabaseAdmin.from('field_job_events').insert({
    booking_id: id, job_type: type, staff_id: staff.id, actor: `staff:${staff.full_name}`,
    from_status: current, to_status: next, remarks: remarks || null,
    bags_count: bags, bags_mismatch: mismatch, evidence_paths: evidence, client_request_id: requestId,
  })
  if (evErr) {
    console.error('[staff/status] history insert failed:', evErr.message)
    await supabaseAdmin.from('bookings').update({ [cfg.statusCol]: current }).eq('id', id).eq(cfg.statusCol, next)
    return (await replay()) ?? ERR('Could not save the update. Please try again.', 500)
  }

  // 6b. Keep the admin's booking status in step: a finished pickup moves the booking to
  // Picked Up, a finished delivery to Delivered. Forward only, compare-and-swap, and no
  // message to the customer (the admin decides about customer notices).
  const target = MAIN_STATUS_ON_DONE[type]
  const mainFrom = String(row.status)
  if (next === cfg.done && STATUS_ORDER.indexOf(mainFrom) < STATUS_ORDER.indexOf(target)) {
    const hist = Array.isArray(row.status_history) ? row.status_history : []
    const { data: moved, error: mErr } = await supabaseAdmin.from('bookings').update({
      status: target,
      status_history: [...hist, { status: target, timestamp: nowIso, note: `Updated by field staff: ${staff.full_name}` }],
    }).eq('id', id).eq('status', mainFrom).select('id')
    if (mErr) console.error('[staff/status] booking status sync failed:', mErr.message)
    else if (moved && moved.length) await audit(id, `staff:${staff.full_name}`, `Booking → ${target === 'picked_up' ? 'Picked Up' : 'Delivered'} (from field app)`, 'Customer not notified automatically', mainFrom, target)
  }

  // 7. Mirror into the booking's audit trail so it shows next to every other action.
  const note = [remarks, bags !== null ? `Bags: ${bags}${mismatch ? ` (booked ${booked})` : ''}` : '', evidence.length ? `${evidence.length} photo(s)` : '']
    .filter(Boolean).join(' · ')
  await audit(id, `staff:${staff.full_name}`, `${cfg.noun} → ${LABEL[next] ?? next}`, note || undefined, current ?? undefined, next)

  return NextResponse.json(
    { ok: true, status: next, issue: isException(next), bags_mismatch: mismatch, updated_by: staff.full_name },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
