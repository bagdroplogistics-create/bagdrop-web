// BAGDROP — lib/mgas-auto.ts
//
// MGAS codes: generated automatically 24 hours after a booking is confirmed
// (first reaching 'payment_received'). Separate pieces, each retry-safe:
//   1. schedule  — create/refresh a request row per eligible Mumbai T2 arrival
//   2. generate  — atomically allocate one code per bag (DB function, never duplicates)
//   3. sheet     — fill the shared MGAS Google Sheet
//   4. deliver   — WhatsApp (Indian numbers, automatic) / manual draft (international)
// The indemnity bond is NOT consulted anywhere here. A failed WhatsApp or sheet
// step never creates another code. Everything is OFF unless settings.mgas_autogen='on'.
// Needs supabase/migrations/20261231_mgas_auto_generate.sql to have been run.

import { supabaseAdmin } from './supabase'
import { sendWhatsAppTemplate } from './notifications'
import { classifyEligibility, MGAS_CONFIRMED_STATUSES, customerDisplayName, istDateStr, normalizeIndianMobile, type MgasBooking } from './mgas-core'
import { MANUAL_QUEUE_NOTE, confirmationTimestamp, generateAt, planGeneration, isInternationalNumber, customerVariables, variablesForTemplate, sheetRows, type CodeBooking } from './mgas-confirm-core'
import { sheetAssign, sheetCancel } from './mgas-sheet'

const COLS = 'id, tracking_id, status, title, customer_name, customer_phone, from_city, to_city, pickup_address, pickup_date, flight_number, flight_datetime, total_bags, service_type, service_label, is_test, status_history'
type Row = MgasBooking & { status_history: unknown; to_city: string | null }
const MAX_WA_ATTEMPTS = 5

async function audit(requestId: string | null, bookingId: string | null, action: string, detail?: unknown) {
  await supabaseAdmin.from('mgas_audit').insert({ request_id: requestId, booking_id: bookingId, action, actor: 'system', detail: detail ?? null })
}

async function settings() {
  const { data } = await supabaseAdmin.from('settings').select('key, value')
    .in('key', ['mgas_autogen', 'mgas_golive_at', 'mgas_customer_template', 'mgas_code_next', 'mgas_code_max'])
  return Object.fromEntries((data ?? []).map(r => [r.key as string, (r.value as string) ?? '']))
}

function codeBooking(b: Row): CodeBooking {
  return { tracking_id: b.tracking_id, customerName: customerDisplayName(b), phone: b.customer_phone, flight_number: b.flight_number, flight_datetime: b.flight_datetime, pickup_date: b.pickup_date, total_bags: b.total_bags, to_city: b.to_city }
}

export interface AutoOutcome {
  ran: boolean; reason?: string; scheduled: number; cancelled: number; generated: number
  whatsappSent: number; manualPending: number; sheetFilled: number; errors: string[]; seriesLeft?: number | null
}

