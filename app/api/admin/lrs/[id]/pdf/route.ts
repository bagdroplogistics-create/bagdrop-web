import { NextRequest, NextResponse } from 'next/server'
import React from 'react'
import { pdf } from '@react-pdf/renderer'
import { supabaseAdmin } from '@/lib/supabase'
import { getBranchAccess, canAccessBranch } from '@/lib/branch-auth'
import LRPDF from '@/components/admin/LRPDF'
import { lrPdfProps } from '@/lib/lr-pdf-props'
import { lrFileBase } from '@/lib/lr-filename'

// GET /api/admin/lrs/[id]/pdf — real PDF bytes for one LR / GC note.
//
// Added for the phone admin app (admin-app/), same reason as
// /api/admin/invoices/[id]/pdf: the website's LR page builds the PDF in the
// browser with @react-pdf/renderer, which React Native can't do, so the phone
// downloads the bytes from here and shares them (WhatsApp etc.). Read-only:
// it renders the same LRPDF component through the same lrPdfProps() mapping
// the website uses, and changes nothing in the database.

export const runtime = 'nodejs'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await getBranchAccess(req)
  if (!access) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { id } = await params

  const { data: lr, error } = await supabaseAdmin.from('lrs').select('*').eq('id', id).maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!lr) return NextResponse.json({ error: 'LR not found' }, { status: 404 })
  if (!canAccessBranch(access, lr.branch_id)) {
    return NextResponse.json({ error: 'This key does not have access to that LR' }, { status: 403 })
  }

  // Same booking-date lookup as GET /api/admin/lrs/[id], so the PDF's
  // pickup/delivery dates match what the website prints.
  let bookingPickupDate: string | null = null
  let bookingDeliveryDate: string | null = null
  if (lr.booking_id) {
    const [{ data: bk }, { data: ld }] = await Promise.all([
      supabaseAdmin.from('bookings').select('pickup_date, delivery_date').eq('id', lr.booking_id).maybeSingle(),
      supabaseAdmin.from('leads').select('delivery_date').eq('booking_id', lr.booking_id).limit(1).maybeSingle(),
    ])
    bookingPickupDate = (bk?.pickup_date as string | null) ?? null
    bookingDeliveryDate = (bk?.delivery_date as string | null) ?? (ld?.delivery_date as string | null) ?? null
  }

  const row = { ...lr, booking_pickup_date: bookingPickupDate, booking_delivery_date: bookingDeliveryDate }
  const props = lrPdfProps(row, { stampSrc: `${req.nextUrl.origin}/legal/bagdrop-stamp.png` })

  try {
    const element = React.createElement(LRPDF, props)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const blob = await pdf(element as any).toBlob()
    const buf = new Uint8Array(await blob.arrayBuffer())
    const filename = `${lrFileBase(lr)}.pdf`
    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        // ASCII-only fallback plus the UTF-8 name, so names with any
        // non-ASCII letters still download correctly.
        'Content-Disposition': `attachment; filename="${filename.replace(/[^\x20-\x7E]/g, '')}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        'Content-Length': String(buf.length),
        'Access-Control-Expose-Headers': 'Content-Disposition',
        'Cache-Control': 'no-store',
      },
    })
  } catch (e) {
    console.error('[LR PDF] render failed', e)
    return NextResponse.json({ error: 'Could not generate the LR PDF.' }, { status: 500 })
  }
}
