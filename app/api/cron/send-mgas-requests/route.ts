// app/api/cron/send-mgas-requests/route.ts
//
// RETIRED (2026-12-31). This was the daily 10:00 AM IST scheduler that sent the
// MGAS code request 2 calendar days before a Mumbai T2 arrival.
//
// Founder decision: the date-based trigger is replaced by a workflow based on the
// booking-confirmation timestamp + 24 hours (built separately). To make sure the
// old trigger can never fire again — even if the external cron-job.org task is
// still running — this endpoint now does nothing. It sends nothing, creates
// nothing and changes no records.
//
// Kept (not deleted) so existing cron-job.org calls get a clean 200 instead of a
// 404 error, and so the history in mgas_requests / mgas_batches / mgas_audit and
// the manual admin actions (lib/mgas.ts) are untouched.
//
// Set MGAS_LEGACY_CRON=on ONLY to deliberately re-enable the old behaviour.

import { NextRequest, NextResponse } from 'next/server'
import { runDailyMgas } from '@/lib/mgas'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (process.env.MGAS_LEGACY_CRON !== 'on') {
    return NextResponse.json({ ran: false, retired: true, reason: 'Date-based MGAS automation retired; replaced by the 24-hour booking-confirmation workflow.' })
  }
  const istHour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23' }).format(new Date()))
  if (istHour < 10) return NextResponse.json({ ran: false, reason: 'before 10:00 AM IST' })
  try {
    const r = await runDailyMgas()
    console.log(`[Cron:send-mgas-requests] LEGACY mode=${r.outcome.mode} due=${r.due.length} batches=${r.outcome.batches} errors=${r.outcome.errors.length}`)
    return NextResponse.json({ ran: true, ...r })
  } catch (e) {
    console.error('[Cron:send-mgas-requests] failed', e)
    return NextResponse.json({ ran: false, error: e instanceof Error ? e.message : 'failed' }, { status: 500 })
  }
}