export async function runMgasAuto(now: Date = new Date()): Promise<AutoOutcome> {
  const out: AutoOutcome = { ran: false, scheduled: 0, cancelled: 0, generated: 0, whatsappSent: 0, manualPending: 0, sheetFilled: 0, errors: [] }
  const cfg = await settings()
  if (cfg.mgas_autogen !== 'on') return { ...out, reason: 'mgas_autogen is off' }
  const golive = Date.parse(cfg.mgas_golive_at ?? '')
  if (Number.isNaN(golive)) return { ...out, reason: 'mgas_golive_at not set' }
  const probe = await supabaseAdmin.from('mgas_requests').select('gen_status').limit(1)
  if (probe.error) return { ...out, reason: `migration not run (${probe.error.message})` }
  out.ran = true
  const next = Number(cfg.mgas_code_next), max = Number(cfg.mgas_code_max)
  out.seriesLeft = Number.isFinite(next) && Number.isFinite(max) && cfg.mgas_code_max ? max - next + 1 : null

  // ── 1. schedule / cancel ────────────────────────────────────────────────
  const today = istDateStr(now)
  const { data: bks, error: bErr } = await supabaseAdmin.from('bookings').select(COLS)
    .eq('is_test', false).ilike('from_city', '%mumbai%').gte('pickup_date', today).limit(2000)
  if (bErr) { out.errors.push(`bookings read failed: ${bErr.message}`); return out }
  const { data: existing } = await supabaseAdmin.from('mgas_requests').select('id, booking_id, gen_status, review_approved_at, codes')
  const byBooking = new Map((existing ?? []).map(r => [r.booking_id as string, r]))

  for (const b of (bks ?? []) as unknown as Row[]) {
    const cur = byBooking.get(b.id)
    if (cur && ['generated', 'cancelled'].includes(cur.gen_status as string)) continue
    if (b.status === 'cancelled' || b.status === 'lost') {
      if (cur) { await supabaseAdmin.from('mgas_requests').update({ gen_status: 'cancelled', updated_at: now.toISOString() }).eq('id', cur.id); await audit(cur.id, b.id, 'auto_cancelled'); out.cancelled++ }
      continue
    }
    if (!MGAS_CONFIRMED_STATUSES.includes(b.status)) continue
    const elig = classifyEligibility(b)
    const ok = elig.state === 'eligible' || (elig.state === 'review' && !!cur?.review_approved_at)
    if (!ok) continue
    const confirmed = confirmationTimestamp(b.status_history)
    if (!confirmed || Date.parse(confirmed) < golive) continue // before go-live / no timestamp: never auto
    if (cur) { if (cur.gen_status === 'legacy') { /* old date-based row: adopt */ } else continue }
    const patch = { arrival_date: b.pickup_date, confirmed_at: confirmed, generate_at: generateAt(confirmed), gen_status: 'scheduled', updated_at: now.toISOString() }
    if (cur) await supabaseAdmin.from('mgas_requests').update(patch).eq('id', cur.id)
    else {
      const { data: row, error } = await supabaseAdmin.from('mgas_requests').insert({ booking_id: b.id, request_status: 'excluded', eligibility_note: 'Automatic 24-hour workflow', ...patch }).select('id').maybeSingle()
      if (error) { out.errors.push(`${b.tracking_id}: schedule failed (${error.message})`); continue }
      await audit(row?.id ?? null, b.id, 'auto_scheduled', { confirmed_at: confirmed, generate_at: patch.generate_at })
    }
    out.scheduled++
  }

  // ── 2. generate due codes ───────────────────────────────────────────────
  const { data: due } = await supabaseAdmin.from('mgas_requests').select('id, booking_id, eligibility_note')
    .eq('gen_status', 'scheduled').lte('generate_at', now.toISOString()).order('generate_at').limit(25)
  for (const r of due ?? []) {
    const { data: bk } = await supabaseAdmin.from('bookings').select(COLS).eq('id', r.booking_id).maybeSingle()
    const b = bk as unknown as Row | null
    if (!b) continue
    const plan = planGeneration({ status: b.status, isTest: b.is_test, statusHistory: b.status_history, alreadyGenerated: false, manual: String(r.eligibility_note ?? '').startsWith(MANUAL_QUEUE_NOTE) }, now)
    if (plan.action === 'cancel') { await supabaseAdmin.from('mgas_requests').update({ gen_status: 'cancelled' }).eq('id', r.id); await audit(r.id, b.id, 'auto_cancelled'); out.cancelled++; continue }
    if (plan.action !== 'generate') continue
    const bags = Math.max(1, Math.min(100, b.total_bags ?? 0))
    if (!b.total_bags) { out.errors.push(`${b.tracking_id}: number of bags missing`); await audit(r.id, b.id, 'generate_blocked', { reason: 'bags missing' }); continue }
    const { error } = await supabaseAdmin.rpc('mgas_allocate_codes', { p_request_id: r.id, p_count: bags, p_actor: 'system' })
    if (error) { out.errors.push(`${b.tracking_id}: ${error.message}`); await supabaseAdmin.from('mgas_requests').update({ last_error: error.message }).eq('id', r.id); await audit(r.id, b.id, 'generate_failed', { error: error.message }); continue }
    out.generated++
  }

  // ── 3 + 4. sheet and delivery for every generated booking not yet finished (retries are safe) ──
  const { data: gen } = await supabaseAdmin.from('mgas_requests')
    .select('id, booking_id, codes, sheet_status, wa_status, wa_attempts, gen_status')
    .eq('gen_status', 'generated').or(`sheet_status.in.(pending,failed),wa_status.in.(not_sent,failed)`).limit(40)
  for (const r of gen ?? []) {
    const codes = (r.codes as string[]) ?? []
    const { data: bk } = await supabaseAdmin.from('bookings').select(COLS).eq('id', r.booking_id).maybeSingle()
    const b = bk as unknown as Row | null
    if (!b || codes.length === 0) continue
    const cb = codeBooking(b)

    if (r.sheet_status === 'pending' || r.sheet_status === 'failed') {
      const s = await sheetAssign(sheetRows(cb, codes, now))
      await supabaseAdmin.from('mgas_requests').update({ sheet_status: s.ok ? 'filled' : 'failed', sheet_error: s.ok ? null : (s.error ?? 'failed') }).eq('id', r.id)
      await audit(r.id, b.id, s.ok ? 'sheet_filled' : 'sheet_failed', { error: s.error })
      if (s.ok) out.sheetFilled++; else out.errors.push(`${b.tracking_id}: sheet ${s.error}`)
    }

    if (r.wa_status === 'not_sent' || r.wa_status === 'failed') {
      if (isInternationalNumber(b.customer_phone)) {
        await supabaseAdmin.from('mgas_requests').update({ wa_status: 'manual_pending', wa_method: 'manual' }).eq('id', r.id).in('wa_status', ['not_sent', 'failed'])
        await audit(r.id, b.id, 'manual_send_required'); out.manualPending++; continue
      }
      const phone = normalizeIndianMobile(b.customer_phone)
      const template = cfg.mgas_customer_template
      if (!phone || !template) { out.errors.push(`${b.tracking_id}: ${!phone ? 'invalid Indian mobile number' : 'customer template not set'}`); await supabaseAdmin.from('mgas_requests').update({ wa_status: 'failed', wa_error: !phone ? 'invalid number' : 'template not set' }).eq('id', r.id); continue }
      if ((r.wa_attempts as number) >= MAX_WA_ATTEMPTS) continue
      // Atomic claim: only one worker may send for this row.
      const { data: claim } = await supabaseAdmin.from('mgas_requests').update({ wa_status: 'sending', wa_attempts: (r.wa_attempts as number) + 1 })
        .eq('id', r.id).in('wa_status', ['not_sent', 'failed']).select('id').maybeSingle()
      if (!claim) continue
      const res = await sendWhatsAppTemplate(phone, template, variablesForTemplate(template, customerVariables(cb, codes)))
      await supabaseAdmin.from('mgas_requests').update(res.success
        ? { wa_status: 'sent', wa_method: 'automatic', wa_sent_at: now.toISOString(), wa_provider_id: res.requestId ?? null, wa_error: null }
        : { wa_status: 'failed', wa_error: res.error ?? 'send failed' }).eq('id', r.id)
      await audit(r.id, b.id, res.success ? 'whatsapp_sent' : 'whatsapp_failed', { provider: res.provider, id: res.requestId, error: res.error })
      if (res.success) out.whatsappSent++; else out.errors.push(`${b.tracking_id}: WhatsApp ${res.error}`)
    }
  }

  // ── cancelled AFTER a code was issued: mark the sheet rows Cancelled (codes are never reused) ──
  const { data: issued } = await supabaseAdmin.from('mgas_requests').select('id, booking_id, sheet_status').eq('gen_status', 'generated').eq('sheet_status', 'filled').limit(200)
  const ids = (issued ?? []).map(i => i.booking_id as string)
  if (ids.length) {
    const { data: cancelledBk } = await supabaseAdmin.from('bookings').select('id, tracking_id, status').in('id', ids).in('status', ['cancelled', 'lost'])
    for (const cb of cancelledBk ?? []) {
      const req = (issued ?? []).find(i => i.booking_id === cb.id)
      const s = await sheetCancel(cb.tracking_id as string)
      if (s.ok && req) { await supabaseAdmin.from('mgas_requests').update({ sheet_status: 'cancelled' }).eq('id', req.id); await audit(req.id, cb.id as string, 'sheet_cancelled') }
      else out.errors.push(`${cb.tracking_id}: sheet cancel ${s.error}`)
    }
  }
  return out
}
