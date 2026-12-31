// app/api/cron/mgas-auto/route.ts
//
// Poll target (cron-job.org, every 10 minutes, Authorization: Bearer CRON_SECRET) for the
// automatic MGAS workflow: code generation 24 hours after booking confirmation.
// Does nothing unless settings.mgas_autogen = 'on'. Safe to call repeatedly.

import { NextRequest, NextResponse } from 'next/server'
import { runMgasAuto } from '@/lib/mgas-auto'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const r = await runMgasAuto()
    console.log(`[Cron:mgas-auto] ran=${r.ran} scheduled=${r.scheduled} generated=${r.generated} wa=${r.whatsappSent} manual=${r.manualPending} sheet=${r.sheetFilled} errors=${r.errors.length}`)
    return NextResponse.json(r)
  } catch (e) {
    console.error('[Cron:mgas-auto] failed', e)
    return NextResponse.json({ ran: false, error: e instanceof Error ? e.message : 'failed' }, { status: 500 })
  }
}
