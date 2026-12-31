'use client'

// MGAS baggage codes — automatic workflow: a code is generated exactly 24 hours after a
// booking is confirmed (payment received), sent to the customer on WhatsApp (Indian numbers)
// or opened as a WhatsApp Web draft for staff (international numbers).
// The indemnity bond is shown for information only and never blocks a code.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2, RefreshCw, AlertTriangle, Send, CheckCircle2, Plane, Luggage } from 'lucide-react'

interface Booking { tracking_id: string; title: string | null; customer_name: string | null; customer_phone: string | null; status: string; pickup_address: string | null; pickup_date: string | null; flight_number: string | null; flight_datetime: string | null; total_bags: number | null }
interface Req {
  id: string; booking_id: string; confirmed_at: string | null; generate_at: string | null; gen_status: string; generated_at: string | null
  codes: string[]; wa_status: string; wa_method: string | null; wa_sent_at: string | null; wa_error: string | null; wa_attempts: number
  sheet_status: string; sheet_error: string | null; last_error: string | null; review_reason: string | null
  booking: Booking | null; international: boolean
  bond: { status: string | null; signed: boolean; source: string | null } | null
  draft: { phone: string; text: string } | null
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
  const [showPast, setShowPast] = useState(false)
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
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t) }, [])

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
    for (const r of rows) if (isUpcoming(r)) c[r.international ? 'intl' : 'india']++
    return c
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, now, showPast])

  // One plain status per booking: what has happened and what staff must do.
  function statusOf(r: Req): { label: string; cls: string } {
    if (needsAttention(r)) return { label: 'Needs attention', cls: 'bg-red-100 text-red-800' }
    if (r.wa_status === 'manual_sent') return { label: 'Sent manually on WhatsApp Web', cls: 'bg-emerald-100 text-emerald-800' }
    if (r.wa_status === 'sent') return { label: 'Sent automatically on WhatsApp', cls: 'bg-emerald-100 text-emerald-800' }
    if (r.wa_status === 'manual_pending') return { label: 'Code ready — please send on WhatsApp Web', cls: 'bg-amber-100 text-amber-900' }
    if (r.gen_status === 'generated') return { label: 'Code generated — sending', cls: 'bg-blue-100 text-blue-800' }
    const due = r.generate_at ? Date.parse(r.generate_at) <= now : false
    return due ? { label: 'Code due now', cls: 'bg-blue-100 text-blue-800' } : { label: `Scheduled — code in ${remaining(r.generate_at, now)}`, cls: 'bg-slate-100 text-slate-700' }
  }

  const shown = rows.filter(r => {
    if ((tab === 'intl') !== r.international) return false
    if (!isUpcoming(r)) return false
    if (q.trim()) {
      const hay = `${r.booking?.tracking_id} ${r.booking?.customer_name} ${r.booking?.customer_phone} ${r.codes.join(' ')}`.toLowerCase()
      if (!hay.includes(q.trim().toLowerCase())) return false
    }
    return true
  })

  return (
    <div className="p-4 md:p-6 max-w-6xl">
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
          <button onClick={load} className="ml-auto flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20"><RefreshCw className="w-4 h-4" /> Refresh</button>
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

      <div className="flex flex-wrap gap-2 mb-3 text-sm">
        {TABS.map(t => (
          <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 rounded-full border font-medium ${tab === t ? 'bg-orange-500 border-orange-500 text-white shadow-sm' : 'bg-white hover:bg-orange-50'}`}>
            {TAB_LABEL[t]}{tabCount[t] ? ` · ${tabCount[t]}` : ''}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3 mb-4 text-sm">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search booking ID, name, mobile, code" className="border rounded-lg px-3 py-1.5 w-72" />
        <label className="flex items-center gap-1.5 text-slate-600"><input type="checkbox" checked={showPast} onChange={e => setShowPast(e.target.checked)} /> Show past arrivals</label>
      </div>

      {loading ? <div className="py-10 text-center"><Loader2 className="w-5 h-5 animate-spin inline" /></div> : (
        <div className="space-y-2">
          {shown.length === 0 && <div className="text-sm text-slate-500 py-8 text-center">No bookings here.</div>}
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
                      ['Arrival', `${istDate(b?.pickup_date ?? null)}${flightTime(b?.flight_datetime ?? null) ? ' · ' + flightTime(b?.flight_datetime ?? null) : ''}`],
                      ['Flight', b?.flight_number ? b.flight_number.trim() : null],
                      ['Bags', String(b?.total_bags ?? '—')],
                      ['Terminal', 'Mumbai T2'],
                      ['Confirmed', ist(r.confirmed_at)],
                      ['Code due', `${ist(r.generate_at)}${r.gen_status === 'scheduled' ? ` (${remaining(r.generate_at, now)})` : ''}`],
                      ['Generated', ist(r.generated_at)],
                      ['Pickup', b?.pickup_address ?? '—'],
                    ].map(([k, v]) => (
                      <div key={k as string}>
                        <div className="text-[10px] uppercase tracking-wider text-slate-400">{k}</div>
                        <div className="text-xs font-medium text-slate-800">{v ?? <span className="text-amber-700 font-semibold">Not provided</span>}</div>
                      </div>
                    ))}
                  </div>
                  {r.review_reason && <div className="text-xs text-amber-700 mt-2">Review: {r.review_reason}</div>}
                  {(r.wa_error || r.sheet_error || r.last_error) && <div className="text-xs text-red-600 mt-2">{[r.last_error, r.wa_error && `WhatsApp: ${r.wa_error}`, r.sheet_error && `Sheet: ${r.sheet_error}`].filter(Boolean).join(' · ')}</div>}
                  {r.gen_status === 'scheduled' && (!b?.flight_number || !b?.flight_datetime) && <div className="text-xs text-amber-700 mt-2">Flight / arrival time missing — the message will say &quot;Not provided&quot;. Please ask the customer.</div>}
                </div>

                {/* Tear-off stub: the baggage codes and actions */}
                <div className="md:w-72 border-t md:border-t-0 md:border-l-2 border-dashed border-slate-300 bg-orange-50/60 p-4 flex flex-col gap-2">
                  <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-orange-700 font-semibold"><Luggage className="w-3.5 h-3.5" /> Baggage codes</div>
                  {r.codes.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">{r.codes.map(c => <span key={c} className="font-mono text-sm font-bold bg-slate-900 text-white px-2.5 py-1 rounded-lg">{c}</span>)}</div>
                  ) : (
                    <div className="text-xs text-slate-500 border border-dashed border-slate-300 rounded-lg px-3 py-2 bg-white/60">Code will be created {r.generate_at ? `on ${ist(r.generate_at)}` : 'automatically'}</div>
                  )}
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <span className={`px-2 py-0.5 rounded-full ${r.wa_status === 'failed' ? 'bg-red-100 text-red-800' : ['sent', 'manual_sent'].includes(r.wa_status) ? 'bg-emerald-100 text-emerald-800' : r.wa_status === 'manual_pending' ? 'bg-amber-100 text-amber-800' : 'bg-white text-slate-600 border'}`}>
                      WhatsApp: {r.wa_status.replace('_', ' ')}{r.wa_method ? ` (${r.wa_method})` : ''}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full ${r.sheet_status === 'filled' ? 'bg-emerald-100 text-emerald-800' : r.sheet_status === 'failed' ? 'bg-red-100 text-red-800' : 'bg-white text-slate-600 border'}`}>Sheet: {r.sheet_status}</span>
                  </div>
                  {r.wa_sent_at && <div className="text-[11px] text-slate-500">Sent {ist(r.wa_sent_at)}</div>}

                  <div className="flex flex-wrap items-center gap-2 mt-auto">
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
