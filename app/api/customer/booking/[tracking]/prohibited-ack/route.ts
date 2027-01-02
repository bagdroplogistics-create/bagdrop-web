// Customer: tick "I have read the prohibited-items list". Saved once, with the exact wording and list version.
// Sends nothing and does not change the booking status.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { getCustomer, ownsBooking } from '@/lib/customer-auth'
import { PROHIBITED_ACK_ACTION, PROHIBITED_ACK_TEXT, PROHIBITED_ITEMS_FULL_VERSION } from '@/lib/prohibited-items'

export async function POST(req: NextRequest, { params }: { params: Promise<{ tracking: string }> }) {
  const { tracking } = await params
  const me = await getCustomer(req)
  if (!me) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 })
  const body = await req.json().catch(() => null)
  if (body?.version !== PROHIBITED_ITEMS_FULL_VERSION) return NextResponse.json({ error: 'The list has been updated. Please refresh the page and read it again.' }, { status: 400 })
  const { data: b } = await supabaseAdmin.from('bookings').select('id, customer_phone, customer_email').eq('tracking_id', tracking).maybeSingle()
  if (!b || !ownsBooking(me, b)) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 })

  const { data: had } = await supabaseAdmin.from('booking_audit_log').select('id')
    .eq('booking_id', b.id).eq('action', PROHIBITED_ACK_ACTION).eq('to_value', PROHIBITED_ITEMS_FULL_VERSION).limit(1)
  if (!had?.length) {
    const { error } = await supabaseAdmin.from('booking_audit_log').insert({
      booking_id: b.id, actor: 'customer', action: PROHIBITED_ACK_ACTION, to_value: PROHIBITED_ITEMS_FULL_VERSION, note: PROHIBITED_ACK_TEXT,
    })
    if (error) { console.error('[prohibited-ack]', error.message); return NextResponse.json({ error: 'Could not save your confirmation. Please try again.' }, { status: 500 }) }
  }
  return NextResponse.json({ ok: true })
}
