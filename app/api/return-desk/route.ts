import { NextRequest, NextResponse } from 'next/server'
import { createHash, timingSafeEqual } from 'crypto'
import { supabaseAdmin } from '@/lib/supabase'
import { RETURN_DESK_AUTH_HASH } from '@/lib/return-desk-auth'

// Shared state for the /return-desk checklist, kept as rows in the existing
// `settings` table under the `y2k_return:` prefix (no schema change).
// Clean up after the event with:
//   delete from settings where key like 'y2k_return:%';
export const dynamic = 'force-dynamic'

const PREFIX = 'y2k_return:'
const KEY_RE = /^(bags:\d{2}|bk:[A-Z0-9]{6,8}|ct:[A-Z0-9]{6,8}|so:(taj|event|bagdrop|notes)|sig:([A-Z0-9]{6,8}|so-(taj|event|bagdrop)))$/
const MAX_VALUE = 64 * 1024

function authorized(req: NextRequest): boolean {
  const k = req.headers.get('x-desk-key') ?? ''
  if (!/^[0-9a-f]{64}$/.test(k)) return false
  const got = createHash('sha256').update(k).digest()
  return timingSafeEqual(got, Buffer.from(RETURN_DESK_AUTH_HASH, 'hex'))
}

const noStore = { 'Cache-Control': 'no-store' }

export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: noStore })
  const since = req.nextUrl.searchParams.get('since')
  let q = supabaseAdmin.from('settings').select('key, value, updated_at').like('key', `${PREFIX}%`)
  if (since && !Number.isNaN(Date.parse(since))) q = q.gt('updated_at', since)
  const { data, error } = await q.order('updated_at', { ascending: true }).limit(1000)
  if (error) return NextResponse.json({ error: 'Could not read' }, { status: 500, headers: noStore })
  const rows = (data ?? []).map((r) => {
    let v: unknown = {}
    try { v = JSON.parse(r.value ?? '{}') } catch { v = {} }
    return { k: String(r.key).slice(PREFIX.length), v, t: new Date(r.updated_at).toISOString() }
  })
  return NextResponse.json({ rows }, { headers: noStore })
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: noStore })
  const body = await req.json().catch(() => null) as { k?: unknown; v?: unknown } | null
  const k = typeof body?.k === 'string' ? body.k : ''
  if (!KEY_RE.test(k) || !body?.v || typeof body.v !== 'object' || Array.isArray(body.v)) {
    return NextResponse.json({ error: 'Invalid' }, { status: 400, headers: noStore })
  }
  const value = JSON.stringify(body.v)
  if (value.length > MAX_VALUE) return NextResponse.json({ error: 'Too large' }, { status: 413, headers: noStore })
  const { error } = await supabaseAdmin
    .from('settings')
    .upsert({ key: PREFIX + k, value, updated_at: new Date().toISOString() }, { onConflict: 'key' })
  if (error) return NextResponse.json({ error: 'Could not save' }, { status: 500, headers: noStore })
  return NextResponse.json({ ok: true }, { headers: noStore })
}
