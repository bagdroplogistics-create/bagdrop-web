// TEMPORARY — preview builds only, removed before merge. Made-up customer, no database access.
import { NextRequest, NextResponse } from 'next/server'
import React from 'react'
import { pdf } from '@react-pdf/renderer'
import QuotePDF from '@/app/(admin)/admin/quotes/view/[lead_id]/QuotePDF'
import OldQuotePDF from './OldQuotePDF'
import { DEFAULT_QUOTE_TERMS_TEXT } from '@/lib/quote-terms'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export async function GET(req: NextRequest) {
  if (process.env.VERCEL_ENV === 'production') return new NextResponse('Not found', { status: 404 })
  const v = req.nextUrl.searchParams.get('v') ?? 'a'
  const old = req.nextUrl.searchParams.get('old') === '1'
  const item = (name: string, amount: number) => ({ name, description: 'Airport-to-Doorstep / Doorstep-to-Airport baggage delivery · SAC 996511', quantity: 1, rate: amount, tax_pct: 5, amount })
  const base = {
    quoteNumber: 'QT-SAMPLE-0001', quoteDate: '2026-12-31', expiryDate: null, leadNumber: 'BDL-SAMPLE', salesperson: null, agentName: null,
    subject: null as string | null, customerName: 'Mr. Sample Customer', customerPhone: '+91 90000 00000', customerEmail: 'sample@example.com',
    fromCity: 'Goa', toCity: 'Bangalore', bagsCount: 2, pickupDate: '2027-01-11', pickupTime: null as string | null, deliveryDate: '2027-01-14', flightNumber: null, pnr: null,
    pickupAddress: 'Reception, Sample Beach Resort, Vaswaddo, Benaulim', dropAddress: '12, Sample Enclave, Nagondanahalli Road, Channasandra, Whitefield, Bangalore 560067',
    lineItems: [item('Transportation of Bags (Upto 2 Bags) — Goa → Bangalore', 10000)], subtotal: 10000, tax: 500, total: 10500, notes: null as string | null, terms: null as string | null,
  }
  const saved = DEFAULT_QUOTE_TERMS_TEXT.split('\n').slice(0, 10).join('\n')
  const props = v === 'a' ? base
    : v === 'b' ? { ...base, subject: 'Transportation of Bags From Goa to Bangalore', terms: saved, pickupTime: '10:30' }
    : v === 'c' ? { ...base, subject: 'Transportation of Bags From Goa to Bangalore', terms: saved, pickupTime: '10:30', notes: 'Please keep the bags locked and ready at the reception.', lineItems: [item('Transportation of Bags (Upto 2 Bags) — Goa → Bangalore', 10000), item('Additional Bag(s) × 3', 6000)], subtotal: 16000, tax: 800, total: 16800, bagsCount: 5 }
    : { ...base, terms: saved, returnFromCity: 'Bangalore', returnToCity: 'Goa', returnBagsCount: 2, returnPickupDate: '2027-01-20', returnDeliveryDate: '2027-01-23', returnLineItems: [item('Transportation of Bags (Upto 2 Bags) — Bangalore → Goa', 10000)], returnSubtotal: 10000, returnTax: 500, returnTotal: 10500 }
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const blob = await pdf(React.createElement((old ? OldQuotePDF : QuotePDF) as any, props) as any).toBlob()
    return new NextResponse(Buffer.from(await blob.arrayBuffer()).toString('base64'), { headers: { 'content-type': 'text/plain' } })
  } catch (e) { return new NextResponse('ERR ' + (e instanceof Error ? e.stack : String(e)), { status: 500 }) }
}
