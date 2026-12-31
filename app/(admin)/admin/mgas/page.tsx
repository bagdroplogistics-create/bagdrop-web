'use client'

// MGAS baggage codes — automatic workflow: a code is generated exactly 24 hours after a
// booking is confirmed (payment received), sent to the customer on WhatsApp (Indian numbers)
// or opened as a WhatsApp Web draft for staff (international numbers).
// The indemnity bond is shown for information only and never blocks a code.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2, RefreshCw, AlertTriangle, Send, CheckCircle2 } from 'lucide-react'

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

const TABS = ['scheduled', 'ready', 'generated', 'sent', 'manual', 'attention', 'all'] as const
type Tab = typeof TABS[number]
const TAB_LABEL: Record<Tab, string> = { scheduled: 'Scheduled', ready: 'Ready', generated: 'Code generated', sent: 'Sent', manual: 'Manual sending', attention: 'Needs attention', all: 'All records' }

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
  const [tab, setTab] = useState<Tab>('scheduled')
  const [q, setQ] = useState('')
  const [fNum, setFNum] = useState<'' | 'india' | 'intl'>('')
  const [fBond, setFBond] = useState('')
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
  const tabCount = useMemo(() => {
    const c: Record<Tab, number> = { scheduled: 0, ready: 0, generated: 0, sent: 0, manual: 0, attention: 0, all: rows.length }
    for (const r of rows) {
      const due = r.generate_at ? Date.parse(r.generate_at) <= now : false
      if (r.gen_status === 'scheduled') { if (due) c.ready++; else c.scheduled++ }
      if (r.gen_status === 'generated') c.generated++
      if (['sent', 'manual_sent'].includes(r.wa_status)) c.sent++
      if (r.wa_status === 'manual_pending') c.manual++
      if (needsAttention(r)) c.attention++
    }
    return c
  }, [rows, now])

  const shown = rows.filter(r => {
    const due = r.generate_at ? Date.parse(r.generate_at) <= now : false
    const inTab = tab === 'scheduled' ? r.gen_status === 'scheduled' && !due
      : tab === 'ready' ? r.gen_status === 'scheduled' && due
      : tab === 'generated' ? r.gen_status === 'generated'
      : tab === 'sent' ? ['sent', 'manual_sent'].includes(r.wa_status)
      : tab === 'manual' ? r.wa_status === 'manual_pending'
      : tab === 'attention' ? needsAttention(r) : true
    if (!inTab) return false
    if (fNum === 'india' && r.international) return false
    if (fNum === 'intl' && !r.international) return false
    if (fBond && BOND_LABEL(r.bond) !== fBond) return false
    if (q.trim()) {
      const hay = `${r.booking?.tracking_id} ${r.booking?.customer_name} ${r.booking?.customer_phone} ${r.codes.join(' ')}`.toLowerCase()
      if (!hay.includes(q.trim().toLowerCase())) return false
    }
    return true
  })

  return (
    <div className="p-4 md:p-6 max-w-6xl">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">MGAS Baggage Codes</h1>
          <p className="text-sm text-slate-500">Mumbai T2 arrivals. Each code is generated exactly 24 hours after the booking is confirmed (payment received).</p>
        </div>
        <button onClick={load} className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg border hover:bg-slate-50"><RefreshCw className="w-4 h-4" /> Refresh</button>
      </div>

      {missing && <div className="rounded-lg px-4 py-2.5 mb-3 text-sm bg-red-50 text-red-800">The database update for this page has not been run yet ({missing}).</div>}
      {cfg && (
        <div className={`rounded-lg px-4 py-2.5 mb-3 text-sm flex flex-wrap items-center gap-x-4 gap-y-1 ${cfg.autogen ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>
          <AlertTriangle className="w-4 h-4" />
          <b>{cfg.autogen ? 'AUTOMATIC: ON' : 'AUTOMATIC: OFF — nothing is generated or sent'}</b>
          <span>Next code: <b>{cfg.next || '—'}</b></span>
          <span>Block ends: <b>{cfg.max || '—'}</b></span>
          <span className={cfg.left !== null && cfg.left <= 20 ? 'font-bold text-red-700' : ''}>Codes left: <b>{cfg.left ?? '—'}</b>{cfg.left !== null && cfg.left <= 20 ? ' — ask MGAS for the next range' : ''}</span>
          <span className="ml-auto text-xs opacity-70">Template: {cfg.template || '—'} · Applies to bookings confirmed from {ist(cfg.goLive)}</span>
        </div>
      )}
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
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-1.5 rounded-lg border ${tab === t ? 'bg-slate-900 text-white' : 'hover:bg-slate-50'}`}>
            {TAB_LABEL[t]}{tabCount[t] ? ` (${tabCount[t]})` : ''}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 mb-4 text-sm">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search booking ID, name, mobile, code" className="border rounded-lg px-3 py-1.5 w-72" />
        <select value={fNum} onChange={e => setFNum(e.target.value as '' | 'india' | 'intl')} className="border rounded-lg px-2 py-1.5"><option value="">Indian + international</option><option value="india">Indian numbers</option><option value="intl">International numbers</option></select>
        <select value={fBond} onChange={e => setFBond(e.target.value)} className="border rounded-lg px-2 py-1.5">
          <option value="">All bond statuses</option>
          {['Bond not started', 'Bond pending', 'Bond received – not verified', 'Bond verified', 'Bond rejected', 'Replacement required'].map(x => <option key={x}>{x}</option>)}
        </select>
      </div>

      {loading ? <div className="py-10 text-center"><Loader2 className="w-5 h-5 animate-spin inline" /></div> : (
        <div className="space-y-2">
          {shown.length === 0 && <div className="text-sm text-slate-500 py-8 text-center">No bookings here.</div>}
          {shown.map(r => {
            const b = r.booking
            const name = [b?.title, b?.customer_name].filter(Boolean).join(' ')
            return (
              <div key={r.id} className="border rounded-lg p-3 bg-white">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-sm">{b?.tracking_id}</span>
                  <span className="text-sm text-slate-700">{name}</span>
                  <span className="text-xs text-slate-500">{b?.customer_phone} · {r.international ? 'International' : 'Indian'}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${BOND_STYLE(r.bond)}`}>{BOND_LABEL(r.bond)}</span>
                  <span className="text-xs text-slate-500 ml-auto">Bond status does not affect the MGAS code</span>
                </div>
                <div className="text-xs text-slate-600 mt-1 grid sm:grid-cols-4 gap-x-4 gap-y-0.5">
                  <span>Confirmed: <b>{ist(r.confirmed_at)}</b></span>
                  <span>Code due: <b>{ist(r.generate_at)}</b>{r.gen_status === 'scheduled' ? ` (${remaining(r.generate_at, now)})` : ''}</span>
                  <span>Generated: {ist(r.generated_at)}</span>
                  <span>Bags: <b>{b?.total_bags ?? '—'}</b></span>
                  <span>Arrival: <b>{istDate(b?.pickup_date ?? null)}</b>{flightTime(b?.flight_datetime ?? null) ? ` · ${flightTime(b?.flight_datetime ?? null)}` : ''}</span>
                  <span>Flight: {b?.flight_number || <b className="text-amber-700">Not provided</b>}</span>
                  <span>Pickup: {b?.pickup_address ?? '—'}</span>
                  <span>Status: {b?.status}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs">
                  <span className="px-2 py-0.5 rounded-full bg-slate-100">Code: {r.gen_status}</span>
                  <span className={`px-2 py-0.5 rounded-full ${r.wa_status === 'failed' ? 'bg-red-100 text-red-800' : ['sent', 'manual_sent'].includes(r.wa_status) ? 'bg-emerald-100 text-emerald-800' : r.wa_status === 'manual_pending' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100'}`}>
                    WhatsApp: {r.wa_status.replace('_', ' ')}{r.wa_method ? ` (${r.wa_method})` : ''}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full ${r.sheet_status === 'filled' ? 'bg-emerald-100 text-emerald-800' : r.sheet_status === 'failed' ? 'bg-red-100 text-red-800' : 'bg-slate-100'}`}>Sheet: {r.sheet_status}</span>
                  {r.codes.length > 0 && <span className="font-mono font-semibold">{r.codes.join(', ')}</span>}
                  {r.wa_sent_at && <span className="text-slate-500">Sent {ist(r.wa_sent_at)}</span>}
                </div>
                {r.review_reason && <div className="text-xs text-amber-700 mt-1">Review: {r.review_reason}</div>}
                {(r.wa_error || r.sheet_error || r.last_error) && <div className="text-xs text-red-600 mt-1">{[r.last_error, r.wa_error && `WhatsApp: ${r.wa_error}`, r.sheet_error && `Sheet: ${r.sheet_error}`].filter(Boolean).join(' · ')}</div>}
                {r.gen_status === 'scheduled' && (!b?.flight_number || !b?.flight_datetime) && <div className="text-xs text-amber-700 mt-1">Flight / arrival time missing — the message will say &quot;Not provided&quot;. Please ask the customer.</div>}

                <div className="flex flex-wrap items-center gap-2 mt-2">
                  {r.draft && r.wa_status === 'manual_pending' && (
                    <>
                      <button onClick={() => openDraft(r)} className="text-xs px-2.5 py-1 rounded bg-emerald-600 text-white flex items-center gap-1"><Send className="w-3 h-3" /> Open WhatsApp draft</button>
                      <button onClick={() => copyDraft(r)} className="text-xs px-2.5 py-1 rounded border">Copy message</button>
                      <button disabled={busy === r.id} onClick={() => act('wa_manual_sent', r.id, `Confirm you have sent the message to ${b?.customer_phone} in WhatsApp?`)} className="text-xs px-2.5 py-1 rounded border flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> I sent it</button>
                    </>
                  )}
                  {r.wa_status === 'failed' && !r.international && (
                    <button disabled={busy === r.id} onClick={() => act('retry_delivery', r.id, 'Try sending this customer message again? The code stays the same.')} className="text-xs px-2.5 py-1 rounded bg-slate-900 text-white">Retry WhatsApp</button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
