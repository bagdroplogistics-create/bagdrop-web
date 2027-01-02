// GET /api/customer/booking/[tracking] — the signed-in customer's own booking + latest quotation.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { getCustomer, ownsBooking } from '@/lib/customer-auth'
import { PROHIBITED_ACK_ACTION, PROHIBITED_ITEMS_FULL_VERSION } from '@/lib/prohibited-items'

const COLS =
  'id, tracking_id, status, customer_name, customer_phone, customer_email, service_type, service_label, ' +
  'from_city, to_city, pickup_address, drop_address, pickup_date, delivery_date, time_slot, total_bags, ' +
  'payment_status, status_history, created_at, updated_at'

export async function GET(req: NextRequest, { params }: { params: Promise<{ tracking: string }> }) {
  const { tracking } = await params
  const me = await getCustomer(req)
  if (!me) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 })

  const { data: b } = await supabaseAdmin.from('bookings').select(COLS).eq('tracking_id', tracking).maybeSingle()
  if (!b || !ownsBooking(me, b as never)) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 })

  // The quotation Bagdrop sends lives on the LEAD (quote_number / quote_total etc. — the same data the
  // quote PDF uses). Older records may only have a row in `quotes`, so fall back to that.
  const bid = (b as never as { id: string }).id
  const { data: lead } = await supabaseAdmin.from('leads')
    .select('quote_number, quote_subtotal, quote_discount_amt, quote_tax, quote_total, quote_expiry_date, quote_notes, quote_sent_at')
    .eq('booking_id', bid).maybeSingle()

  let quote: Record<string, unknown> | null = null
  if (lead?.quote_number && Number(lead.quote_total) > 0) {
    const tax = Number(lead.quote_tax ?? 0)
    const total = Number(lead.quote_total)
    quote = { quote_number: lead.quote_number, status: 'sent', base_price: total - tax, cgst: tax / 2, sgst: tax / 2, total_amount: total, valid_until: lead.quote_expiry_date ?? null, notes: lead.quote_notes ?? null }
  } else {
    const { data: q } = await supabaseAdmin.from('quotes')
      .select('quote_number, status, base_price, cgst, sgst, total_amount, valid_until, notes')
      .eq('booking_id', bid).gt('total_amount', 0).order('created_at', { ascending: false }).limit(1).maybeSingle()
    quote = q ?? null
  }
  // Only show a quotation once it has actually been sent (or the customer already responded).
  const sentStatuses = ['quote_sent', 'accepted', 'payment_pending', 'payment_received', 'payment_approved', 'confirmed', 'indemnity_bond_sent', 'indemnity_bond_signed']
  if (!sentStatuses.includes(String((b as never as { status: string }).status))) quote = null

  const declined = Array.isArray((b as never as { status_history?: unknown[] }).status_history) &&
    ((b as never as { status_history: { note?: string }[] }).status_history.slice(-1)[0]?.note ?? '').includes('DECLINED')
  if (quote && declined && (b as never as { status: string }).status === 'quote_sent') quote.status = 'rejected'

  const exp = quote?.valid_until ? new Date(String(quote.valid_until)).getTime() < Date.now() : false
  const expired = exp && !['accepted', 'rejected'].includes(String(quote?.status))
  const { data: ackRow } = await supabaseAdmin.from('booking_audit_log').select('id')
    .eq('booking_id', bid).eq('action', PROHIBITED_ACK_ACTION).eq('to_value', PROHIBITED_ITEMS_FULL_VERSION).limit(1)
  return NextResponse.json({ prohibited_ack: !!ackRow?.length, booking: { ...(b as object), status_history: undefined }, quote: quote ? { ...quote, expired } : null })
}
