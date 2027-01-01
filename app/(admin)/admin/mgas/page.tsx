'use client'

// MGAS baggage codes — automatic workflow: a code is generated exactly 24 hours after a
// booking is confirmed (payment received), sent to the customer on WhatsApp (Indian numbers)
// or opened as a WhatsApp Web draft for staff (international numbers).
// The indemnity bond is shown for information only and never blocks a code.

import { T2ArrivalTime, isT2 } from '@/components/admin/T2ArrivalTime'
import { arrivalDateIst } from '@/lib/mgas-confirm-core'
import { arrivalTimeLabel, istParts } from '@/lib/t2-arrival'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2, RefreshCw, AlertTriangle, Send, CheckCircle2, Plane, Luggage } from 'lucide-react'

interface Booking { id?: string; from_city?: string | null; service_type?: string | null; tracking_id: string; title: string | null; customer_name: string | null; customer_phone: string | null; status: string; pickup_address: string | null; pickup_date: string | null; flight_number: string | null; flight_datetime: string | null; total_bags: number | null }
interface Req {
  id: string; booking_id: string; confirmed_at: string | null; generate_at: string | null; gen_status: string; generated_at: string | null
  codes: string[]; wa_status: string; wa_method: string | null; wa_sent_at: string | null; wa_error: string | null; wa_attempts: number
  sheet_status: string; sheet_error: string | null; last_error: string | null; review_reason: string | null
  booking: Booking | null; international: boolean
  bond: { status: string | null; signed: boolean; source: string | null } | null
  draft: { phone: string; text: string } | null
  jan?: JanRow // confirmed booking that is not in the automatic queue
}
interface JanRow {
  booking: Booking & { id: string }; international: boolean; sheetCodes: string[]; bond: Req['bond']
  confirmed: boolean
  listing: { needsCode: boolean; confirmedAt: string | null; joinsQueue: boolean; reason: string }
  req: { id: string; gen_status: string; generate_at: string | null; codes: string[]; wa_status: string; wa_method: string | null; marked: boolean } | null
}
interface Cfg { autogen: boolean; next: string; max: string; left: number | null; goLive: string; template: string; sheetUrl: string }

const TABS = ['india', 'intl'] as const
type Tab = typeof TABS[number]
const TAB_LABEL: Record<Tab, string> = { india: 'Indian numbers (automatic WhatsApp)', intl: 'International numbers (send manually)' }

const ist = (d: string | null) => d ? new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }) : '—'
const istDate = (d: string | null) => d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—'
const flightTime = (d: string | null) => d ? new Date(d).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }) : null
function remaining(to: string | null, now: number) {
  if (!to) return '—'
  const ms = Date.parse(to) - now
  if (ms <= 0) return 'due now'
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000)
  return `${h}h ${m}m`
}
const BOND_LABEL = (b: Req['bond']) => !b ? 'Bond not started' : b.status === 'approved' ? 'Bond verified' : b.status === 'rejected' ? 'Bond rejected' : b.status === 'resubmission_requested' ? 'Replacement required' : b.signed ? 'Bond received – not verified' : 'Bond pending'
const BOND_STYLE = (b: Req['bond']) => b?.status === 'approved' ? 'bg-emerald-100 text-emerald-800' : (b?.status === 'rejected' || b?.status === 'resubmission_requested') ? 'bg-red-100 text-red-800' : b?.signed ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'

