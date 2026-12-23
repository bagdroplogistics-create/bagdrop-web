// BAGDROP — Field Ops: staff accounts (admin only).
// GET  list staff with live workload (open / done jobs) and last login.
// POST create a staff member: makes their own Supabase login + a staff_members row.
//      The temporary password is returned ONCE and never stored in readable form.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { requireAdmin } from '@/lib/admin-auth'
import { istDate, isOpen, effectiveJobStatus } from '@/lib/staff-jobs'
import { tempPassword } from '@/lib/staff-password'
import { cleanUsername, isValidUsername, usernameToEmail, emailToUsername } from '@/lib/staff-username'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function GET(req: NextRequest) {
  if (!requireAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: staff, error } = await supabaseAdmin
    .from('staff_members')
    .select('id, full_name, email, phone, active, is_test, sees_all, last_login_at, created_at')
    .order('active', { ascending: false }).order('full_name')
  if (error) return NextResponse.json({ error: 'Could not load staff' }, { status: 500 })

  const today = istDate(0)
  const since = istDate(-1)
  const load: Record<string, { pickups_open: number; pickups_today: number; pickups_done: number; deliveries_open: number; deliveries_today: number; deliveries_done: number }> = {}
  const slot = (id: string) => (load[id] ??= { pickups_open: 0, pickups_today: 0, pickups_done: 0, deliveries_open: 0, deliveries_today: 0, deliveries_done: 0 })

  const [pk, dl] = await Promise.all([
    supabaseAdmin.from('bookings').select('status, pickup_staff_id, pickup_job_status, pickup_date')
      .not('pickup_staff_id', 'is', null).gte('pickup_date', since).limit(3000),
    supabaseAdmin.from('bookings').select('status, delivery_staff_id, delivery_job_status, delivery_date')
      .not('delivery_staff_id', 'is', null).gte('delivery_date', since).limit(3000),
  ])
  for (const r of pk.data ?? []) {
    const l = slot(r.pickup_staff_id as string)
    const st = effectiveJobStatus('pickup', r.status as string | null, r.pickup_job_status as string | null)
    if (st === 'pickup_completed') { if (r.pickup_date === today) l.pickups_done++ }
    else if (isOpen('pickup', st)) l.pickups_open++
    if (r.pickup_date === today) l.pickups_today++
  }
  for (const r of dl.data ?? []) {
    const l = slot(r.delivery_staff_id as string)
    const st = effectiveJobStatus('delivery', r.status as string | null, r.delivery_job_status as string | null)
    if (st === 'delivery_completed') { if (r.delivery_date === today) l.deliveries_done++ }
    else if (isOpen('delivery', st)) l.deliveries_open++
    if (r.delivery_date === today) l.deliveries_today++
  }

  return NextResponse.json(
    { staff: (staff ?? []).map(s => ({ ...s, username: emailToUsername(s.email), workload: load[s.id] ?? slot(s.id) })) },
    { headers: NO_STORE },
  )
}

export async function POST(req: NextRequest) {
  if (!requireAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => null) as { full_name?: string; username?: string; email?: string; phone?: string; is_test?: boolean; sees_all?: boolean; password?: string } | null
  const full_name = body?.full_name?.trim() ?? ''
  const username = cleanUsername(body?.username ?? '')
  const email = usernameToEmail(username)
  const phone = body?.phone?.trim() || null
  if (full_name.length < 2) return NextResponse.json({ error: 'Enter the staff member\'s name.' }, { status: 400 })
  if (!isValidUsername(username)) return NextResponse.json({ error: 'Username: 3–30 letters/numbers (a-z, 0-9, . _ -), no spaces.' }, { status: 400 })

  // Admin may set a simple password; if left blank a random one is generated.
  const chosen = body?.password?.trim() ?? ''
  if (chosen && chosen.length < 8) return NextResponse.json({ error: 'Password must be at least 8 characters.' }, { status: 400 })
  const password = chosen || tempPassword()
  const created = await supabaseAdmin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { role: 'field_staff', full_name },
  })
  if (created.error || !created.data.user) {
    const taken = /already|registered|exists/i.test(created.error?.message ?? '')
    return NextResponse.json({ error: taken ? 'That username is already taken.' : 'Could not create the login.' }, { status: taken ? 409 : 500 })
  }

  const { data: row, error } = await supabaseAdmin.from('staff_members').insert({
    auth_user_id: created.data.user.id, full_name, email, phone, is_test: body?.is_test === true, sees_all: body?.sees_all === true, active: true,
  }).select('id').single()
  if (error || !row) {
    await supabaseAdmin.auth.admin.deleteUser(created.data.user.id)   // never leave a login without a staff record
    console.error('[field-ops/staff] insert failed:', error?.message)
    return NextResponse.json({ error: 'Could not create the staff member.' }, { status: 500 })
  }
  return NextResponse.json({ ok: true, id: row.id, username, temp_password: password }, { status: 201, headers: NO_STORE })
}
