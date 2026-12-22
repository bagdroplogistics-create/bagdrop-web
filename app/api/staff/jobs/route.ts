// BAGDROP — Field staff job list (phase 2).
// GET /api/staff/jobs?type=pickup|delivery&day=today|tomorrow
// Returns only bookings assigned to the signed-in staff member.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { getStaffFromRequest } from '@/lib/staff-auth'
import { OPERATIONAL_STATUSES, istDate } from '@/lib/staff-jobs'

export async function GET(req: NextRequest) {
  const staff = await getStaffFromRequest(req)
  if (!staff) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const type = req.nextUrl.searchParams.get('type') === 'delivery' ? 'delivery' : 'pickup'
  const day = req.nextUrl.searchParams.get('day') === 'tomorrow' ? 1 : 0
  const date = istDate(day)

  const isPickup = type === 'pickup'
  const dateCol = isPickup ? 'pickup_date' : 'delivery_date'
  const timeCol = isPickup ? 'pickup_time' : 'delivery_time'
  const addrCol = isPickup ? 'pickup_address' : 'delivery_address'
  const cityCol = isPickup ? 'pickup_city' : 'delivery_city'
  const statusCol = isPickup ? 'pickup_job_status' : 'delivery_job_status'
  const instrCol = isPickup ? ', pickup_instructions' : ''

  const { data, error } = await supabaseAdmin
    .from('bookings')
    .select(`id, tracking_id, customer_name, customer_phone, ${dateCol}, ${timeCol}, ${addrCol}, ${cityCol}, total_bags, status, ${statusCol}${instrCol}`)
    .eq('assigned_staff_id', staff.id)
    .eq(dateCol, date)
    .in('status', [...OPERATIONAL_STATUSES])
    .order(timeCol, { ascending: true, nullsFirst: false })

  if (error) return NextResponse.json({ error: 'Could not load jobs' }, { status: 500 })

  return NextResponse.json({ type, date, jobs: data ?? [] })
}
