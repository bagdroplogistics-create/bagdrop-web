'use client'
// BAGDROP — Field team: Today. What do I do next? Real counts, one tap to each list.
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { staffApi } from '@/lib/staff-client'
import { useStaff } from '@/components/staff/StaffShell'
import { ErrorBox, Eyebrow, Spinner, card, fmtDate } from '@/components/staff/ui'
import JobCard from '@/components/staff/JobCard'
import TaskRow from '@/components/staff/TaskRow'
import { istNowMinutes, type StaffJob } from '@/lib/staff-jobs'
import type { Summary, JobPage } from '@/lib/field-ops'

const J = '/team-dashboard/jobs'

function greeting(): string {
  const m = istNowMinutes()
  return m < 12 * 60 ? 'Good morning' : m < 17 * 60 ? 'Good afternoon' : 'Good evening'
}

export default function TodayPage() {
  const { staff, handleError } = useStaff()
  const [sum, setSum] = useState<Summary | null>(null)
  const [open, setOpen] = useState<StaffJob[]>([])
  const [missed, setMissed] = useState<StaffJob[]>([])
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const [s, p, d, pp, pd] = await Promise.all([
        staffApi<Summary>('/api/staff/summary'),
        staffApi<JobPage>('/api/staff/jobs?type=pickup&scope=today'),
        staffApi<JobPage>('/api/staff/jobs?type=delivery&scope=today'),
        staffApi<JobPage>('/api/staff/jobs?type=pickup&scope=pending'),
        staffApi<JobPage>('/api/staff/jobs?type=delivery&scope=pending'),
      ])
      setSum(s); setError('')
      // Missed: still open from an earlier day. Newest first, so yesterday's misses lead.
      const old = [...pp.jobs, ...pd.jobs].filter(j => j.date && j.date < s.date && j.due !== 'done')
      old.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.time_minutes - b.time_minutes)
      setMissed(old)
      const list = [...p.jobs, ...d.jobs].filter(j => j.due !== 'done' && j.due !== 'issue')
      list.sort((a, b) => a.time_minutes - b.time_minutes)
      setOpen(list)
    } catch (e) { setError(handleError(e)) }
  }, [handleError])

  useEffect(() => {
    load()
    const t = setInterval(load, 60_000)
    const vis = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', vis)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis) }
  }, [load])

  if (error && !sum) return <ErrorBox message={error} onRetry={load} />
  if (!sum) return <Spinner />

  const todayTotal = sum.pickup.today_total + sum.delivery.today_total
  const todayDone = sum.pickup.today_done + sum.delivery.today_done
  const pendingOlder = Math.max(0, sum.pickup.pending + sum.delivery.pending - (todayTotal - todayDone))
  const [next, ...later] = open
  const first = staff.full_name.split(' ')[0]

  const tile = (label: string, value: ReactNode, href: string) => (
    <Link href={href} className={`${card} p-3 active:bg-slate-50`}>
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <p className="mt-1 text-[26px] font-extrabold leading-none tracking-tight">{value}</p>
    </Link>
  )

  return (
    <div className="space-y-4">
      <div>
        <p className="text-[13px] text-slate-500">{fmtDate(sum.date)}</p>
        <h1 className="text-2xl font-extrabold tracking-tight">{greeting()}, {first}</h1>
      </div>

      {error && <ErrorBox message={error} onRetry={load} />}

      <section className="grid grid-cols-3 gap-2">
        {tile('Pickups', sum.pickup.today_total, `${J}?type=pickup&scope=today`)}
        {tile('Deliveries', sum.delivery.today_total, `${J}?type=delivery&scope=today`)}
        {tile('Done', <><span className="text-green-700">{todayDone}</span><span className="text-sm font-semibold text-slate-500"> / {todayTotal}</span></>, `${J}?type=pickup&scope=completed`)}
      </section>

      {pendingOlder > 0 && (
        <section className="space-y-2 rounded-2xl border border-red-200 bg-red-50 p-3">
          <div className="flex items-baseline justify-between">
            <p className="text-sm font-extrabold text-red-800">Missed: {pendingOlder} from earlier days</p>
            <Link href={`${J}?type=${sum.pickup.pending ? 'pickup' : 'delivery'}&scope=pending`} className="text-[13px] font-semibold text-red-800 underline">See all</Link>
          </div>
          <p className="text-[13px] text-red-800">Update the bag status on each one, or tell the office.</p>
          {missed.slice(0, 5).map(j => <TaskRow key={`m-${j.job_type}-${j.id}`} job={j} showType showDate />)}
        </section>
      )}

      <section className="space-y-2">
        <Eyebrow>Next</Eyebrow>
        {next
          ? <JobCard job={next} />
          : <div className={`${card} p-6 text-center text-sm text-slate-600`}>Nothing waiting for you right now.</div>}
      </section>

      {later.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-baseline justify-between">
            <Eyebrow>Later today</Eyebrow>
            <Link href={`${J}?type=pickup&scope=today`} className="text-[13px] font-semibold text-[#FF6300]">All moves</Link>
          </div>
          {later.map(j => <TaskRow key={`${j.job_type}-${j.id}`} job={j} showType />)}
        </section>
      )}

      <section className="grid grid-cols-2 gap-2">
        <Link href={`${J}?type=pickup&scope=tomorrow`} className={`${card} flex items-center justify-between p-3 text-sm font-semibold`}>
          <span>Tomorrow&apos;s pickups</span><span className="text-lg font-extrabold">{sum.pickup.tomorrow_total}</span>
        </Link>
        <Link href={`${J}?type=delivery&scope=tomorrow`} className={`${card} flex items-center justify-between p-3 text-sm font-semibold`}>
          <span>Tomorrow&apos;s deliveries</span><span className="text-lg font-extrabold">{sum.delivery.tomorrow_total}</span>
        </Link>
      </section>
    </div>
  )
}
