// Customer: pay by Razorpay. GET = availability + fee breakdown; POST = create the payment link.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { getCustomer, ownsBooking } from '@/lib/customer-auth'
import { createPaymentLink, feeFor, razorpayEnabled } from '@/lib/razorpay-link'

async function load(req: NextRequest, tracking: string) {
  const me = await getCustomer(req)
  if (!me) return { err: NextResponse.json({ error: 'Please sign in.' }, { status: 401 }) }
  const { data: b } = await supabaseAdmin.from('bookings')
    .select('id, status, payment_status, customer_name, customer_phone, customer_email, is_test').eq('tracking_id', tracking).maybeSingle()
  if (!b || !ownsBooking(me, b)) return { err: NextResponse.json({ error: 'Booking not found.' }, { status: 404 }) }
  const { data: lead } = await supabaseAdmin.from('leads').select('quote_total').eq('booking_id', b.id).maybeSingle()
  const quote = Number(lead?.quote_total ?? 0)
  return { b, quote }
}
const payable = (b: { status: string; payment_status: string | null }) =>
  !['inquiry', 'quote_created', 'quote_sent', 'cancelled', 'rejected'].includes(b.status) && b.payment_status !== 'paid'

export async function GET(req: NextRequest, { params }: { params: Promise<{ tracking: string }> }) {
  const { tracking } = await params
  const r = await load(req, tracking); if (r.err) return r.err
  if (!(await razorpayEnabled()) || !payable(r.b!) || r.quote <= 0) return NextResponse.json({ enabled: false })
  return NextResponse.json({ enabled: true, quote: r.quote, ...(await feeFor(r.quote)) })
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ tracking: string }> }) {
  const { tracking } = await params
  const r = await load(req, tracking); if (r.err) return r.err
  const b = r.b!
  if (!(await razorpayEnabled())) return NextResponse.json({ error: 'Online payment is not available yet. Please pay by UPI QR.' }, { status: 409 })
  if (!payable(b) || r.quote <= 0) return NextResponse.json({ error: 'Payment is not due for this booking.' }, { status: 409 })
  const f = await feeFor(r.quote)  // amount is always computed on the server, never taken from the browser
  try {
    const link = await createPaymentLink({ amountRupees: f.total, bookingId: b.id, tracking, name: b.customer_name ?? 'Customer', phone: b.customer_phone, email: b.customer_email })
    await supabaseAdmin.from('razorpay_payments').insert({ booking_id: b.id, quote_amount: r.quote, gateway_fee: f.fee, amount_charged: f.total, razorpay_link_id: link.id, status: 'created' })
    return NextResponse.json({ url: link.url, ...f, quote: r.quote })
  } catch (e) {
    console.error('[razorpay-link]', e)
    return NextResponse.json({ error: 'Could not create the payment link. Please pay by UPI QR or contact us.' }, { status: 502 })
  }
}
