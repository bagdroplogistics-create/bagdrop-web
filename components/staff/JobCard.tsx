'use client'
// BAGDROP — the next pickup / delivery as a large card (Today screen).
// What, where, when, how many bags, and one main button.
import Link from 'next/link'
import { Navigation, Phone } from 'lucide-react'
import { mapsUrl, telUrl, type StaffJob } from '@/lib/staff-jobs'
import { StatusBadge, DueBadge, fmtDate } from './ui'

function Stop({ label, date, time, place, first }: { label: string; date: string | null; time: string | null; place: string; first: boolean }) {
  return (
    <div className="flex gap-3">
      <div className="flex flex-col items-center pt-1">
        <span className={`h-2.5 w-2.5 rounded-full ${first ? 'bg-[#FF6300]' : 'border-2 border-[#0B1426]'}`} />
        {first && <span className="my-1 w-0.5 flex-1 bg-[#EAEAEA]" />}
      </div>
      <div className={`min-w-0 flex-1 ${first ? 'pb-3' : ''}`}>
        <p className="text-xs font-semibold text-slate-500">{label}{date ? ` · ${fmtDate(date)}` : ''}{time ? ` · ${time}` : ''}</p>
        <p className="text-[15px] font-semibold leading-snug">{place}</p>
      </div>
    </div>
  )
}

const place = (leg: StaffJob['pickup']) => leg.address ? `${leg.address}${leg.city && !leg.address.toLowerCase().includes(leg.city.toLowerCase()) ? `, ${leg.city}` : ''}` : (leg.city ?? 'Address missing')

export default function JobCard({ job }: { job: StaffJob; showDate?: boolean }) {
  const maps = mapsUrl(job.address, job.city)
  const tel = telUrl(job.customer_phone)
  const detail = `/team-dashboard/job/${job.id}?type=${job.job_type}`
  const isPickup = job.job_type === 'pickup'

  return (
    <article className="overflow-hidden rounded-2xl border border-[#EAEAEA] bg-white shadow-[0_4px_16px_rgba(8,15,30,0.06)]">
      <div className="flex items-center justify-between bg-[#0B1426] px-4 py-2.5 text-white">
        <span className="text-xs font-bold uppercase tracking-[0.1em]">{isPickup ? 'Pickup' : 'Delivery'}</span>
        <span className="flex items-center gap-2">
          {job.assignee === 'unassigned' && <span className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-bold">Not assigned</span>}
          <DueBadge due={job.due} />
        </span>
      </div>
      <div className="space-y-3.5 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-[family-name:var(--font-geist-mono)] text-[13px] text-slate-500">{job.tracking_id ?? 'No ID'}</p>
            <p className="truncate text-lg font-bold">{job.customer_name || 'Customer'}</p>
            {!(job.assignee === 'unassigned' && job.job_status === 'assigned') && <div className="mt-1"><StatusBadge status={job.job_status} /></div>}
          </div>
          <div className="shrink-0 text-right">
            <p className="text-2xl font-extrabold tracking-tight text-[#FF6300]">{job.time ?? 'No time'}</p>
            <p className="text-xs font-semibold text-slate-500">{job.bags ?? '?'} bag{job.bags === 1 ? '' : 's'}</p>
          </div>
        </div>

        <div>
          <Stop first label={isPickup ? 'Pick up from' : 'Collected from'} date={isPickup ? null : job.pickup.date} time={null} place={place(job.pickup)} />
          <Stop first={false} label="Deliver to" date={isPickup ? job.delivery.date : null} time={null} place={place(job.delivery)} />
        </div>
        {job.instructions && <p className="rounded-xl bg-amber-50 p-2.5 text-[13px] text-amber-900">Note: {job.instructions}</p>}
        {job.flags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {job.flags.map(f => <span key={f} className="rounded-md bg-red-50 px-2 py-0.5 text-xs font-bold text-red-700">{f}</span>)}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 text-[15px] font-semibold">
          {tel ? <a href={tel} className="flex h-12 items-center justify-center gap-2 rounded-xl border border-slate-300"><Phone size={18} aria-hidden="true" />Call</a>
            : <span className="flex h-12 items-center justify-center rounded-xl bg-slate-100 text-slate-400">No phone</span>}
          {maps ? <a href={maps} target="_blank" rel="noreferrer" className="flex h-12 items-center justify-center gap-2 rounded-xl border border-slate-300"><Navigation size={18} aria-hidden="true" />Navigate</a>
            : <span className="flex h-12 items-center justify-center rounded-xl bg-slate-100 text-slate-400">No address</span>}
        </div>
        <Link href={detail} className="flex h-[52px] items-center justify-center rounded-xl bg-[#FF6300] text-base font-bold text-white shadow-[0_6px_16px_rgba(255,99,0,0.3)] active:translate-y-px">
          {job.due === 'done' || job.due === 'issue' ? 'View details' : isPickup ? 'Open pickup' : 'Open delivery'}
        </Link>
      </div>
    </article>
  )
}
