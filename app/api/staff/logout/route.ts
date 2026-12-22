// BAGDROP — records a field staff sign-out (the browser then drops the Supabase session).
import { NextRequest, NextResponse } from 'next/server'
import { lookupStaff, logStaffActivity } from '@/lib/staff-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const r = await lookupStaff(req)
  if (r.ok) await logStaffActivity(r.staff.id, 'logout', req)
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
}
