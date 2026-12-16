// BAGDROP — builds the Payment Receipt PDF props for one payment, on demand.
//
// Used by GET /api/admin/payments/[id]/receipt-pdf (the phone admin app's
// "Share receipt" button). Fills PaymentReceiptPDF exactly the way
// lib/payment-receipt-notification.ts does when it emails the receipt — same
// fields, same Previous Paid / Total Paid ledger rule, same label clean-up —
// but it only reads: it never sends anything and never writes to `payments`.
//
// Same gate as the customer-facing receipt: only an Accounts-approved
// (payment_status 'paid') payment with a real amount gets a receipt, so a
// "PAID" receipt can never be produced for money that hasn't been verified.

import { supabaseAdmin } from './supabase'
import { formatCustomerName } from './constants'
import { countsTowardTotalPaid } from './payment-ledger'
import { SERVICE_TYPE_LABELS, pdfSafe } from './payment-receipt-notification'
import { paymentReceiptPdfFilename } from './payment-receipt-pdf'
import type { PaymentReceiptPDFProps } from '@/app/(admin)/admin/payments/PaymentReceiptPDF'

export type ReceiptPropsResult =
  | { ok: true; props: PaymentReceiptPDFProps; filename: string }
  | { ok: false; status: number; error: string }

export async function loadPaymentReceiptProps(paymentId: string): Promise<ReceiptPropsResult> {
  const { data: payment, error } = await supabaseAdmin
    .from('payments')
    .select('id, payment_id, booking_id, title, customer_name, customer_phone, amount, payment_method, payment_status, payment_reference, payment_date, created_at, notes, verified_by, verified_at, receipt_generated_at')
    .eq('id', paymentId)
    .maybeSingle()
  if (error) return { ok: false, status: 500, error: error.message }
  if (!payment) return { ok: false, status: 404, error: 'Payment not found' }
  if (payment.payment_status !== 'paid') {
    return { ok: false, status: 400, error: 'A receipt is only available once Accounts has approved this payment.' }
  }
  if (Number(payment.amount) <= 0) {
    return { ok: false, status: 400, error: 'This payment is Rs 0 (a verification-only record), so it has no receipt.' }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let booking: Record<string, any> | null = null
  if (payment.booking_id) {
    const { data: bk } = await supabaseAdmin
      .from('bookings')
      .select('id, tracking_id, from_city, to_city, service_label, service_type, total_bags, pickup_date, pickup_address, total_amount')
      .eq('id', payment.booking_id)
      .maybeSingle()
    booking = bk ?? null
  }

  let totalPaidAmount: number | undefined
  let previousPaidAmount: number | undefined
  if (payment.booking_id) {
    const { data: ledgerRows } = await supabaseAdmin
      .from('payments')
      .select('amount, payment_status, payment_method')
      .eq('booking_id', payment.booking_id)
    totalPaidAmount = (ledgerRows ?? [])
      .filter(countsTowardTotalPaid)
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
    previousPaidAmount = Math.max(0, totalPaidAmount - Number(payment.amount))
  }

  let approvalStatus: string | null = null
  if (payment.verified_by) {
    const verifiedDate = payment.verified_at
      ? new Date(payment.verified_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })
      : null
    approvalStatus = `Verified by ${payment.verified_by}` + (verifiedDate ? ` on ${verifiedDate}` : '')
  }

  const displayName = formatCustomerName(payment.title, payment.customer_name) || payment.customer_name

  const props: PaymentReceiptPDFProps = {
    receiptNumber:  payment.payment_id,
    // The date the emailed receipt was first generated, when there was one,
    // so a re-shared copy carries the same receipt date.
    receiptDate:    payment.receipt_generated_at ?? new Date().toISOString(),
    customerName:   displayName,
    customerPhone:  payment.customer_phone,
    customerAddress: pdfSafe(booking?.pickup_address),
    trackingId:     booking?.tracking_id ?? payment.payment_id,
    amount:         Number(payment.amount),
    paymentDate:    payment.created_at ?? payment.payment_date,
    paymentMethod:  payment.payment_method,
    paymentReference: payment.payment_reference,
    route:          booking?.from_city && booking?.to_city ? `${booking.from_city} to ${booking.to_city}` : null,
    serviceLabel:   booking ? (SERVICE_TYPE_LABELS[booking.service_type ?? ''] ?? pdfSafe(booking.service_label) ?? booking.service_type ?? null) : null,
    bagsCount:      booking?.total_bags ?? null,
    pickupDate:     booking?.pickup_date ?? null,
    notes:          pdfSafe(payment.notes),
    previousPaidAmount,
    totalPaidAmount,
    bookingTotalAmount: booking?.total_amount ?? undefined,
    approvalStatus,
  }

  return { ok: true, props, filename: paymentReceiptPdfFilename(payment.payment_id) }
}
