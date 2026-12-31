// app/api/admin/mgas/route.ts — admin API for the MGAS code-request workflow.
// GET  -> list requests (+ review queue) with booking info, config, recent batches.
// POST -> { action, ... }: sync | send | resend | approve_review | record_codes | verify_codes | customer_notified
// Auth: x-admin-key (admin or staff). Customer-facing sends are NOT implemented here on purpose.

import { NextRequest, NextResponse } from 'next/server'
import { requireAdminAuth, getAdminRole } from '@/lib/admin-auth'
import { supabaseAdmin } from '@/lib/supabase'
import { getMgasConfig, syncRequests, sendRequests } from '@/lib/mgas'
import { parseMgasCodes, istDateStr, customerDisplayName } from '@/lib/mgas-core'
import { customerVariables, draftMessageText, isInternationalNumber } from '@/lib/mgas-confirm-core'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!requireAdminAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const sp = req.nextUrl.searchParams
  if (sp.get('view') === 'auto') {
    const { data: rows, error } = await supabaseAdmin.from('mgas_requests').select('*').neq('gen_status', 'legacy').order('generate_at', { ascending: true }).limit(500)
    if (error) return NextResponse.json({ migrationMissing: true, error: error.message })
    const ids = (rows ?? []).map(r => r.booking_id as string)
    const BK = 'id, tracking_id, title, customer_name, customer_phone, status, from_city, to_city, pickup_address, pickup_date, flight_number, flight_datetime, total_bags'
    const { data: bks } = ids.length ? await supabaseAdmin.from('bookings').select(BK).in('id', ids) : { data: [] as Record<string, unknown>[] }
    const bmap = new Map((bks ?? []).map(b => [b.id as string, b as Record<string, unknown>]))
    const { data: bonds } = ids.length ? await supabaseAdmin.from('indemnity_bonds').select('booking_id, document_status, signed_at, received_source').in('booking_id', ids) : { data: [] as Record<string, unknown>[] }
    const bondMap = new Map((bonds ?? []).map(b => [b.booking_id as string, b as Record<string, unknown>]))
    const { data: st } = await supabaseAdmin.from('settings').select('key, value').in('key', ['mgas_autogen', 'mgas_code_next', 'mgas_code_max', 'mgas_golive_at', 'mgas_customer_template', 'mgas_sheet_url'])
    const cfgA = Object.fromEntries((st ?? []).map(x => [x.key as string, (x.value as string) ?? '']))
    const out = (rows ?? []).map(r => {
      const b = bmap.get(r.booking_id as string) ?? null
      const codes = (r.codes as string[]) ?? []
      let draft: { phone: string; text: string } | null = null
      if (b && codes.length && isInternationalNumber(b.customer_phone as string)) {
        const v = customerVariables({ tracking_id: b.tracking_id as string, customerName: customerDisplayName({ title: b.title as string | null, customer_name: b.customer_name as string | null }), phone: b.customer_phone as string | null, flight_number: b.flight_number as string | null, flight_datetime: b.flight_datetime as string | null, pickup_date: b.pickup_date as string | null, total_bags: b.total_bags as number | null, to_city: b.to_city as string | null }, codes)
        draft = { phone: String(b.customer_phone).replace(/\D/g, ''), text: draftMessageText(v) }
      }
      const bond = bondMap.get(r.booking_id as string)
      return { ...r, booking: b, international: b ? isInternationalNumber(b.customer_phone as string) : false, bond: bond ? { status: bond.document_status, signed: !!bond.signed_at, source: bond.received_source ?? null } : null, draft }
    })
    const next = Number(cfgA.mgas_code_next), max = Number(cfgA.mgas_code_max)
    return NextResponse.json({
      now: new Date().toISOString(), requests: out,
      config: { autogen: cfgA.mgas_autogen === 'on', next: cfgA.mgas_code_next, max: cfgA.mgas_code_max, left: Number.isFinite(next) && Number.isFinite(max) && cfgA.mgas_code_max ? max - next + 1 : null, goLive: cfgA.mgas_golive_at, template: cfgA.mgas_customer_template, sheetUrl: cfgA.mgas_sheet_url || '' },
    })
  }
  if (sp.get('sync') === '1') { try { await syncRequests() } catch (e) { return NextResponse.json({ error: String(e) }, { status: 500 }) } }
  const { data: rows } = await supabaseAdmin.from('mgas_requests').select('*').order('arrival_date', { ascending: true }).limit(500)
  const ids = (rows ?? []).map(r => r.booking_id)
  const { data: bks } = ids.length
    ? await supabaseAdmin.from('bookings').select('id, tracking_id, title, customer_name, customer_phone, status, pickup_address, pickup_date, flight_number, total_bags').in('id', ids)
    : { data: [] as Record<string, unknown>[] }
  const bmap = new Map((bks ?? []).map(b => [b.id as string, b]))
  const { data: batches } = await supabaseAdmin.from('mgas_batches').select('id, trigger, mode, recipient, status, booking_count, message_text, error, created_at, sent_at').order('created_at', { ascending: false }).limit(20)
  const cfg = await getMgasConfig()
  return NextResponse.json({
    today: istDateStr(), config: { mode: cfg.mode, recipientSet: !!cfg.recipient, testNumberSet: !!cfg.testNumber, template: cfg.template },
    requests: (rows ?? []).map(r => ({ ...r, booking: bmap.get(r.booking_id) ?? null })), batches: batches ?? [],
  })
}

