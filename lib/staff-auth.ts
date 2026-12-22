// BAGDROP — Field staff auth.
// Each staff member signs in with their own Supabase account. Every API call
// sends that session's access token; the server verifies it with Supabase and
// loads the matching ACTIVE staff_members row. The browser is never trusted on
// its own, and a valid Supabase login with no staff row gets nothing.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'

export interface StaffUser {
  id: string
  auth_user_id: string
  full_name: string
  phone: string | null
  email: string | null
  is_test: boolean
  sees_all: boolean
}

export type StaffLookup =
  | { ok: true; staff: StaffUser }
  | { ok: false; reason: 'no_token' | 'bad_token' | 'not_staff' | 'inactive' }

export async function lookupStaff(req: NextRequest): Promise<StaffLookup> {
  const header = req.headers.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!token) return { ok: false, reason: 'no_token' }

  const { data, error } = await supabaseAdmin.auth.getUser(token)
  if (error || !data.user) return { ok: false, reason: 'bad_token' }

  const { data: staff } = await supabaseAdmin
    .from('staff_members')
    .select('id, auth_user_id, full_name, phone, email, active, is_test, sees_all')
    .eq('auth_user_id', data.user.id)
    .maybeSingle()

  if (!staff) return { ok: false, reason: 'not_staff' }
  if (!staff.active) return { ok: false, reason: 'inactive' }
  return {
    ok: true,
    staff: {
      id: staff.id, auth_user_id: staff.auth_user_id, full_name: staff.full_name,
      phone: staff.phone ?? null, email: staff.email ?? null, is_test: !!staff.is_test, sees_all: !!staff.sees_all,
    },
  }
}

/** Convenience for the many routes that only need "who, or nobody". */
export async function getStaffFromRequest(req: NextRequest): Promise<StaffUser | null> {
  const r = await lookupStaff(req)
  return r.ok ? r.staff : null
}

/** Best-effort login/logout trail. Never throws, never blocks the request. */
export async function logStaffActivity(
  staffId: string | null, action: 'login' | 'logout' | 'denied', req: NextRequest,
): Promise<void> {
  try {
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || null
    const ua = (req.headers.get('user-agent') ?? '').slice(0, 300) || null
    await supabaseAdmin.from('staff_activity_log').insert({ staff_id: staffId, action, ip, user_agent: ua })
  } catch (e) {
    console.error('[staff] activity log failed:', (e as Error).message)
  }
}

/** Route guard: `{ staff }` when signed in, otherwise a ready-made 401/403 response. */
export async function requireStaff(
  req: NextRequest,
): Promise<{ staff: StaffUser; res?: undefined } | { staff?: undefined; res: NextResponse }> {
  const r = await lookupStaff(req)
  if (r.ok) return { staff: r.staff }
  const status = r.reason === 'not_staff' || r.reason === 'inactive' ? 403 : 401
  const error = r.reason === 'inactive' ? 'This account has been deactivated.' : 'Unauthorized'
  return { res: NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } }) }
}
