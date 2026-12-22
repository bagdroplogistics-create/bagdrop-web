// BAGDROP — One field job (full detail + its history), only if it is the signed-in
// staff member's own. "Not found" and "not yours" give the identical answer so job
// ids cannot be probed.
import { NextRequest, NextResponse } from 'next/server'
import { requireStaff } from '@/lib/staff-auth'
import { loadJob, loadJobHistory } from '@/lib/field-ops'
import { nextOptions } from '@/lib/staff-jobs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireStaff(req)
  if (a.res) return a.res
  const { id } = await params
  const type = req.nextUrl.searchParams.get('type') === 'delivery' ? 'delivery' : 'pickup'
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
  try {
    const job = await loadJob(a.staff, type, id)
    if (!job) return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
    const history = await loadJobHistory(id, type)
    return NextResponse.json(
      { job, history, options: nextOptions(type, job.job_status) },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (e) {
    console.error('[staff/job]', (e as Error).message)
    return NextResponse.json({ error: 'Could not load this booking' }, { status: 500 })
  }
}
