// BAGDROP — Field staff auth (phase 2).
// Each staff member signs in with their own Supabase account. The API
// verifies the bearer token server-side and loads the matching active
// staff_members row. The browser is never trusted on its own.
import { NextRequest } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'

export interface StaffUser {
  id: string
  full_name: string
}

export async function getStaffFromRequest(req: NextRequest): Promise<StaffUser | null> {
  const header = req.headers.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!token) return null

  const { data, error } = await supabaseAdmin.auth.getUser(token)
  if (error || !data.user) return null

  const { data: staff } = await supabaseAdmin
    .from('staff_members')
    .select('id, full_name, active')
    .eq('auth_user_id', data.user.id)
    .maybeSingle()

  if (!staff || !staff.active) return null
  return { id: staff.id, full_name: staff.full_name }
}
