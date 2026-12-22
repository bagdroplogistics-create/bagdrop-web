// BAGDROP — Field staff dashboard counts (real counts from the bookings table,
// for the signed-in staff member's own jobs only).
import { NextRequest, NextResponse } from 'next/server'
import { requireStaff } from '@/lib/staff-auth'
import { loadSummary } from '@/lib/field-ops'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const a = await requireStaff(req)
  if (a.res) return a.res
  try {
    return NextResponse.json(await loadSummary(a.staff), { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    console.error('[staff/summary]', (e as Error).message)
    return NextResponse.json({ error: 'Could not load your summary' }, { status: 500 })
  }
}
