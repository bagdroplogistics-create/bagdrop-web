// BAGDROP — Field staff: move the booking through Picked Up → In Transit → Out for Delivery → Delivered.
// POST /api/staff/jobs/{bookingId}/progress   body: { status: 'picked_up'|'in_transit'|'out_for_delivery'|'delivered' }
//
// This updates the booking's main status so the admin dashboard stays in step with the field.
// It NEVER sends a message to the customer (no WhatsApp / email) — admin decides about customer notices.
// Rules: forward only; never past Delivered; never touches payment, quote or confirmation fields;
// compare-and-swap so two taps / devices can't both win; every change is written to the audit trail.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { requireStaff } from '@/lib/staff-auth'
import { audit } from '@/lib/booking-documents'
import { STATUS_ORDER } from '@/lib/booking-status'
import { OPERATIONAL_STATUSES } from '@/lib/staff-jobs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const STEPS = ['picked_up', 'in_transit', 'out_for_delivery', 'delivered'] as const
const NICE: Record<string, string> = { picked_up: 'Picked Up', in_transit: 'In Transit', out_for_delivery: 'Out for Delivery', delivered: 'Delivered' }
const ERR = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireStaff(req)
  if (a.res) return a.res
  const staff = a.staff

  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return ERR('Booking not found', 404)
  const body = (await req.json().catch(() => null)) as { status?: string } | null
  const next = body?.status ?? ''
  if (!(STEPS as readonly string[]).includes(next)) return ERR('Unknown status.', 400)

  const { data: bk } = await supabaseAdmin.from('bookings')
    .select('id, status, is_test, status_history, pickup_staff_id, delivery_staff_id')
    .eq('id', id).maybeSingle()
  const row = bk as unknown as { id: string; status: string; is_test: boolean; status_history: unknown; pickup_staff_id: string | null; delivery_staff_id: string | null } | null
  const mine = !!row && (row.pickup_staff_id === staff.id || row.delivery_staff_id === staff.id
    || (staff.sees_all && row.pickup_staff_id == null && row.delivery_staff_id == null))
  if (!row || !mine || !OPERATIONAL_STATUSES.includes(row.status) || !!row.is_test !== staff.is_test) return ERR('Booking not found', 404)

  const cur = STATUS_ORDER.indexOf(row.status)
  const nxt = STATUS_ORDER.indexOf(next)
  if (row.status === next) return ERR('This status is already set.', 409)
  if (row.status === 'delivered' || row.status === 'trip_created' || row.status === 'completed') return ERR('This booking is already delivered.', 409)
  if (nxt <= cur) return ERR('A booking can only move forward.', 409)

  const nowIso = new Date().toISOString()
  const hist = Array.isArray(row.status_history) ? row.status_history : []
  const update: Record<string, unknown> = {
    status: next,
    status_history: [...hist, { status: next, timestamp: nowIso, note: `Updated by field staff: ${staff.full_name}` }],
  }
  // Keep the field-job columns in step so the two views never disagree.
  if (next === 'picked_up') { update.pickup_job_status = 'pickup_completed'; update.pickup_job_updated_at = nowIso; if (row.pickup_staff_id == null) update.pickup_staff_id = staff.id }
  if (next === 'delivered') { update.delivery_job_status = 'delivery_completed'; update.delivery_job_updated_at = nowIso; if (row.delivery_staff_id == null) update.delivery_staff_id = staff.id }

  const { data: done, error } = await supabaseAdmin.from('bookings').update(update).eq('id', id).eq('status', row.status).select('id')
  if (error) { console.error('[staff/progress] update failed:', error.message); return ERR('Update failed. Please try again.', 500) }
  if (!done || done.length === 0) return ERR('This booking was just updated elsewhere. Reload and try again.', 409)

  await audit(id, `staff:${staff.full_name}`, `Field update → ${NICE[next]}`, 'Customer not notified automatically', row.status, next)
  return NextResponse.json({ ok: true, status: next }, { headers: { 'Cache-Control': 'no-store' } })
}
