// BAGDROP — Field Ops: change one staff member (admin only).
// PATCH { full_name?, phone?, is_test?, active?, reset_password? }
// Deactivating also blocks the Supabase login itself; every staff API call
// additionally re-checks `active`, so it takes effect on the next request.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { requireAdmin } from '@/lib/admin-auth'
import { tempPassword } from '@/lib/staff-password'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!requireAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { id } = await params
  const body = await req.json().catch(() => null) as {
    full_name?: string; phone?: string | null; is_test?: boolean; sees_all?: boolean; active?: boolean; reset_password?: boolean; new_password?: string
  } | null
  if (!body) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })

  const { data: staff } = await supabaseAdmin.from('staff_members').select('id, auth_user_id, active').eq('id', id).maybeSingle()
  if (!staff) return NextResponse.json({ error: 'Staff member not found' }, { status: 404 })

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (typeof body.full_name === 'string' && body.full_name.trim().length >= 2) patch.full_name = body.full_name.trim()
  if (body.phone !== undefined) patch.phone = body.phone?.trim() || null
  if (typeof body.is_test === 'boolean') patch.is_test = body.is_test
  if (typeof body.sees_all === 'boolean') patch.sees_all = body.sees_all
  if (typeof body.active === 'boolean') patch.active = body.active

  const { error } = await supabaseAdmin.from('staff_members').update(patch).eq('id', id)
  if (error) return NextResponse.json({ error: 'Could not update' }, { status: 500 })

  if (typeof body.active === 'boolean' && staff.auth_user_id) {
    const r = await supabaseAdmin.auth.admin.updateUserById(staff.auth_user_id, { ban_duration: body.active ? 'none' : '876000h' })
    if (r.error) console.error('[field-ops/staff] ban toggle failed:', r.error.message)
  }

  let temp: string | undefined
  if (body.reset_password === true && staff.auth_user_id) {
    const chosen = body.new_password?.trim() ?? ''
    if (chosen && chosen.length < 8) return NextResponse.json({ error: 'Password must be at least 8 characters.' }, { status: 400 })
    temp = chosen || tempPassword()
    const r = await supabaseAdmin.auth.admin.updateUserById(staff.auth_user_id, { password: temp })
    if (r.error) return NextResponse.json({ error: 'Could not reset the password' }, { status: 500 })
  }
  return NextResponse.json({ ok: true, ...(temp ? { temp_password: temp } : {}) }, { headers: { 'Cache-Control': 'no-store' } })
}
