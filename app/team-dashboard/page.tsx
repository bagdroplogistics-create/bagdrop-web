'use client'
// BAGDROP — Field Team dashboard: what do I need to do today? Real counts, one tap to the list.
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { staffApi } from '@/lib/staff-client'
import { useStaff } from '@/components/staff/StaffShell'
import { ErrorBox, Spinner, fmtDate } from '@/components/staff/ui'
import JobCard from '@/components/staff/JobCard'
import type { Summary } from '@/lib/field-ops'
import type { JobPage } from '@/lib/field-ops'
import type { StaffJob } from '@/lib/staff-jobs'

const J = '/team-dashboard/jobs'

export default function DashboardPage() {
  const { staff, handleError } = useStaff()
  const [sum, setSum] = useState<Summary | null>(null)
  const [next, setNext] = useState<StaffJob | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const [s, p, d] = await Promise.all([
        staffApi<Summary>('/api/staff/summary'),
        staffApi<JobPage>('/api/staff/jobs?type=pickup&scope=today'),
        staffApi<JobPage>('/api/staff/jobs?type=delivery&scope=today'),
      ])
      setSum(s); setError('')
      const open = [...p.jobs, ...d.jobs].filter(j => j.due !== 'done' && j.due !== 'issue')
      open.sort((a, b) => a.time_minutes - b.time_minutes)
      setNext(open[0] ?? null)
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

  const cards: { label: string; value: number; sub?: string; href: string; tone: string }[] = [
    { label: "Today's Pickups", value: sum.pickup.today_total, sub: `${sum.pickup.today_done} done`, href: `${J}?type=pickup&scope=today`, tone: 'text-[#0F2040]' },
    { label: "Today's Deliveries", value: sum.delivery.today_total, sub: `${sum.delivery.today_done} done`, href: `${J}?type=delivery&scope=today`, tone: 'text-[#0F2040]' },
    { label: "Tomorrow's Pickups", value: sum.pickup.tomorrow_total, href: `${J}?type=pickup&scope=tomorrow`, tone: 'text-[#0F2040]' },
    { label: "Tomorrow's Deliveries", value: sum.delivery.tomorrow_total, href: `${J}?type=delivery&scope=tomorrow`, tone: 'text-[#0F2040]' },
    { label: 'Pending Pickups', value: sum.pickup.pending, sub: 'today and earlier', href: `${J}?type=pickup&scope=pending`, tone: sum.pickup.pending ? 'text-[#FF6300]' : 'text-[#0F2040]' },
    { label: 'Pending Deliveries', value: sum.delivery.pending, sub: 'today and earlier', href: `${J}?type=delivery&scope=pending`, tone: sum.delivery.pending ? 'text-[#FF6300]' : 'text-[#0F2040]' },
    { label: 'Completed Pickups', value: sum.pickup.completed_today, sub: 'today', href: `${J}?type=pickup&scope=date&date=${sum.date}&status=pickup_completed`, tone: 'text-green-700' },
    { label: 'Completed Deliveries', value: sum.delivery.completed_today, sub: 'today', href: `${J}?type=delivery&scope=date&date=${sum.date}&status=delivery_completed`, tone: 'text-green-700' },
  ]

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm text-gray-500">{fmtDate(sum.date)}</p>
        <h1 className="text-2xl font-extrabold text-[#0F2040]">Hello, {staff.full_name.split(' ')[0]}</h1>
      </div>

      {error && <ErrorBox message={error} onRetry={load} />}

      <section>
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-gray-500">Next up today</h2>
        {next
          ? <JobCard job={next} />
          : <div className="rounded-2xl bg-white p-5 text-center text-sm text-gray-600 shadow-sm">Nothing waiting for you right now. 🎉</div>}
      </section>

      <section className="grid grid-cols-2 gap-3">
        {cards.map(c => (
          <Link key={c.label} href={c.href} className="rounded-2xl bg-white p-4 shadow-sm active:scale-[0.98]">
            <p className="text-xs font-bold uppercase tracking-wide text-gray-500">{c.label}</p>
            <p className={`mt-1 text-4xl font-extrabold ${c.tone}`}>{c.value}</p>
            {c.sub && <p className="text-xs text-gray-500">{c.sub}</p>}
          </Link>
        ))}
      </section>
    </div>
  )
}
