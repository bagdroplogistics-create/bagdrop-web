'use client'
// BAGDROP — one pickup / delivery job as a mobile card.
// Answers at a glance: what job, where, when, how many bags, status, what next.
import Link from 'next/link'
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

export default function JobCard({ job, showDate = false }: { job: StaffJob; showDate?: boolean }) {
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
        <StatusBadge status={job.job_status} />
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
