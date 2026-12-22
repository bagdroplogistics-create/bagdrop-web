// BAGDROP — Field staff job list.
// GET /api/staff/jobs?type=pickup|delivery&scope=today|tomorrow|pending|completed|all|date
//     [&date=YYYY-MM-DD][&city=<key>][&status=<job status>][&q=<text>][&page=1]
// Always limited, in SQL, to jobs assigned to the signed-in staff member.
import { NextRequest, NextResponse } from 'next/server'
import { requireStaff } from '@/lib/staff-auth'
import { loadJobs, SCOPES, type Scope } from '@/lib/field-ops'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const a = await requireStaff(req)
  if (a.res) return a.res
  const sp = req.nextUrl.searchParams
  const type = sp.get('type') === 'delivery' ? 'delivery' : 'pickup'
  const scopeParam = sp.get('scope') as Scope | null
  const scope: Scope = scopeParam && SCOPES.includes(scopeParam) ? scopeParam : 'today'
  try {
    const out = await loadJobs(a.staff, {
      type, scope,
      date: sp.get('date'), city: sp.get('city'), status: sp.get('status'), q: sp.get('q'),
      page: Number(sp.get('page') ?? 1) || 1,
    })
    return NextResponse.json({ type, scope, ...out }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    console.error('[staff/jobs]', (e as Error).message)
    return NextResponse.json({ error: 'Could not load your pickups and deliveries' }, { status: 500 })
  }
}
