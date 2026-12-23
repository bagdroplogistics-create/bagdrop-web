'use client'
// BAGDROP — one pickup / delivery as a compact list row: time, ID, name, area, status.
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import type { StaffJob } from '@/lib/staff-jobs'
import { StatusBadge, DueBadge, fmtDate } from './ui'

export default function TaskRow({ job, showDate = false, showType = false }: { job: StaffJob; showDate?: boolean; showType?: boolean }) {
  const late = job.due === 'overdue'
  const isPickup = job.job_type === 'pickup'
  const area = job.city ?? job.address ?? 'Address missing'
  return (
    <Link href={`/team-dashboard/job/${job.id}?type=${job.job_type}`}
      className={`flex items-center gap-3 rounded-2xl border border-[#EAEAEA] bg-white px-3.5 py-3 active:bg-slate-50 ${job.due === 'done' ? 'opacity-70' : ''}`}>
      <span className="w-[68px] shrink-0">
        <span className={`block text-[17px] font-extrabold leading-tight tracking-tight ${late ? 'text-red-600' : 'text-[#0B1426]'}`}>{job.time ?? 'No time'}</span>
        {(showDate || !job.date) && <span className="block text-[11px] font-semibold text-slate-500">{fmtDate(job.date)}</span>}
        <span className="block text-xs text-slate-500">{job.bags ?? '?'} bag{job.bags === 1 ? '' : 's'}</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-[family-name:var(--font-geist-mono)] text-xs text-slate-500">{job.tracking_id ?? 'No ID'}</span>
        <span className="truncate text-[15px] font-semibold">{job.customer_name || 'Customer'}</span>
        <span className="truncate text-[13px] text-slate-500">
          {showType && <b className={`font-bold ${isPickup ? 'text-[#C2410C]' : 'text-green-700'}`}>{isPickup ? 'Pickup' : 'Delivery'} · </b>}{area}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        {job.assignee === 'unassigned' && job.job_status === 'assigned'
          ? <span className="rounded-full bg-sky-100 px-2.5 py-1 text-xs font-bold text-sky-800">Not assigned</span>
          : <StatusBadge status={job.job_status} />}
        <DueBadge due={job.due} />
      </span>
      <ChevronRight size={18} className="shrink-0 text-slate-400" aria-hidden="true" />
    </Link>
  )
}
