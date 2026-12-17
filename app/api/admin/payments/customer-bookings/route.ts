import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { requireAdminAuth } from '@/lib/admin-auth'

export const runtime = 'nodejs'

// GET /api/admin/payments/customer-bookings?phone=...
// Existing (non-test) bookings for a customer, so a "Customer Advance" payment
// logged from Payment Received can be linked to the booking that already exists
// instead of being saved as a standalone payment (which shows up as a duplicate inquiry).
export async function GET(req: NextRequest) {
  if (!requireAdminAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const digits = (req.nextUrl.searchParams.get('phone') ?? '').replace(/\D/g, '').slice(-10)
  if (digits.length < 10) return NextResponse.json({ bookings: [] })

  const { data, error } = await supabaseAdmin
    .from('bookings')
    .select('id, tracking_id, status, pickup_date, total_amount, customer_name, is_test')
    .ilike('customer_phone', `%${digits}`)
    .order('created_at', { ascending: false })
    .limit(20)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ bookings: (data ?? []).filter(b => !b.is_test) })
}
