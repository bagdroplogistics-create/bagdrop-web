// Customer: get the secure link to read & e-sign the official indemnity bond.
// Creates (or reuses) the bond record silently — NO WhatsApp/email is sent and booking status is unchanged.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { getCustomer, ownsBooking } from '@/lib/customer-auth'
import { generateSecureToken, getIndemnityExpiryDays } from '@/lib/indemnity-notifications'

export async function POST(req: NextRequest, { params }: { params: Promise<{ tracking: string }> }) {
  const { tracking } = await params
  const me = await getCustomer(req)
  if (!me) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 })
  const { data: b } = await supabaseAdmin.from('bookings')
    .select('id, status, customer_phone, customer_email').eq('tracking_id', tracking).maybeSingle()
  if (!b || !ownsBooking(me, b)) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 })
  if (['inquiry', 'quote_created', 'quote_sent', 'cancelled', 'rejected'].includes(b.status)) {
    return NextResponse.json({ error: 'The indemnity bond is available after you accept the quotation.' }, { status: 409 })
  }

  const { data: bond } = await supabaseAdmin.from('indemnity_bonds')
    .select('id, secure_token, token_expires_at, submitted_at').eq('booking_id', b.id).maybeSingle()

  const valid = bond?.secure_token && bond.token_expires_at && new Date(bond.token_expires_at).getTime() > Date.now()
  if (bond && (valid || bond.submitted_at)) {
    return NextResponse.json({ link: `https://www.bagdrop.co/indemnity/${bond.secure_token}`, submitted: !!bond.submitted_at })
  }

  const days = await getIndemnityExpiryDays()
  const payload = {
    booking_id: b.id,
    secure_token: generateSecureToken(),
    token_expires_at: new Date(Date.now() + days * 86400000).toISOString(),
    sent_at: new Date().toISOString(),
    sent_via: ['dashboard'],
    otp_verified: false,
    otp_verified_at: null,
    document_status: 'pending',
  }
  const { error } = bond
    ? await supabaseAdmin.from('indemnity_bonds').update(payload).eq('id', bond.id)
    : await supabaseAdmin.from('indemnity_bonds').insert(payload)
  if (error) return NextResponse.json({ error: 'Could not prepare your bond. Please contact info@bagdrop.co.' }, { status: 500 })
  return NextResponse.json({ link: `https://www.bagdrop.co/indemnity/${payload.secure_token}`, submitted: false })
}
