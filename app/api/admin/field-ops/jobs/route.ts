// BAGDROP — Field Ops: confirmed bookings and who is assigned (admin only).
// GET /api/admin/field-ops/jobs?type=pickup|delivery&from=YYYY-MM-DD&to=YYYY-MM-DD
//     [&staff=<id>|unassigned][&q=text][&test=1]
// Only operational (admin-confirmed onward) bookings, never inquiries or quotes.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { requireAdmin } from '@/lib/admin-auth'
import { formatCustomerName } from '@/lib/constants'
import { JOB, OPERATIONAL_STATUSES, istDate, isIsoDate, toStaffJob, sortJobs, type JobType, type RawJobRow } from '@/lib/staff-jobs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!requireAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const sp = req.nextUrl.searchParams
  const type: JobType = sp.get('type') === 'delivery' ? 'delivery' : 'pickup'
  const c = JOB[type]
  const from = isIsoDate(sp.get('from')) ? sp.get('from')! : istDate(0)
  const to = isIsoDate(sp.get('to')) ? sp.get('to')! : istDate(2)
  if (to < from || (Date.parse(to) - Date.parse(from)) / 86_400_000 > 31) {
    return NextResponse.json({ error: 'Choose a range of at most 31 days.' }, { status: 400 })
  }
  const staffFilter = sp.get('staff')

  const run = async (optional: boolean) => {
    const cols = ['id', 'tracking_id', 'title', 'customer_name', 'customer_phone', 'status', 'total_bags',
      'from_city', 'to_city', 'is_test', c.dateCol, c.addrCol, c.statusCol, c.staffCol, ...(optional || type === 'pickup' ? [c.timeCol] : [])]
    let q = supabaseAdmin.from('bookings').select(cols.join(', '))
      .in('status', OPERATIONAL_STATUSES).eq('is_test', sp.get('test') === '1')
      .gte(c.dateCol, from).lte(c.dateCol, to)
      .order(c.dateCol, { ascending: true }).limit(500)
    if (staffFilter === 'unassigned') q = q.is(c.staffCol, null)
    else if (staffFilter && /^[0-9a-f-]{36}$/i.test(staffFilter)) q = q.eq(c.staffCol, staffFilter)
    return q
  }
  let res = await run(true)
  if (res.error) res = await run(false)
  if (res.error) return NextResponse.json({ error: 'Could not load jobs' }, { status: 500 })

  const rows = (res.data ?? []) as unknown as Array<RawJobRow & Record<string, unknown>>
  const ids = [...new Set(rows.map(r => r[c.staffCol] as string | null).filter((x): x is string => !!x))]
  const names = new Map<string, string>()
  if (ids.length) {
    const { data } = await supabaseAdmin.from('staff_members').select('id, full_name').in('id', ids)
    for (const s of data ?? []) names.set(s.id, s.full_name)
  }
  const needle = (sp.get('q') ?? '').trim().toLowerCase()
  const jobs = sortJobs(rows.map(r => toStaffJob(r, type, formatCustomerName))).map(j => {
    const raw = rows.find(r => r.id === j.id)!
    const sid = (raw[c.staffCol] as string | null) ?? null
    return { ...j, staff_id: sid, staff_name: sid ? names.get(sid) ?? 'Unknown' : null }
  }).filter(j => !needle || (j.tracking_id ?? '').toLowerCase().includes(needle) || j.customer_name.toLowerCase().includes(needle))

  return NextResponse.json({ type, from, to, jobs }, { headers: { 'Cache-Control': 'no-store' } })
}