// Add or correct the flight arrival. The 12-hour reading beside the box makes an AM/PM slip visible before saving.
function ArrivalInput({ b, busy, onSave }: { b: Booking; busy: boolean; onSave: (date: string, time: string) => void }) {
  const saved = istParts(b.flight_datetime)
  const [open, setOpen] = useState(!saved.time)
  const [date, setDate] = useState(saved.date || b.pickup_date || '')
  const [time, setTime] = useState(saved.time)
  // After a save or refresh, go back to what is stored.
  useEffect(() => { const s = istParts(b.flight_datetime); setDate(s.date || b.pickup_date || ''); setTime(s.time); setOpen(!s.time) }, [b.flight_datetime, b.pickup_date])
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="ml-1.5 text-xs font-medium text-sky-800 underline">Edit</button>
  const reads = time ? arrivalTimeLabel(`2027-01-01T${time}:00+05:30`) : null
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1.5">
      <input type="date" aria-label="Flight arrival date" value={date} onChange={e => setDate(e.target.value)} className="rounded border px-1.5 py-1 text-xs" />
      <input type="time" aria-label="Flight arrival time (IST)" value={time} onChange={e => setTime(e.target.value)} className="rounded border px-1.5 py-1 text-xs" />
      {reads && <b className={`rounded px-1.5 py-0.5 text-xs ${reads.endsWith('AM') ? 'bg-indigo-100 text-indigo-900' : 'bg-amber-100 text-amber-900'}`}>{reads}</b>}
      <button type="button" disabled={!date || !time || busy} onClick={() => onSave(date, time)} className="rounded bg-slate-900 px-2 py-1 text-xs text-white disabled:opacity-40">Save</button>
      {saved.time && <button type="button" onClick={() => { setDate(saved.date); setTime(saved.time); setOpen(false) }} className="text-xs text-slate-500 underline">Cancel</button>}
    </span>
  )
}

