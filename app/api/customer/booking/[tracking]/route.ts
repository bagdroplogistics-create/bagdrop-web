// GET /api/customer/booking/[tracking] — the signed-in customer's own booking + latest quotation.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { getCustomer, ownsBooking } from '@/lib/customer-auth'

const COLS =
  'id, tracking_id, status, customer_name, customer_phone, customer_email, service_type, service_label, ' +
  'from_city, to_city, pickup_address, drop_address, pickup_date, delivery_date, time_slot, total_bags, ' +
  'payment_status, created_at, updated_at'

export async function GET(req: NextRequest, { params }: { params: Promise<{ tracking: string }> }) {
  const { tracking } = await params
  const me = await getCustomer(req)
  if (!me) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 })

  const { data: b } = await supabaseAdmin.from('bookings').select(COLS).eq('tracking_id', tracking).maybeSingle()
  if (!b || !ownsBooking(me, b as never)) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 })

  // Latest quotation for this booking (amounts come only from the database).
  const { data: q } = await supabaseAdmin
    .from('quotes')
    .select('quote_number, status, base_price, cgst, sgst, total_amount, valid_until, notes, created_at')
    .eq('booking_id', (b as never as { id: string }).id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  const expired = !!q?.valid_until && new Date(q.valid_until as string).getTime() < Date.now() &&
    !['accepted', 'rejected'].includes(String(q.status))
  return NextResponse.json({ booking: b, quote: q ? { ...q, expired } : null })
}
