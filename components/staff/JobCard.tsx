'use client'
// BAGDROP — one pickup / delivery job as a mobile card.
// Answers at a glance: what job, where, when, how many bags, status, what next.
import { useState } from 'react'
import Link from 'next/link'
import { staffApi } from '@/lib/staff-client'
import { mapsUrl, telUrl, nextOptions, LABEL, type StaffJob } from '@/lib/staff-jobs'
import { StatusBadge, DueBadge, fmtDate } from './ui'

function LegBlock({ label, leg, active, tone }: { label: string; leg: StaffJob['pickup']; active: boolean; tone: string }) {
  return (
    <div className={`rounded-xl border p-3 ${active ? 'border-[#FF6300] bg-orange-50' : 'border-gray-200 bg-gray-50'}`}>
      <div className="flex items-center justify-between">
        <span className={`text-xs font-extrabold tracking-wide ${tone}`}>{label}</span>
        <span className="text-xs font-bold text-gray-700">{leg.date ? fmtDate(leg.date) : 'Date not set'}{leg.time ? ` · ${leg.time}` : ''}</span>
      </div>
      <p className="mt-1 text-sm leading-snug text-gray-800">
        {leg.address ?? <span className="font-semibold text-red-600">Address missing</span>}
        {leg.city && <span className="font-semibold"> · {leg.city}</span>}
      </p>
    </div>
  )
}

const PROGRESS = [
  { key: 'picked_up', label: 'Picked Up' },
  { key: 'in_transit', label: 'In Transit' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
] as const
const ORDER = ['confirmed', 'indemnity_bond_sent', 'indemnity_bond_signed', 'invoice_generated', 'invoice_sent', 'pickup_scheduled', 'picked_up', 'in_transit', 'out_for_delivery', 'driver_details_shared', 'delivered', 'trip_created', 'completed']

export default function JobCard({ job, showDate = false }: { job: StaffJob; showDate?: boolean }) {
  const [bstatus, setBstatus] = useState(job.booking_status)
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const reached = ORDER.indexOf(bstatus ?? '')
  async function setProgress(key: string, label: string) {
    if (!window.confirm(`Mark this booking as "${label}"?`)) return
    setBusy(key); setErr('')
    try {
      await staffApi(`/api/staff/jobs/${job.id}/progress`, { method: 'POST', json: { status: key } })
      setBstatus(key)
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not update.') }
    finally { setBusy(null) }
  }
  const maps = mapsUrl(job.address, job.city)
  const tel = telUrl(job.customer_phone)
  const next = nextOptions(job.job_type, job.job_status).forward[0]
  const ring = job.due === 'overdue' ? 'border-red-400' : job.due === 'due_soon' ? 'border-amber-400' : job.due === 'issue' ? 'border-purple-300' : 'border-transparent'
  const detail = `/team-dashboard/job/${job.id}?type=${job.job_type}`

  return (
    <article className={`rounded-2xl border-2 bg-white p-4 shadow-sm ${ring} ${job.due === 'done' ? 'opacity-75' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-lg font-extrabold tracking-wide text-[#0F2040]">{job.tracking_id ?? 'No ID'}</p>
          <p className="mt-0.5 text-base font-semibold">{job.customer_name || 'Customer'}</p>
        </div>
        <div className="text-right">
          <p className="text-xl font-extrabold text-[#FF6300]">{job.time ?? 'No time'}</p>
          {(showDate || !job.date) && <p className="text-xs font-semibold text-gray-500">{fmtDate(job.date)}</p>}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {/* An unassigned job has no field status yet: show only UNASSIGNED, not "Assigned" too. */}
        {!(job.assignee === 'unassigned' && job.job_status === 'assigned') && <StatusBadge status={job.job_status} />}
        {job.assignee === 'unassigned' && <span className="rounded-full bg-sky-100 px-2.5 py-1 text-xs font-bold text-sky-800">UNASSIGNED</span>}
        {job.assignee === 'other' && <span className="rounded-full bg-gray-200 px-2.5 py-1 text-xs font-bold text-gray-700">SOMEONE ELSE'S</span>}
        <DueBadge due={job.due} />
        <span className="rounded-full bg-[#0F2040] px-2.5 py-1 text-xs font-bold text-white">
          {job.bags ?? '?'} bag{job.bags === 1 ? '' : 's'}
        </span>
      </div>

      <div className="mt-3 space-y-2">
        <LegBlock label="PICKUP" leg={job.pickup} active={job.job_type === 'pickup'} tone="text-blue-700" />
        <LegBlock label="DELIVERY" leg={job.delivery} active={job.job_type === 'delivery'} tone="text-green-700" />
      </div>
      {job.instructions && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">Note: {job.instructions}</p>}

      {job.flags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {job.flags.map(f => <span key={f} className="rounded-md bg-red-50 px-2 py-0.5 text-xs font-bold text-red-700">⚠ {f}</span>)}
        </div>
      )}

      {job.quote_total !== null && (
        <p className="mt-3 text-sm font-bold text-[#0F2040]">Quotation: ₹{Math.round(job.quote_total).toLocaleString('en-IN')}</p>
      )}

      <div className="mt-3 grid grid-cols-2 gap-2 text-center text-xs font-bold">
        {PROGRESS.map(p => {
          const idx = ORDER.indexOf(p.key)
          const done = reached >= idx
          const isNext = !done && reached < idx
          return (
            <button key={p.key} type="button" disabled={done || busy !== null || !isNext}
              onClick={() => setProgress(p.key, p.label)}
              className={`rounded-xl py-2.5 ${done ? 'bg-green-100 text-green-800' : 'bg-[#0F2040] text-white disabled:opacity-60'}`}>
              {busy === p.key ? 'Saving…' : done ? `✓ ${p.label}` : p.label}
            </button>
          )
        })}
      </div>
      {err && <p role="alert" className="mt-1 text-xs font-medium text-red-600">{err}</p>}

      <div className="mt-4 grid grid-cols-3 gap-2 text-center text-sm font-bold">
        {tel ? <a href={tel} className="rounded-xl bg-green-600 py-3 text-white">Call</a> : <span className="rounded-xl bg-gray-100 py-3 text-gray-400">No phone</span>}
        {maps ? <a href={maps} target="_blank" rel="noreferrer" className="rounded-xl bg-blue-600 py-3 text-white">Map</a> : <span className="rounded-xl bg-gray-100 py-3 text-gray-400">No address</span>}
        <Link href={detail} className="rounded-xl bg-[#FF6300] py-3 text-white">
          {job.due === 'done' || job.due === 'issue' ? 'Details' : next ? 'Update' : 'Details'}
        </Link>
      </div>
      {next && job.due !== 'done' && job.due !== 'issue' && (
        <p className="mt-2 text-center text-xs text-gray-500">Next: {LABEL[next]}</p>
      )}
    </article>
  )
}
