// Razorpay webhook — signature verified, idempotent, only acts on payments tagged with a Bagdrop booking.
// Payment is recorded ONLY here (server-verified); the browser can never mark a booking paid.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { verifySignature } from '@/lib/razorpay-link'
import { nextPaymentId } from '@/lib/number-series'
import { recomputeBookingPaymentStatus } from '@/lib/payment-status'
import { sendPaymentReceiptAcknowledgment } from '@/lib/payment-receipt-notification'
import { getSetting } from '@/lib/booking-session'
import { audit } from '@/lib/booking-documents'

export async function POST(req: NextRequest) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET
  const raw = await req.text()
  if (!secret || !verifySignature(raw, req.headers.get('x-razorpay-signature'), secret)) {
    console.error(`[razorpay webhook] REJECTED: ${secret ? 'signature mismatch' : 'RAZORPAY_WEBHOOK_SECRET not set'}`)
    return NextResponse.json({ error: 'invalid signature' }, { status: 400 })
  }
  const eventId = req.headers.get('x-razorpay-event-id')
  let ev: any; try { ev = JSON.parse(raw) } catch { return NextResponse.json({ ok: true }) }
  const event: string = ev.event
  console.log(`[razorpay webhook] received ${event} ${eventId ?? ''}`)
  if (!['payment.captured', 'payment_link.paid', 'payment.failed'].includes(event)) return NextResponse.json({ ok: true })

  const pay = ev.payload?.payment?.entity
  const link = ev.payload?.payment_link?.entity
  const notes = { ...(link?.notes ?? {}), ...(pay?.notes ?? {}) }
  const bookingId: string | undefined = notes.bookingId
  const paymentId: string | undefined = pay?.id
  if (!bookingId || notes.source !== 'bagdrop-web' || !paymentId) return NextResponse.json({ ok: true, ignored: true }) // not ours

  // Idempotency: same event or same payment never processed twice.
  if (eventId) {
    const { data: seen } = await supabaseAdmin.from('razorpay_payments').select('id').eq('last_event_id', eventId).maybeSingle()
    if (seen) return NextResponse.json({ ok: true, duplicate: true })
  }
  const { data: booking } = await supabaseAdmin.from('bookings').select('id, customer_name, customer_phone, tracking_id').eq('id', bookingId).maybeSingle()
  if (!booking) return NextResponse.json({ ok: true, ignored: true })

  if (event === 'payment.failed') {
    await audit(bookingId, 'razorpay', 'payment failed', paymentId)
    return NextResponse.json({ ok: true })
  }

  const linkId: string | undefined = link?.id ?? pay?.payment_link_id
  const charged = Number(pay.amount) / 100
  // Find the link row we created (its gateway_fee is the source of truth). payment.captured often carries no
  // link id, so fall back to the booking's open row with the same charged amount.
  type RzRow = { id: string; razorpay_payment_id: string | null; quote_amount: number; gateway_fee: number }
  let existing = null as RzRow | null
  if (linkId) {
    const { data } = await supabaseAdmin.from('razorpay_payments').select('id, razorpay_payment_id, quote_amount, gateway_fee').eq('razorpay_link_id', linkId).maybeSingle()
    existing = data as RzRow | null
  }
  if (!existing) {
    const { data } = await supabaseAdmin.from('razorpay_payments').select('id, razorpay_payment_id, quote_amount, gateway_fee')
      .eq('booking_id', bookingId).is('razorpay_payment_id', null).eq('amount_charged', charged).order('created_at', { ascending: false }).limit(1).maybeSingle()
    existing = data as RzRow | null
  }
  if (!existing) console.warn(`[razorpay webhook] no link row found for ${paymentId}; platform fee unknown, recording full charged amount`)
  const fee = Number(existing?.gateway_fee ?? 0)
  const base = Math.round((charged - fee) * 100) / 100   // the quotation part; the platform fee is not booking revenue

  // ATOMIC claim: Razorpay sends several events (payment.captured + payment_link.paid) for ONE payment, often within
  // milliseconds. Only the request that wins this claim may record the payment; the unique razorpay_payment_id column
  // (and the "is null" guard) make the losers a no-op.
  const row = { status: 'captured', razorpay_payment_id: paymentId, last_event_id: eventId, amount_charged: charged, updated_at: new Date().toISOString() }
  if (existing) {
    const { data: won, error } = await supabaseAdmin.from('razorpay_payments').update(row).eq('id', existing.id).is('razorpay_payment_id', null).select('id')
    if (error?.code === '23505') return NextResponse.json({ ok: true, duplicate: true })
    if (error) { console.error('[razorpay webhook] claim failed', error.message); return NextResponse.json({ error: 'retry' }, { status: 500 }) }
    if (!won || won.length === 0) return NextResponse.json({ ok: true, duplicate: true })
  } else {
    const { error } = await supabaseAdmin.from('razorpay_payments').insert({ booking_id: bookingId, quote_amount: base, gateway_fee: 0, razorpay_link_id: linkId ?? null, ...row })
    if (error?.code === '23505') return NextResponse.json({ ok: true, duplicate: true })
    if (error) { console.error('[razorpay webhook] claim failed', error.message); return NextResponse.json({ error: 'retry' }, { status: 500 }) }
  }

  // If recording fails after the claim, release the claim and return 500 so Razorpay retries (never lose a paid payment).
  const release = async () => {
    if (existing) await supabaseAdmin.from('razorpay_payments').update({ razorpay_payment_id: null, last_event_id: null, status: 'created' }).eq('razorpay_payment_id', paymentId)
    else await supabaseAdmin.from('razorpay_payments').delete().eq('razorpay_payment_id', paymentId)
  }
  let p: { id: string } | null = null
  try {
    const pid = await nextPaymentId()
    const ins = await supabaseAdmin.from('payments').insert({
      payment_id: pid, booking_id: bookingId, customer_name: booking.customer_name ?? 'Customer', customer_phone: booking.customer_phone ?? '',
      amount: base, payment_method: 'razorpay', payment_status: 'paid', payment_reference: paymentId,
      notes: `Razorpay payment link. Charged ₹${charged} incl. platform fee ₹${fee}.`, verified_by: 'razorpay-webhook', verified_at: new Date().toISOString(),
    }).select('id').single()
    if (ins.error || !ins.data) throw new Error(ins.error?.message ?? 'insert returned no row')
    p = ins.data
  } catch (e) {
    console.error('[razorpay webhook] recording payment failed — releasing claim for retry:', e)
    await release()
    return NextResponse.json({ error: 'retry' }, { status: 500 })
  }
  await supabaseAdmin.from('bookings').update({ payment_method: 'razorpay', payment_reference: paymentId }).eq('id', bookingId)
  const ps = await recomputeBookingPaymentStatus(bookingId)
  // A signature-verified Razorpay payment that settles the full amount moves the workflow step to "Payment Received".
  // It does NOT confirm the booking (that still needs the signed bond + ID verified) and sends no customer message.
  try {
    if (ps?.status === 'paid') {
      const { data: bk } = await supabaseAdmin.from('bookings').select('status, status_history').eq('id', bookingId).maybeSingle()
      if (bk && ['accepted', 'payment_pending'].includes(bk.status)) {
        const history = Array.isArray(bk.status_history) ? bk.status_history : []
        history.push({ from: bk.status, to: 'payment_received', timestamp: new Date().toISOString(), changed_by: 'razorpay-webhook', note: `Payment received via Razorpay (${paymentId}, ₹${charged})` })
        await supabaseAdmin.from('bookings').update({ status: 'payment_received', status_history: history }).eq('id', bookingId)
      }
    }
  } catch (e) { console.error('[razorpay webhook] status advance failed (payment itself is recorded):', e) }
  await audit(bookingId, 'razorpay', 'payment verified (webhook)', `${paymentId} ₹${charged}`)
  // Customer receipt is OFF until you approve it (settings key razorpay_send_receipt = 'true').
  if (p?.id && (await getSetting('razorpay_send_receipt', 'false')).toLowerCase() === 'true') await sendPaymentReceiptAcknowledgment(p.id)
  return NextResponse.json({ ok: true })
}
