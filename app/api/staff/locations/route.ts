// BAGDROP — Location-wise view: the signed-in staff member's jobs for one date,
// grouped by the booking's own city (matched to the branches master). No guessing.
import { NextRequest, NextResponse } from 'next/server'
import { requireStaff } from '@/lib/staff-auth'
import { loadLocations } from '@/lib/field-ops'
import { istDate, isIsoDate } from '@/lib/staff-jobs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const a = await requireStaff(req)
  if (a.res) return a.res
  const sp = req.nextUrl.searchParams
  const type = sp.get('type') === 'delivery' ? 'delivery' : 'pickup'
  const date = isIsoDate(sp.get('date')) ? sp.get('date')! : istDate(0)
  try {
    const locations = await loadLocations(a.staff, type, date)
    return NextResponse.json({ type, date, locations }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    console.error('[staff/locations]', (e as Error).message)
    return NextResponse.json({ error: 'Could not load locations' }, { status: 500 })
  }
}