export async function POST(req: NextRequest) {
  if (!requireAdminAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const actor = getAdminRole(req) ?? 'admin'
  const body = await req.json().catch(() => ({})) as { action?: string; ids?: string[]; id?: string; codes?: string; note?: string }
  const ids = Array.isArray(body.ids) ? body.ids.filter(x => typeof x === 'string') : body.id ? [body.id] : []
  const audit = (rid: string, bid: string | null, action: string, detail?: unknown) =>
    supabaseAdmin.from('mgas_audit').insert({ request_id: rid, booking_id: bid, action, actor, detail: detail ?? null })

  switch (body.action) {
    case 'set_sheet_url': {
      // Link to the shared MGAS Google Sheet (a viewing link, not a secret). Only Google Sheets links are accepted.
      const url = String((body as { url?: string }).url ?? '').trim()
      if (url && !/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]+/.test(url)) return NextResponse.json({ error: 'Please paste the Google Sheet link (starts with https://docs.google.com/spreadsheets/d/...)' }, { status: 400 })
      const { error } = await supabaseAdmin.from('settings').upsert({ key: 'mgas_sheet_url', value: url }, { onConflict: 'key' })
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ ok: true })
    }
    case 'sync': return NextResponse.json({ ok: true, ...(await syncRequests()) })
    case 'send': case 'resend': {
      if (!ids.length) return NextResponse.json({ error: 'ids required' }, { status: 400 })
      return NextResponse.json({ ok: true, ...(await sendRequests(ids, body.action === 'resend' ? 'resend' : 'manual', actor)) })
    }
    case 'approve_review': {
      if (!ids.length) return NextResponse.json({ error: 'ids required' }, { status: 400 })
      const now = new Date().toISOString()
      await supabaseAdmin.from('mgas_requests').update({ review_approved_by: actor, review_approved_at: now, updated_at: now }).in('id', ids).in('request_status', ['needs_review', 'late_review'])
      for (const id of ids) await audit(id, null, 'review_approved')
      return NextResponse.json({ ok: true, ...(await syncRequests()) })
    }
    case 'record_codes': {
      if (!body.id) return NextResponse.json({ error: 'id required' }, { status: 400 })
      const p = parseMgasCodes(body.codes ?? '')
      if (p.error || !p.codes.length) return NextResponse.json({ error: p.error ?? 'No codes' }, { status: 400 })
      const { data: r } = await supabaseAdmin.from('mgas_requests').select('booking_id, total:booking_id').eq('id', body.id).maybeSingle()
      const { data: b } = await supabaseAdmin.from('bookings').select('total_bags').eq('id', r?.booking_id ?? '').maybeSingle()
      const warn = b?.total_bags && b.total_bags !== p.count ? `Entered ${p.count} code(s) but booking has ${b.total_bags} bag(s)` : null
      await supabaseAdmin.from('mgas_requests').update({ codes: p.codes, codes_status: 'received', codes_note: body.note ?? null, codes_received_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', body.id)
      await audit(body.id, r?.booking_id ?? null, 'codes_recorded', { codes: p.codes, warn })
      return NextResponse.json({ ok: true, codes: p.codes, warning: warn })
    }
    case 'verify_codes': {
      if (!body.id) return NextResponse.json({ error: 'id required' }, { status: 400 })
      const now = new Date().toISOString()
      await supabaseAdmin.from('mgas_requests').update({ codes_status: 'verified', codes_verified_by: actor, codes_verified_at: now, updated_at: now }).eq('id', body.id).eq('codes_status', 'received')
      await audit(body.id, null, 'codes_verified')
      return NextResponse.json({ ok: true })
    }
    case 'customer_notified': { // manual bookkeeping only — nothing is sent to the customer from here
      if (!body.id) return NextResponse.json({ error: 'id required' }, { status: 400 })
      const now = new Date().toISOString()
      await supabaseAdmin.from('mgas_requests').update({ codes_status: 'customer_notified', customer_notified_at: now, updated_at: now }).eq('id', body.id).eq('codes_status', 'verified')
      await audit(body.id, null, 'customer_marked_notified')
      return NextResponse.json({ ok: true })
    }
    case 'wa_manual_sent': { // staff confirms they sent the international message by hand
      if (!body.id) return NextResponse.json({ error: 'id required' }, { status: 400 })
      const now = new Date().toISOString()
      await supabaseAdmin.from('mgas_requests').update({ wa_status: 'manual_sent', wa_method: 'manual', wa_sent_at: now, updated_at: now }).eq('id', body.id).in('wa_status', ['manual_pending', 'not_sent', 'failed'])
      await audit(body.id, null, 'manual_send_recorded')
      return NextResponse.json({ ok: true })
    }
    case 'wa_draft_opened': { // only a log entry; does NOT mark anything as sent
      if (!body.id) return NextResponse.json({ error: 'id required' }, { status: 400 })
      await audit(body.id, null, 'whatsapp_draft_opened')
      return NextResponse.json({ ok: true })
    }
    case 'retry_delivery': { // WhatsApp failed: allow the 10-minute job to try again. Never creates a new code.
      if (!body.id) return NextResponse.json({ error: 'id required' }, { status: 400 })
      await supabaseAdmin.from('mgas_requests').update({ wa_status: 'not_sent', wa_attempts: 0, wa_error: null, sheet_status: 'pending', updated_at: new Date().toISOString() }).eq('id', body.id).eq('gen_status', 'generated').in('wa_status', ['failed'])
      await audit(body.id, null, 'delivery_retry_requested')
      return NextResponse.json({ ok: true })
    }
    default: return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  }
}
