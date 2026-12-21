// Customer: tell us you paid by UPI QR — UTR + optional screenshot. This NEVER confirms payment;
// it creates a 'pending_verification' record the Bagdrop team checks against bank records.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { getCustomer, ownsBooking } from '@/lib/customer-auth'
import { audit, checkFile, DOC_BUCKET } from '@/lib/booking-documents'
import { nextPaymentId } from '@/lib/number-series'
import { sendEmail } from '@/lib/email'

export async function POST(req: NextRequest, { params }: { params: Promise<{ tracking: string }> }) {
  const { tracking } = await params
  const me = await getCustomer(req)
  if (!me) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 })
  const { data: b } = await supabaseAdmin.from('bookings')
    .select('id, status, payment_status, customer_name, customer_phone, customer_email, is_test').eq('tracking_id', tracking).maybeSingle()
  if (!b || !ownsBooking(me, b)) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 })
  if (['inquiry', 'quote_created', 'quote_sent', 'cancelled', 'rejected'].includes(b.status) || b.payment_status === 'paid')
    return NextResponse.json({ error: 'Payment details cannot be submitted for this booking right now.' }, { status: 409 })

  const form = await req.formData().catch(() => null)
  const utr = String(form?.get('utr') ?? '').trim().toUpperCase()
  const file = form?.get('file')
  if (!/^[A-Z0-9]{8,30}$/.test(utr)) return NextResponse.json({ error: 'Enter a valid UTR / transaction reference (8–30 letters or digits).' }, { status: 400 })

  let path: string | null = null
  if (file instanceof File && file.size > 0) {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const chk = checkFile(bytes, file.type)
    if (!chk.ok) return NextResponse.json({ error: chk.error }, { status: 400 })
    path = `payment-proofs/${b.id}/${Date.now()}-${utr}.${chk.ext ?? 'jpg'}`
    const up = await supabaseAdmin.storage.from(DOC_BUCKET).upload(path, bytes, { contentType: file.type, upsert: false })
    if (up.error) return NextResponse.json({ error: 'Could not store the screenshot. Please try again.' }, { status: 500 })
  }

  const { data: lead } = await supabaseAdmin.from('leads').select('quote_total').eq('booking_id', b.id).maybeSingle()
  const { data: dup } = await supabaseAdmin.from('payments').select('id').eq('booking_id', b.id).eq('payment_reference', utr).maybeSingle()
  if (!dup) {
    await supabaseAdmin.from('payments').insert({
      payment_id: await nextPaymentId(), booking_id: b.id, customer_name: b.customer_name ?? 'Customer', customer_phone: b.customer_phone ?? '',
      amount: Number(lead?.quote_total ?? 0), payment_method: 'upi', payment_status: 'pending_verification', payment_reference: utr,
      notes: `Submitted by customer from dashboard — NOT verified. UTR ${utr}.${path ? ` Screenshot: ${DOC_BUCKET}/${path}` : ''}`,
    })
  }
  await audit(b.id, 'customer', 'payment details submitted (UTR)', utr)
  if (!b.is_test) {
    try { await sendEmail('info@bagdrop.co', `Payment details submitted — ${tracking}`, `<p>${tracking}: customer submitted UTR <b>${utr}</b>${path ? ' with a screenshot' : ''}. Please verify against the bank statement, then approve in admin.</p>`, 'customer-payment-proof') } catch {}
  }
  return NextResponse.json({ ok: true })
}
