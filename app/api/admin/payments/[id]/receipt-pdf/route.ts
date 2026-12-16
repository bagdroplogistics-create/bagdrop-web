import { NextRequest, NextResponse } from 'next/server'
import { getAdminRole } from '@/lib/admin-auth'
import { buildPaymentReceiptPdfBuffer } from '@/lib/payment-receipt-pdf'
import { loadPaymentReceiptProps } from '@/lib/payment-receipt-props'

// GET /api/admin/payments/[id]/receipt-pdf — the Payment Receipt PDF for one
// Accounts-approved payment, as real bytes.
//
// Added for the phone admin app's Receipts tab, so the team can download a
// receipt and share it (WhatsApp etc.) from a phone. Read-only: it renders
// the same PaymentReceiptPDF the emailed receipt uses, and sends nothing —
// emailing / WhatsApp-ing the customer stays on POST .../send-receipt.

export const runtime = 'nodejs'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!getAdminRole(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { id } = await params

  const result = await loadPaymentReceiptProps(id)
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })

  try {
    const buf = await buildPaymentReceiptPdfBuffer(result.props)
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${result.filename}"`,
        'Content-Length': String(buf.length),
        'Access-Control-Expose-Headers': 'Content-Disposition',
        'Cache-Control': 'no-store',
      },
    })
  } catch (e) {
    console.error('[Receipt PDF] render failed', e)
    return NextResponse.json({ error: 'Could not generate the receipt PDF.' }, { status: 500 })
  }
}
