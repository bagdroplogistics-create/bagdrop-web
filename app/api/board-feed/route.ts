// app/api/board-feed/route.ts
//
// PRIVATE, READ-ONLY feed of live bookings for the Bagdrop Ops Board (the
// staff board on claude.ai). It is not a page: it shows nothing in a browser
// and returns 401 to anyone without the secret token. It never writes to the
// database.
//
// What it returns (see lib/board-feed.ts — the one place that decides the
// fields): tracking id, guest name, service, route cities, pickup/delivery
// dates and slot, bags, flight number, booking status, payment status,
// indemnity bond sent/signed, picked-up/delivered flags and driver name.
// It NEVER returns customer phone, email, addresses, ID documents, amounts
// or any token.
//
// Which bookings: payment received → completed, pickup in the last 30 days
// or later (or no pickup date yet), excluding test bookings.
//
// Auth: its own token, separate from ADMIN_SECRET_KEY / STAFF_SECRET_KEY, so
// it can be rotated or switched off without touching the admin.
//   Set BOARD_FEED_TOKEN in Vercel (bagdrop-web → Settings → Environment
//   Variables, Production) to a long random string (32+ characters).
//   Call with header  Authorization: Bearer <BOARD_FEED_TOKEN>
//   or, for clients that cannot send headers,  ?token=<BOARD_FEED_TOKEN>
// If BOARD_FEED_TOKEN is unset or too short, the feed is OFF (503) — it
// never falls open. Deleting the env var switches the feed off.

import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'
import { supabaseAdmin } from '@/lib/supabase'
import { formatCustomerName } from '@/lib/constants'
import {
  BOARD_STATUSES, BOARD_BOOKING_SELECT, BOARD_BOOKING_SELECT_FALLBACK,
  toBoardItem, istDateDaysAgo,
  type BoardBookingRow, type BondRow, type BoardFeedItem,
} from '@/lib/board-feed'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

const NO_STORE = {
  'Cache-Control': 'no-store, max-age=0',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a), bb = Buffer.from(b)
  return ab.length === bb.length && timingSafeEqual(ab, bb)
}

function providedToken(req: NextRequest): string {
  const auth = req.headers.get('authorization') ?? ''
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim()
  return req.nextUrl.searchParams.get('token') ?? ''
}

export async function GET(req: NextRequest) {
  const expected = process.env.BOARD_FEED_TOKEN ?? ''
  if (expected.length < 32) {
    return NextResponse.json({ error: 'Not available' }, { status: 503, headers: NO_STORE })
  }
  const got = providedToken(req)
  if (!got || !safeEqual(got, expected)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE })
  }

  const now = new Date()
  const from = istDateDaysAgo(now, 30)

  const run = (cols: string) => supabaseAdmin
    .from('bookings')
    .select(cols)
    .in('status', BOARD_STATUSES)
    .eq('is_test', false)
    .or(`pickup_date.gte.${from},pickup_date.is.null`)
    .order('pickup_date', { ascending: true, nullsFirst: false })
    .limit(1000)

  let { data, error } = await run(BOARD_BOOKING_SELECT)
  if (error) {
    // flight_number / updated_at not present on this database — retry without them.
    const retry = await run(BOARD_BOOKING_SELECT_FALLBACK)
    data = retry.data; error = retry.error
  }
  if (error) {
    console.error('[board-feed] bookings query failed:', error.message)
    return NextResponse.json({ error: 'Temporarily unavailable' }, { status: 500, headers: NO_STORE })
  }
  const rows = (data ?? []) as unknown as BoardBookingRow[]

  // Bond sent/signed timestamps only — never the bond's token, ID numbers or documents.
  const bonds = new Map<string, BondRow>()
  const ids = rows.map(r => r.id).filter(Boolean)
  for (let i = 0; i < ids.length; i += 200) {
    const { data: b, error: bErr } = await supabaseAdmin
      .from('indemnity_bonds')
      .select('booking_id, sent_at, signed_at')
      .in('booking_id', ids.slice(i, i + 200))
    if (bErr) { console.error('[board-feed] bond lookup failed:', bErr.message); break }
    for (const r of (b ?? []) as BondRow[]) bonds.set(r.booking_id, r)
  }

  const bookings: BoardFeedItem[] = []
  for (const r of rows) {
    const item = toBoardItem(r, bonds.get(r.id), formatCustomerName)
    if (item) bookings.push(item)
  }

  return NextResponse.json(
    { generated_at: now.toISOString(), pickup_from: from, count: bookings.length, bookings },
    { headers: NO_STORE },
  )
}
