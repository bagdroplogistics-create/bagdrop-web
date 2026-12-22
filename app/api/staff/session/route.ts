// BAGDROP — Field staff session check.
// POST right after sign-in: confirms the Supabase login belongs to an ACTIVE staff
// member, records the login, and returns the staff profile. A Supabase account with
// no staff record is refused (and the browser signs it out).
// GET: same check without recording a login (used on page load).
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { lookupStaff, logStaffActivity } from '@/lib/staff-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function handle(req: NextRequest, recordLogin: boolean) {
  const r = await lookupStaff(req)
  if (!r.ok) {
    if (recordLogin && (r.reason === 'not_staff' || r.reason === 'inactive')) await logStaffActivity(null, 'denied', req)
    const status = r.reason === 'not_staff' || r.reason === 'inactive' ? 403 : 401
    const error = r.reason === 'inactive' ? 'This account has been deactivated. Contact your supervisor.'
      : r.reason === 'not_staff' ? 'This login is not set up for the field team.' : 'Unauthorized'
    return NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } })
  }
  if (recordLogin) {
    await supabaseAdmin.from('staff_members').update({ last_login_at: new Date().toISOString() }).eq('id', r.staff.id)
    await logStaffActivity(r.staff.id, 'login', req)
  }
  const { full_name, phone, email, is_test } = r.staff
  return NextResponse.json({ staff: { full_name, phone, email, is_test } }, { headers: { 'Cache-Control': 'no-store' } })
}

export const POST = (req: NextRequest) => handle(req, true)
export const GET = (req: NextRequest) => handle(req, false)
