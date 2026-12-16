import { NextRequest, NextResponse } from 'next/server'
import React from 'react'
import { pdf } from '@react-pdf/renderer'
import { supabaseAdmin } from '@/lib/supabase'
import { getBranchAccess, canAccessBranch } from '@/lib/branch-auth'
import GCLabelsPDF, { setGcLabelFontBase } from '@/components/admin/GCLabelsPDF'
import { gcLabelProps } from '@/lib/gc-labels'

// GET /api/admin/lrs/[id]/labels-pdf — the GC bag labels for one LR (one A4
// label per bag) as real PDF bytes.
//
// Added for the phone admin app's LR screen, same reason as .../pdf: the
// website builds these labels in the browser with @react-pdf/renderer, which
// React Native can't do. Renders the same GCLabelsPDF through the same
// gcLabelProps() mapping as the website's Download / Print buttons. Read-only.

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

  // Same extra field GET /api/admin/lrs/[id] adds: the booking's current drop
  // address, so the DELIVER TO line uses the fullest address available.
  let bookingDropAddress: string | null = null
  if (lr.booking_id) {
    const { data: bk } = await supabaseAdmin.from('bookings').select('drop_address').eq('id', lr.booking_id).maybeSingle()
    bookingDropAddress = (bk?.drop_address as string | null) ?? null
  }

  setGcLabelFontBase(`${req.nextUrl.origin}/fonts/`)
  try {
    const element = React.createElement(GCLabelsPDF, gcLabelProps({ ...lr, booking_drop_address: bookingDropAddress }))
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const blob = await pdf(element as any).toBlob()
    const buf = new Uint8Array(await blob.arrayBuffer())
    const filename = `Bagdrop_Bag_Labels_${String(lr.lr_number).replace(/[^A-Za-z0-9_-]/g, '')}.pdf`
    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': String(buf.length),
        'Access-Control-Expose-Headers': 'Content-Disposition',
        'Cache-Control': 'no-store',
      },
    })
  } catch (e) {
    console.error('[GC labels PDF] render failed', e)
    return NextResponse.json({ error: 'Could not generate the bag labels PDF.' }, { status: 500 })
  }
}
