import { NextRequest, NextResponse } from 'next/server'
import { requireAdminAuth } from '@/lib/admin-auth'
import { loadPickups } from '@/lib/pickups-load'
import { isIsoDate, istToday } from '@/lib/pickups'

// GET /api/admin/pickups?from=YYYY-MM-DD&to=YYYY-MM-DD
//
// Daily pickup list for the phone admin app's Pickups tab: confirmed
// bookings (payment received / admin approved through completed, no test
// bookings) whose pickup_date falls in the range, earliest first, with
// customer phone and addresses for the team, the executive (driver_name /
// driver_phone, the same fields the booking page uses), and whether the
// indemnity bond is signed. Read-only. Defaults to today in India time.
// At most 62 days per call.

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!requireAdminAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const sp = req.nextUrl.searchParams
  const from = isIsoDate(sp.get('from')) ? sp.get('from')! : istToday()
  const to = isIsoDate(sp.get('to')) ? sp.get('to')! : from
  if (to < from) return NextResponse.json({ error: '"to" is before "from"' }, { status: 400 })
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000
  if (days > 62) return NextResponse.json({ error: 'Pick at most 62 days at a time' }, { status: 400 })

  try {
    const pickups = await loadPickups(from, to)
    return NextResponse.json(
      { from, to, today: istToday(), count: pickups.length, pickups },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (e) {
    console.error('[pickups] load failed:', (e as Error).message)
    return NextResponse.json({ error: 'Could not load pickups' }, { status: 500 })
  }
}
