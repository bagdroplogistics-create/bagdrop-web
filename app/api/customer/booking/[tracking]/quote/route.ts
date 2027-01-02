// POST /api/customer/booking/[tracking]/quote  { action: 'accept' | 'decline' }
// The customer can ONLY accept/decline an already-sent quotation. They can never change the amount.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { getCustomer, ownsBooking } from '@/lib/customer-auth'
import { PROHIBITED_ITEMS_FULL_VERSION } from '@/lib/prohibited-items'

export async function POST(req: NextRequest, { params }: { params: Promise<{ tracking: string }> }) {
  const { tracking } = await params
  const me = await getCustomer(req)
  if (!me) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 })

  const body = await req.json().catch(() => null)
  const action = body?.action
  if (action !== 'accept' && action !== 'decline') return NextResponse.json({ error: 'Invalid action.' }, { status: 400 })

  if (action === 'accept' && body?.prohibited_ack !== PROHIBITED_ITEMS_FULL_VERSION) {
    return NextResponse.json({ error: 'Please read the list of items not allowed and tick the box before accepting. If you do not see it, refresh the page.' }, { status: 400 })
  }

  const { data: b } = await supabaseAdmin
    .from('bookings').select('id, status, customer_phone, customer_email, status_history')
    .eq('tracking_id', tracking).maybeSingle()
  if (!b || !ownsBooking(me, b)) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 })
  if (b.status !== 'quote_sent') {
    return NextResponse.json({ error: 'There is no quotation waiting for your response.' }, { status: 409 })
  }

  const { data: lead } = await supabaseAdmin.from('leads').select('quote_expiry_date').eq('booking_id', b.id).maybeSingle()
  const { data: q } = await supabaseAdmin
    .from('quotes').select('id, status, valid_until').eq('booking_id', b.id)
    .order('created_at', { ascending: false }).limit(1).maybeSingle()
  const validUntil = lead?.quote_expiry_date ?? q?.valid_until
  if (validUntil && new Date(validUntil as string).getTime() < Date.now()) {
    return NextResponse.json({ error: 'This quotation has expired. Please contact Bagdrop for a fresh one.' }, { status: 409 })
  }
  const lastNote = Array.isArray(b.status_history) ? String(b.status_history.slice(-1)[0]?.note ?? '') : ''
  if (q?.status === 'rejected' || lastNote.includes('DECLINED')) {
    return NextResponse.json({ error: 'You have already declined this quotation. Please contact Bagdrop if you changed your mind.' }, { status: 409 })
  }

  const now = new Date().toISOString()
  const hist = Array.isArray(b.status_history) ? [...b.status_history] : []

  if (action === 'accept') {
    hist.push({ status: 'accepted', from: 'quote_sent', to: 'accepted', timestamp: now, changed_by: 'customer', note: `Customer accepted the quotation from the dashboard. Prohibited-items list accepted (${PROHIBITED_ITEMS_FULL_VERSION})` })
    // Conditional on the current status so a double click / race can't apply twice.
    const { data: upd } = await supabaseAdmin.from('bookings')
      .update({ status: 'accepted', status_history: hist, updated_at: now })
      .eq('id', b.id).eq('status', 'quote_sent').select('id')
    if (!upd?.length) return NextResponse.json({ error: 'Already responded.' }, { status: 409 })
    if (q) await supabaseAdmin.from('quotes').update({ status: 'accepted' }).eq('id', q.id)
    return NextResponse.json({ ok: true, status: 'accepted' })
  }

  // Decline: keep the booking where it is (admin decides next step) but record it clearly.
  hist.push({ status: 'quote_sent', timestamp: now, changed_by: 'customer', note: 'Customer DECLINED the quotation from the dashboard' })
  await supabaseAdmin.from('bookings').update({ status_history: hist, updated_at: now }).eq('id', b.id)
  if (q) await supabaseAdmin.from('quotes').update({ status: 'rejected' }).eq('id', q.id)
  return NextResponse.json({ ok: true, status: 'declined' })
}
