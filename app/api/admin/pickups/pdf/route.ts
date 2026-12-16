import { NextRequest, NextResponse } from 'next/server'
import React from 'react'
import { pdf } from '@react-pdf/renderer'
import { requireAdminAuth } from '@/lib/admin-auth'
import { loadPickups } from '@/lib/pickups-load'
import { isIsoDate, istToday } from '@/lib/pickups'
import PickupListPDF from '@/components/admin/PickupListPDF'

// GET /api/admin/pickups/pdf?date=YYYY-MM-DD — one day's pickup list as a
// PDF, for the phone admin app's Share / Download buttons. Same list as
// GET /api/admin/pickups. Read-only. Defaults to today in India time.

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!requireAdminAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const d = req.nextUrl.searchParams.get('date')
  const date = isIsoDate(d) ? d : istToday()

  try {
    const pickups = await loadPickups(date, date)
    const generatedAt = new Date().toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
    }) + ' IST'
    const element = React.createElement(PickupListPDF, { date, pickups, generatedAt })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const blob = await pdf(element as any).toBlob()
    const buf = new Uint8Array(await blob.arrayBuffer())
    const filename = `Bagdrop_Pickups_${date}.pdf`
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
    console.error('[pickups PDF] failed', e)
    return NextResponse.json({ error: 'Could not make the pickup list PDF.' }, { status: 500 })
  }
}