export default function MgasPage() {
  const [rows, setRows] = useState<Req[]>([])
  const [cfg, setCfg] = useState<Cfg | null>(null)
  const [now, setNow] = useState(Date.now())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [missing, setMissing] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('india')
  const [q, setQ] = useState('')
  const [found, setFound] = useState<JanRow[]>([]) // search results from every booking
  const [showPast, setShowPast] = useState(false)
  const [mode, setMode] = useState<'queue' | 'january'>('queue')
  const [jan, setJan] = useState<JanRow[]>([])
  const [janInfo, setJanInfo] = useState<{ sheetOk: boolean; sheetError: string | null } | null>(null)
  const [janLoading, setJanLoading] = useState(false)
  const [hideDone, setHideDone] = useState(true)
  const [showSheet, setShowSheet] = useState(false)
  const [sheetInput, setSheetInput] = useState('')

  const key = () => (typeof window !== 'undefined' ? sessionStorage.getItem('bagdrop_admin_key') ?? '' : '')
  const load = useCallback(async () => {
    setLoading(true)
    const r = await fetch('/api/admin/mgas?view=auto', { headers: { 'x-admin-key': key() } })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) setMsg(`Load failed (${r.status})`)
    else if (j.migrationMissing) setMissing(j.error ?? 'migration missing')
    else { setRows(j.requests ?? []); setCfg(j.config); setMissing(null) }
    setNow(Date.now()); setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])
  const loadJan = useCallback(async () => {
    setJanLoading(true)
    const r = await fetch('/api/admin/mgas?view=january', { headers: { 'x-admin-key': key() } })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) setMsg(j.error ?? `Load failed (${r.status})`)
    else { setJan(j.rows ?? []); setJanInfo({ sheetOk: !!j.sheetOk, sheetError: j.sheetError ?? null }) }
    setJanLoading(false)
  }, [])
  // The main list also shows confirmed bookings that are not in the queue, so this loads in both views.
  useEffect(() => { loadJan() }, [loadJan])
  const searching = q.trim().length >= 3
  const findAll = useCallback(async (text: string) => {
    const r = await fetch(`/api/admin/mgas?view=january&q=${encodeURIComponent(text)}`, { headers: { 'x-admin-key': key() } })
    const j = await r.json().catch(() => ({}))
    return (r.ok ? j.rows ?? [] : []) as JanRow[]
  }, [])
  useEffect(() => {
    setFound([])
    if (q.trim().length < 3) return
    let live = true
    const t = setTimeout(() => findAll(q.trim()).then(x => { if (live) setFound(x) }), 400)
    return () => { live = false; clearTimeout(t) }
  }, [q, findAll])
  async function janAct(action: string, j: Pick<JanRow, 'booking'>, extra: Record<string, unknown> = {}) {
    setBusy(j.booking.id); setMsg(null)
    const r = await fetch('/api/admin/mgas', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': key() }, body: JSON.stringify({ action, booking_id: j.booking.id, ...extra }) })
    const d = await r.json().catch(() => ({}))
    setMsg(r.ok ? 'Done' : (d.error ?? 'Failed')); setBusy(null); loadJan(); load()
    if (searching) findAll(q.trim()).then(setFound)
  }
  function createNow(j: Pick<JanRow, 'booking' | 'international'>) {
    if (window.confirm(`Create the MGAS code for ${j.booking.tracking_id} now?\n${j.international ? 'A WhatsApp draft will be ready for your team to send.' : 'WhatsApp will be sent to the customer within about 10 minutes.'}`)) janAct('queue_now', j)
  }
  function markDone(j: JanRow) {
    const typed = window.prompt(`${j.booking.tracking_id}: type the MGAS codes already given to this customer (for example MG435-MG437).\nLeave empty if you are not sure of the codes, then press OK.`)
    if (typed === null) return
    janAct('mark_done', j, { codes: typed })
  }
  const janCodes = (j: JanRow) => (j.req?.codes?.length ? j.req.codes : j.sheetCodes)
  const janDone = (j: JanRow) => janCodes(j).length > 0 || j.req?.gen_status === 'generated'
  // Queue + every other confirmed Mumbai T2 arrival from January, so a booking is listed as soon as it is confirmed.
  const allRows = useMemo<Req[]>(() => {
    const have = new Set(rows.map(r => r.booking_id))
    return [...rows, ...[...jan.filter(j => j.listing.needsCode), ...found.filter(f => !jan.some(j => j.listing.needsCode && j.booking.id === f.booking.id))].filter(j => !have.has(j.booking.id)).map((j): Req => ({
      id: `b-${j.booking.id}`, booking_id: j.booking.id, confirmed_at: j.listing.confirmedAt, generate_at: null, gen_status: 'not_queued', generated_at: null,
      codes: janCodes(j), wa_status: 'not_sent', wa_method: null, wa_sent_at: null, wa_error: null, wa_attempts: 0,
      sheet_status: 'pending', sheet_error: null, last_error: null, review_reason: null,
      booking: j.booking, international: j.international, bond: j.bond, draft: null, jan: j,
    }))]
  }, [rows, jan, found])
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t) }, [])

  // Saves on the booking itself, exactly like the arrival time field in Dashboard & Bookings.
  async function saveArrival(bookingId: string, date: string, time: string) {
    setBusy(bookingId); setMsg(null)
    const r = await fetch(`/api/admin/bookings/${bookingId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'x-admin-key': key() }, body: JSON.stringify({ flight_datetime: `${date}T${time}:00+05:30` }) })
    const d = await r.json().catch(() => ({}))
    setMsg(r.ok ? 'Arrival time saved' : (d.error ?? 'Could not save the arrival time')); setBusy(null); load(); loadJan()
  }
  async function act(action: string, id: string, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return
    setBusy(id); setMsg(null)
    const r = await fetch('/api/admin/mgas', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': key() }, body: JSON.stringify({ action, id }) })
    const j = await r.json().catch(() => ({}))
    setMsg(r.ok ? 'Done' : (j.error ?? 'Failed')); setBusy(null); load()
  }
  function openDraft(r: Req) {
    if (!r.draft) return
    const w = window.open(`https://web.whatsapp.com/send?phone=${r.draft.phone}&text=${encodeURIComponent(r.draft.text)}`, '_blank', 'noopener')
    if (!w) { setMsg('Pop-up blocked. Use "Copy message" instead.'); return }
    fetch('/api/admin/mgas', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': key() }, body: JSON.stringify({ action: 'wa_draft_opened', id: r.id }) })
  }
  async function saveSheetUrl(url: string) {
    const r = await fetch('/api/admin/mgas', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': key() }, body: JSON.stringify({ action: 'set_sheet_url', url }) })
    const j = await r.json().catch(() => ({}))
    setMsg(r.ok ? 'Sheet link saved' : (j.error ?? 'Failed')); if (r.ok) { setSheetInput(''); load() }
  }
  async function copyDraft(r: Req) { if (r.draft) { await navigator.clipboard.writeText(r.draft.text); setMsg('Message copied') } }

  const needsAttention = (r: Req) => r.gen_status === 'review' || r.wa_status === 'failed' || r.sheet_status === 'failed' || !!r.last_error && r.gen_status !== 'generated'
  // Upcoming = arrival yesterday (IST) or later, unless "show past" is ticked.
  const yesterdayIst = new Date(now + 5.5 * 3600000 - 86400000).toISOString().slice(0, 10)
  const isUpcoming = (r: Req) => showPast || !r.booking?.pickup_date || r.booking.pickup_date >= yesterdayIst
  const tabCount = useMemo(() => {
    const c: Record<Tab, number> = { india: 0, intl: 0 }
    if (mode === 'january') { for (const j of jan) if (!janDone(j)) c[j.international ? 'intl' : 'india']++; return c }
    for (const r of allRows) if (isUpcoming(r)) c[r.international ? 'intl' : 'india']++
    return c
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allRows, now, showPast, mode, jan])

  // One plain status per booking: what has happened and what staff must do.
  function statusOf(r: Req): { label: string; cls: string } {
    if (r.jan) return r.codes.length ? { label: 'Code already in the sheet', cls: 'bg-emerald-100 text-emerald-800' }
      : !r.jan.confirmed ? { label: `Not confirmed — status is ${r.jan.booking.status.replace(/_/g, ' ')}`, cls: 'bg-red-100 text-red-800' }
      : r.jan.listing.joinsQueue ? { label: 'Confirmed — joining the automatic queue', cls: 'bg-blue-100 text-blue-800' }
      : { label: `Confirmed — no code yet · ${r.jan.listing.reason}`, cls: 'bg-amber-100 text-amber-900' }
    if (needsAttention(r)) return { label: 'Needs attention', cls: 'bg-red-100 text-red-800' }
    if (r.wa_status === 'manual_sent') return { label: 'Sent manually on WhatsApp Web', cls: 'bg-emerald-100 text-emerald-800' }
    if (r.wa_status === 'sent') return { label: 'Sent automatically on WhatsApp', cls: 'bg-emerald-100 text-emerald-800' }
    if (r.wa_status === 'manual_pending') return { label: 'Code ready — please send on WhatsApp Web', cls: 'bg-amber-100 text-amber-900' }
    if (r.gen_status === 'generated') return { label: 'Code generated — sending', cls: 'bg-blue-100 text-blue-800' }
    const due = r.generate_at ? Date.parse(r.generate_at) <= now : false
    return due ? { label: 'Code due now', cls: 'bg-blue-100 text-blue-800' } : { label: `Scheduled — code in ${remaining(r.generate_at, now)}`, cls: 'bg-slate-100 text-slate-700' }
  }

  const shown = [...allRows].sort((a, b) => (b.booking?.pickup_date ?? '').localeCompare(a.booking?.pickup_date ?? '') || Date.parse(b.confirmed_at ?? '') - Date.parse(a.confirmed_at ?? '') || 0).filter(r => {
    if (!searching && (tab === 'intl') !== r.international) return false
    if (!searching && !isUpcoming(r)) return false
    if (q.trim()) {
      const hay = `${r.booking?.tracking_id} ${r.booking?.customer_name} ${r.booking?.customer_phone} ${r.codes.join(' ')}`.toLowerCase()
      if (!hay.includes(q.trim().toLowerCase())) return false
    }
    return true
  })

  const janShown = [...jan, ...found.filter(f => !jan.some(j => j.booking.id === f.booking.id))].filter(j => {
    if (!searching && (tab === 'intl') !== j.international) return false
    if (!searching && hideDone && janDone(j)) return false
    if (q.trim()) {
      const hay = `${j.booking.tracking_id} ${j.booking.customer_name} ${j.booking.customer_phone} ${janCodes(j).join(' ')}`.toLowerCase()
      if (!hay.includes(q.trim().toLowerCase())) return false
    }
    return true
  })
  const janView = janLoading ? <div className="py-10 text-center"><Loader2 className="w-5 h-5 animate-spin inline" /></div> : (
    <div className="space-y-2">
      {janInfo && !janInfo.sheetOk && <div className="text-xs rounded-lg bg-amber-50 text-amber-800 px-3 py-2">The Google Sheet could not be checked ({janInfo.sheetError}), so codes found only in the sheet are not shown. Use &quot;Mark already sent&quot; for those customers.</div>}
      {janShown.length === 0 && <div className="text-sm text-slate-500 py-8 text-center">{hideDone ? 'Nothing left to do here — every booking has a code recorded.' : 'No bookings here.'}</div>}
      {janShown.map(j => {
        const b = j.booking
        const codes = janCodes(j)
        const done = janDone(j)
        const fromSheet = !j.req?.codes?.length && j.sheetCodes.length > 0
        const queued = j.req?.gen_status === 'scheduled'
        return (
          <div key={b.id} className="rounded-xl border bg-white p-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="min-w-[210px]">
              <div className="flex items-center gap-2"><span className="text-[11px] font-bold tracking-wider text-orange-600 bg-orange-50 px-2 py-0.5 rounded">{b.tracking_id}</span><span className="text-xs text-slate-500">{b.status}</span></div>
              <div className="font-semibold text-sm text-slate-900 mt-0.5">{[b.title, b.customer_name].filter(Boolean).join(' ')}</div>
              <div className="text-xs text-slate-500">{b.customer_phone}</div>
            </div>
            <div className="text-xs text-slate-700 min-w-[170px]">
              <div>Arrival <b>{istDate(arrivalDateIst(b))}</b>{!isT2(b) && flightTime(b.flight_datetime) ? ` · ${flightTime(b.flight_datetime)}` : ''}</div>
              <div className="mb-1"><T2ArrivalTime b={b} />{isT2(b) && <ArrivalInput b={b} busy={busy === b.id} onSave={(d, t) => saveArrival(b.id, d, t)} />}</div>
              <div>Flight {b.flight_number ? <b>{b.flight_number.trim()}</b> : <b className="text-amber-700">Not provided</b>} · Bags <b>{b.total_bags ?? '—'}</b></div>
            </div>
            <div className="flex-1 min-w-[200px]">
              {done ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800">{fromSheet ? 'Code found in sheet' : j.req?.marked ? 'Marked already sent' : 'Code sent'}</span>
                  {codes.map(c => <span key={c} className="font-mono text-xs font-bold bg-slate-900 text-white px-2 py-0.5 rounded">{c}</span>)}
                </div>
              ) : queued ? (
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-100 text-blue-800">In automatic queue · {Date.parse(j.req?.generate_at ?? '') > now ? `code on ${ist(j.req!.generate_at)}` : 'code within about 10 minutes'}</span>
              ) : (
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-red-100 text-red-800">No code yet</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!done && !queued && !j.confirmed && <span className="text-xs text-red-700">Not confirmed yet. Set it to Payment Received first.</span>}
              {!done && !queued && j.confirmed && (
                <>
                  <button disabled={busy === b.id} onClick={() => markDone(j)} className="text-xs px-3 py-1.5 rounded-lg border bg-white flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> Mark already sent</button>
                  <button disabled={busy === b.id} onClick={() => createNow(j)} className="text-xs px-3 py-1.5 rounded-lg bg-orange-500 text-white">Create code now</button>
                </>
              )}
              {queued && Date.parse(j.req?.generate_at ?? '') > now && <button disabled={busy === b.id} onClick={() => createNow(j)} className="text-xs px-3 py-1.5 rounded-lg bg-orange-500 text-white">Create code now</button>}
              {done && j.req?.marked && <button disabled={busy === b.id} onClick={() => { if (window.confirm('Undo "already sent" for this booking?')) janAct('undo_done', j) }} className="text-xs px-3 py-1.5 rounded-lg border bg-white">Undo</button>}
            </div>
          </div>
        )
      })}
    </div>
  )

  return (
    <div className="p-4 md:p-6 w-full">
      {/* Travel-themed hero: navy sky with an orange flight path */}
      <div className="relative overflow-hidden rounded-2xl mb-4 text-white bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 px-5 py-4">
        <div className="absolute -right-6 -top-6 w-40 h-40 rounded-full bg-orange-500/20" />
        <div className="absolute right-24 -bottom-10 w-32 h-32 rounded-full bg-orange-500/10" />
        <div className="relative flex flex-wrap items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-orange-500 flex items-center justify-center shrink-0"><Luggage className="w-6 h-6" /></div>
          <div>
            <h1 className="text-xl font-bold leading-tight text-white" style={{ color: '#ffffff' }}>MGAS Baggage Codes</h1>
            <p style={{ color: '#cbd5e1' }} className="text-xs flex items-center gap-1.5 mt-0.5"><Plane className="w-3.5 h-3.5 text-orange-400" /> Mumbai Terminal 2 arrivals · code generated exactly 24 hours after payment is received</p>
          </div>
          <button onClick={() => { load(); loadJan() }} className="ml-auto flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20"><RefreshCw className="w-4 h-4" /> Refresh</button>
        </div>
        {cfg && (
          <div className="relative flex flex-wrap items-center gap-2 mt-3 text-xs">
            <span className={`px-2.5 py-1 rounded-full font-semibold ${cfg.autogen ? 'bg-emerald-500 text-white' : 'bg-amber-400 text-slate-900'}`}>{cfg.autogen ? 'AUTOMATIC: ON' : 'AUTOMATIC: OFF — nothing is generated or sent'}</span>
            <span className="px-2.5 py-1 rounded-full bg-white/10">Next code <b className="text-orange-300">{cfg.next || '—'}</b></span>
            <span className="px-2.5 py-1 rounded-full bg-white/10">Block ends <b>{cfg.max || '—'}</b></span>
            <span className={`px-2.5 py-1 rounded-full ${cfg.left !== null && cfg.left <= 20 ? 'bg-red-500 font-bold' : 'bg-white/10'}`}>Codes left <b>{cfg.left ?? '—'}</b>{cfg.left !== null && cfg.left <= 20 ? ' — ask MGAS for the next range' : ''}</span>
            <span className="ml-auto opacity-60">Applies to bookings confirmed from {ist(cfg.goLive)}</span>
          </div>
        )}
      </div>

      {missing && <div className="rounded-lg px-4 py-2.5 mb-3 text-sm bg-red-50 text-red-800 flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> The database update for this page has not been run yet ({missing}).</div>}
      {msg && <div className="mb-3 text-sm bg-slate-100 rounded px-3 py-2">{msg}</div>}

      {cfg && (
        <div className="mb-3 rounded-lg border px-4 py-2.5 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <b>MGAS Code Sheet (Google Sheets)</b>
            {cfg.sheetUrl ? (
              <>
                <a href={cfg.sheetUrl} target="_blank" rel="noopener noreferrer" className="px-3 py-1 rounded-lg bg-emerald-600 text-white">Open sheet in new tab</a>
                <button onClick={() => setShowSheet(s => !s)} className="px-3 py-1 rounded-lg border hover:bg-slate-50">{showSheet ? 'Hide sheet' : 'Show sheet here'}</button>
                <button onClick={() => { if (window.confirm('Remove the saved sheet link?')) saveSheetUrl('') }} className="ml-auto text-xs text-slate-500 underline">Change link</button>
              </>
            ) : (
              <>
                <input value={sheetInput} onChange={e => setSheetInput(e.target.value)} placeholder="Paste the Google Sheet link here" className="border rounded-lg px-3 py-1 w-96" />
                <button onClick={() => saveSheetUrl(sheetInput)} className="px-3 py-1 rounded-lg bg-slate-900 text-white">Save link</button>
              </>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">Every code given to a customer is added to this sheet automatically. Only people with access to the sheet can see it.</p>
          {cfg.sheetUrl && showSheet && <iframe src={cfg.sheetUrl} title="MGAS Code Sheet" className="mt-2 w-full h-[480px] rounded border" />}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 mb-3 text-sm">
        <span className="text-slate-500">Show:</span>
        <button onClick={() => setMode('queue')} className={`px-3 py-1.5 rounded-lg border ${mode === 'queue' ? 'bg-slate-900 text-white' : 'bg-white hover:bg-slate-50'}`}>MGAS codes</button>
        <button onClick={() => setMode('january')} className={`px-3 py-1.5 rounded-lg border ${mode === 'january' ? 'bg-slate-900 text-white' : 'bg-white hover:bg-slate-50'}`}>All Confirmed inquiries</button>
      </div>
      <div className="flex flex-wrap gap-2 mb-3 text-sm">
        {TABS.map(t => (
          <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 rounded-full border font-medium ${tab === t ? 'bg-orange-500 border-orange-500 text-white shadow-sm' : 'bg-white hover:bg-orange-50'}`}>
            {TAB_LABEL[t]}{tabCount[t] ? ` · ${tabCount[t]}` : ''}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3 mb-4 text-sm">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search booking ID, name, mobile, code" className="border rounded-lg px-3 py-1.5 w-72" />
        {mode === 'queue'
          ? <label className="flex items-center gap-1.5 text-slate-600"><input type="checkbox" checked={showPast} onChange={e => setShowPast(e.target.checked)} /> Show past arrivals</label>
          : <label className="flex items-center gap-1.5 text-slate-600"><input type="checkbox" checked={hideDone} onChange={e => setHideDone(e.target.checked)} /> Hide bookings that already have a code</label>}
      </div>

      {mode === 'january' ? janView : loading ? <div className="py-10 text-center"><Loader2 className="w-5 h-5 animate-spin inline" /></div> : (
        <div className="space-y-2">
          {janLoading && <div className="text-xs text-slate-500 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading other confirmed bookings…</div>}
          {janInfo && !janInfo.sheetOk && shown.some(r => r.jan) && <div className="text-xs rounded-lg bg-amber-50 text-amber-800 px-3 py-2">The Google Sheet could not be checked, so &quot;no code yet&quot; may be wrong for codes written only in the sheet. Please check the sheet before creating a code.</div>}
          {shown.length === 0 && !janLoading && <div className="text-sm text-slate-500 py-8 text-center">No bookings here.</div>}
          {shown.map(r => {
            const b = r.booking
            const name = [b?.title, b?.customer_name].filter(Boolean).join(' ')
            return (
              <div key={r.id} className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden flex flex-col md:flex-row">
                {/* Boarding-pass main part: passenger, flight, arrival */}
                <div className="flex-1 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold tracking-wider text-orange-600 bg-orange-50 px-2 py-0.5 rounded">{b?.tracking_id}</span>
                    <span className="font-semibold text-slate-900">{name}</span>
                    <span className="text-xs text-slate-500">{b?.customer_phone}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${BOND_STYLE(r.bond)}`} title="Bond status does not affect the MGAS code">{BOND_LABEL(r.bond)}</span>
                  </div>
                  <div className={`inline-block text-xs font-semibold px-2.5 py-1 rounded-full mt-2 ${statusOf(r).cls}`}>{statusOf(r).label}</div>
                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2.5">
                    {[
                      ['Arrival', <span key="a">{istDate(b ? arrivalDateIst(b) : null)}<br /><T2ArrivalTime b={{ from_city: 'Mumbai T2', flight_datetime: b?.flight_datetime }} />{b && <ArrivalInput b={b} busy={busy === r.booking_id} onSave={(d, t) => saveArrival(r.booking_id, d, t)} />}</span>],
                      ['Flight', b?.flight_number ? b.flight_number.trim() : null],
                      ['Bags', String(b?.total_bags ?? '—')],
                      ['Terminal', 'Mumbai T2'],
                      ['Confirmed', ist(r.confirmed_at)],
                      ['Code due', r.jan ? '—' : `${ist(r.generate_at)}${r.gen_status === 'scheduled' ? ` (${remaining(r.generate_at, now)})` : ''}`],
                      ['Generated', ist(r.generated_at)],
                      ['Pickup', b?.pickup_address ?? '—'],
                    ].map(([k, v]) => (
                      <div key={k as string}>
                        <div className="text-[10px] uppercase tracking-wider text-slate-400">{k}</div>
                        <div className="text-xs font-medium text-slate-800">{v ?? <span className="text-amber-700 font-semibold">Not provided</span>}</div>
                      </div>
                    ))}
                  </div>
                  {r.review_reason && r.gen_status !== 'generated' && <div className="text-xs text-amber-700 mt-2">Review: {r.review_reason}</div>}
                  {(r.wa_error || r.sheet_error || r.last_error) && <div className="text-xs text-red-600 mt-2">{[r.last_error, r.wa_error && `WhatsApp: ${r.wa_error}`, r.sheet_error && `Sheet: ${r.sheet_error}`].filter(Boolean).join(' · ')}</div>}
                  {r.gen_status === 'scheduled' && (!b?.flight_number || !b?.flight_datetime) && <div className="text-xs text-amber-700 mt-2">Flight / arrival time missing — the message will say &quot;Not provided&quot;. Please ask the customer.</div>}
                </div>

                {/* Tear-off stub: the baggage codes and actions */}
                <div className="md:w-72 border-t md:border-t-0 md:border-l-2 border-dashed border-slate-300 bg-orange-50/60 p-4 flex flex-col gap-2">
                  <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-orange-700 font-semibold"><Luggage className="w-3.5 h-3.5" /> Baggage codes</div>
                  {r.codes.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">{r.codes.map(c => <span key={c} className="font-mono text-sm font-bold bg-slate-900 text-white px-2.5 py-1 rounded-lg">{c}</span>)}</div>
                  ) : (
                    <div className="text-xs text-slate-500 border border-dashed border-slate-300 rounded-lg px-3 py-2 bg-white/60">{r.jan && !r.jan.listing.joinsQueue ? 'No code yet' : <>Code will be created {r.generate_at ? `on ${ist(r.generate_at)}` : 'automatically'}</>}</div>
                  )}
                  {!r.jan && <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <span className={`px-2 py-0.5 rounded-full ${r.wa_status === 'failed' ? 'bg-red-100 text-red-800' : ['sent', 'manual_sent'].includes(r.wa_status) ? 'bg-emerald-100 text-emerald-800' : r.wa_status === 'manual_pending' ? 'bg-amber-100 text-amber-800' : 'bg-white text-slate-600 border'}`}>
                      WhatsApp: {r.wa_status.replace('_', ' ')}{r.wa_method ? ` (${r.wa_method})` : ''}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full ${r.sheet_status === 'filled' ? 'bg-emerald-100 text-emerald-800' : r.sheet_status === 'failed' ? 'bg-red-100 text-red-800' : 'bg-white text-slate-600 border'}`}>Sheet: {r.sheet_status}</span>
                  </div>}
                  {r.wa_sent_at && <div className="text-[11px] text-slate-500">Sent {ist(r.wa_sent_at)}</div>}

                  <div className="flex flex-wrap items-center gap-2 mt-auto">
                    {r.gen_status === 'scheduled' && b?.id && Date.parse(r.generate_at ?? '') > now && (
                      <button disabled={busy === r.booking_id} onClick={() => createNow({ booking: { ...b, id: r.booking_id }, international: r.international })} className="text-xs px-3 py-1.5 rounded-lg bg-orange-500 text-white">Create code now</button>
                    )}
                    {r.jan && r.codes.length === 0 && r.jan.confirmed && (
                      <>
                        <button disabled={busy === r.booking_id} onClick={() => markDone(r.jan!)} className="text-xs px-3 py-1.5 rounded-lg border bg-white flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> Mark already sent</button>
                        <button disabled={busy === r.booking_id} onClick={() => createNow(r.jan!)} className="text-xs px-3 py-1.5 rounded-lg bg-orange-500 text-white">Create code now</button>
                      </>
                    )}
                    {r.draft && r.wa_status === 'manual_pending' && (
                      <>
                        <button onClick={() => openDraft(r)} className="text-xs px-3 py-1.5 rounded-lg bg-emerald-600 text-white flex items-center gap-1"><Send className="w-3 h-3" /> Open WhatsApp draft</button>
                        <button onClick={() => copyDraft(r)} className="text-xs px-3 py-1.5 rounded-lg border bg-white">Copy message</button>
                        <button disabled={busy === r.id} onClick={() => act('wa_manual_sent', r.id, `Confirm you have sent the message to ${b?.customer_phone} in WhatsApp?`)} className="text-xs px-3 py-1.5 rounded-lg border bg-white flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> I sent it</button>
                      </>
                    )}
                    {r.wa_status === 'failed' && !r.international && (
                      <button disabled={busy === r.id} onClick={() => act('retry_delivery', r.id, 'Try sending this customer message again? The code stays the same.')} className="text-xs px-3 py-1.5 rounded-lg bg-slate-900 text-white">Retry WhatsApp</button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
