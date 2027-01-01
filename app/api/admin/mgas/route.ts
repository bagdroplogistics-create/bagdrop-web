// app/api/admin/mgas/route.ts — admin API for the MGAS code-request workflow.
// GET  -> list requests (+ review queue) with booking info, config, recent batches.
// POST -> { action, ... }: sync | send | resend | approve_review | record_codes | verify_codes | customer_notified
// Auth: x-admin-key (admin or staff). Customer-facing sends are NOT implemented here on purpose.

import { NextRequest, NextResponse } from 'next/server'
import { requireAdminAuth, getAdminRole } from '@/lib/admin-auth'
import { supabaseAdmin } from '@/lib/supabase'
import { getMgasConfig, syncRequests, sendRequests } from '@/lib/mgas'
import { parseMgasCodes, istDateStr, customerDisplayName, mgasListing, MGAS_CONFIRMED_STATUSES, type MgasBooking } from '@/lib/mgas-core'
import { sheetList } from '@/lib/mgas-sheet'
import { MANUAL_QUEUE_NOTE, customerVariables, draftMessageText, isConfirmedStatus, isInternationalNumber } from '@/lib/mgas-confirm-core'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!requireAdminAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const sp = req.nextUrl.searchParams
  if (sp.get('view') === 'january') {
    // Every confirmed Mumbai booking arriving from January 2027 onwards, with whatever we know about its MGAS code.
    const BK = 'id, tracking_id, title, customer_name, customer_phone, status, from_city, to_city, service_type, service_label, is_test, pickup_address, pickup_date, flight_number, flight_datetime, total_bags, created_at, status_history'
    // With ?q= it finds ANY booking by name, mobile or ID, so staff can see why one is not in the confirmed list.
    const q = (sp.get('q') ?? '').replace(/[^\p{L}\p{N}+ -]/gu, '').trim()
    if (sp.has('q') && q.length < 3) return NextResponse.json({ rows: [], sheetOk: true, sheetError: null })
    const { data: bks, error } = q
      ? await supabaseAdmin.from('bookings').select(BK).or(`customer_name.ilike.%${q}%,customer_phone.ilike.%${q}%,tracking_id.ilike.%${q}%`).order('created_at', { ascending: false }).limit(20)
      : await supabaseAdmin.from('bookings').select(BK).not('is_test', 'is', true).ilike('from_city', '%mumbai%')
      .gte('pickup_date', '2027-01-01').in('status', MGAS_CONFIRMED_STATUSES).order('pickup_date', { ascending: false }).order('created_at', { ascending: false }).limit(500) // latest arrival date first
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    const ids = (bks ?? []).map(b => b.id as string)
    const { data: reqs } = ids.length ? await supabaseAdmin.from('mgas_requests').select('id, booking_id, gen_status, generate_at, codes, wa_status, wa_method, eligibility_note, review_approved_at').in('booking_id', ids) : { data: [] as Record<string, unknown>[] }
    const { data: bonds } = ids.length ? await supabaseAdmin.from('indemnity_bonds').select('booking_id, document_status, signed_at').in('booking_id', ids) : { data: [] as Record<string, unknown>[] }
    const rmap = new Map((reqs ?? []).map(r => [r.booking_id as string, r as Record<string, unknown>]))
    const bondMap = new Map((bonds ?? []).map(b => [b.booking_id as string, b as Record<string, unknown>]))
    // Sheet lookup (best effort). Sheet IDs may use a different prefix (BDL/BDA), so match on year-number.
    const key = (s: string) => (s.match(/(\d{4}-\d{3,5})\s*$/)?.[1] ?? s).trim()
    const sheet = await sheetList()
    const sheetMap = new Map<string, string[]>()
    for (const it of sheet.items ?? []) { const k = key(it.bookingId); sheetMap.set(k, [...(sheetMap.get(k) ?? []), it.code]) }
    const { data: gl } = await supabaseAdmin.from('settings').select('value').eq('key', 'mgas_golive_at').maybeSingle()
    const rows = (bks ?? []).map(({ status_history, ...b }) => {
      const r = rmap.get(b.id as string) ?? null
      const bond = bondMap.get(b.id as string)
      return {
        booking: b, international: isInternationalNumber(b.customer_phone as string),
        confirmed: isConfirmedStatus(b.status as string),
        listing: mgasListing({ ...b, status_history } as unknown as MgasBooking, gl?.value as string | undefined, !!r?.review_approved_at),
        req: r ? { id: r.id, gen_status: r.gen_status, generate_at: r.generate_at, codes: (r.codes as string[]) ?? [], wa_status: r.wa_status, wa_method: r.wa_method, marked: String(r.eligibility_note ?? '').startsWith('Marked already sent') } : null,
        sheetCodes: sheetMap.get(key(b.tracking_id as string)) ?? [],
        bond: bond ? { status: bond.document_status, signed: !!bond.signed_at, source: null } : null,
      }
    })
    return NextResponse.json({ rows, sheetOk: !!sheet.ok, sheetError: sheet.ok ? null : sheet.error ?? 'sheet check failed' })
  }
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
    case 'mark_done': case 'queue_now': case 'undo_done': {
      const bookingId = String((body as { booking_id?: string }).booking_id ?? '')
      if (!bookingId) return NextResponse.json({ error: 'booking_id required' }, { status: 400 })
      const { data: bk } = await supabaseAdmin.from('bookings').select('id, tracking_id, pickup_date, status').eq('id', bookingId).maybeSingle()
      if (!bk) return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
      const { data: cur } = await supabaseAdmin.from('mgas_requests').select('id, gen_status, codes, eligibility_note').eq('booking_id', bookingId).maybeSingle()
      const now = new Date().toISOString()
      const hasCodes = ((cur?.codes as string[] | undefined) ?? []).length > 0

      if (body.action === 'undo_done') {
        if (!cur || !String(cur.eligibility_note ?? '').startsWith('Marked already sent')) return NextResponse.json({ error: 'Only entries marked by hand can be undone' }, { status: 400 })
        await supabaseAdmin.from('mgas_requests').update({ gen_status: 'legacy', codes: [], wa_status: 'not_sent', wa_method: null, wa_sent_at: null, sheet_status: 'pending', eligibility_note: 'Undone by ' + actor, updated_at: now }).eq('id', cur.id)
        await audit(cur.id as string, bookingId, 'mark_undone')
        return NextResponse.json({ ok: true })
      }
      if (cur && (cur.gen_status === 'generated' || hasCodes)) return NextResponse.json({ error: 'This booking already has codes recorded' }, { status: 400 })

      if (body.action === 'queue_now') {
        // Put an older confirmed booking into the automatic flow: code + WhatsApp (Indian) / draft (international) + sheet.
        if (!isConfirmedStatus(bk.status as string)) return NextResponse.json({ error: `${bk.tracking_id} is not confirmed yet. Set it to Payment Received first.` }, { status: 400 })
        const patch = { eligibility_note: `${MANUAL_QUEUE_NOTE} ${actor}`, arrival_date: bk.pickup_date, confirmed_at: now, generate_at: now, gen_status: 'scheduled', updated_at: now }
        let rid = cur?.id as string | undefined
        if (cur) await supabaseAdmin.from('mgas_requests').update(patch).eq('id', cur.id)
        else { const { data: ins, error } = await supabaseAdmin.from('mgas_requests').insert({ booking_id: bookingId, request_status: 'excluded', ...patch }).select('id').maybeSingle(); if (error) return NextResponse.json({ error: error.message }, { status: 500 }); rid = ins?.id as string }
        if (rid) await audit(rid, bookingId, 'queued_now')
        return NextResponse.json({ ok: true })
      }

      // mark_done: codes were already given to the customer outside the system.
      const typed = String((body as { codes?: string }).codes ?? '').trim()
      let codes: string[] = []
      if (typed) { const p = parseMgasCodes(typed); if (p.error || !p.codes.length) return NextResponse.json({ error: p.error ?? 'Could not read the codes' }, { status: 400 }); codes = p.codes }
      const patch: Record<string, unknown> = { gen_status: 'generated', generated_at: now, generated_by: actor, wa_status: 'manual_sent', wa_method: 'manual', wa_sent_at: now, sheet_status: 'filled', arrival_date: bk.pickup_date, eligibility_note: `Marked already sent by ${actor}${body.note ? ': ' + body.note : ''}`, updated_at: now }
      if (codes.length) { patch.codes = codes; patch.codes_status = 'verified' }
      let rid = cur?.id as string | undefined
      if (cur) await supabaseAdmin.from('mgas_requests').update(patch).eq('id', cur.id)
      else { const { data: ins, error } = await supabaseAdmin.from('mgas_requests').insert({ booking_id: bookingId, request_status: 'excluded', ...patch }).select('id').maybeSingle(); if (error) return NextResponse.json({ error: error.message }, { status: 500 }); rid = ins?.id as string }
      if (rid) await audit(rid, bookingId, 'marked_already_sent', { codes })
      return NextResponse.json({ ok: true })
    }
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
