'use client'
// BAGDROP — Field job lists: today / tomorrow / pending / completed / all / one date / one location.
import { Suspense, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { staffApi } from '@/lib/staff-client'
import { useStaff } from '@/components/staff/StaffShell'
import { ErrorBox, Spinner, fmtDate } from '@/components/staff/ui'
import JobCard from '@/components/staff/JobCard'
import { LABEL, JOB } from '@/lib/staff-jobs'
import type { JobPage } from '@/lib/field-ops'

const TITLE: Record<string, string> = {
  today: 'Today', tomorrow: 'Tomorrow', pending: 'Pending', completed: 'Completed (last 14 days)', all: 'All my assigned', date: '',
}

function JobsInner() {
  const { handleError } = useStaff()
  const router = useRouter()
  const sp = useSearchParams()
  const type = sp.get('type') === 'delivery' ? 'delivery' : 'pickup'
  const scope = sp.get('scope') ?? 'today'
  const date = sp.get('date') ?? ''
  const city = sp.get('city') ?? ''
  const status = sp.get('status') ?? ''
  const page = Number(sp.get('page') ?? 1) || 1
  const [q, setQ] = useState(sp.get('q') ?? '')
  const [data, setData] = useState<JobPage | null>(null)
  const [error, setError] = useState('')

  const qs = useCallback((over: Record<string, string>) => {
    const p = new URLSearchParams(sp.toString())
    for (const [k, v] of Object.entries(over)) { if (v) p.set(k, v); else p.delete(k) }
    return `/team-dashboard/jobs?${p.toString()}`
  }, [sp])

  const load = useCallback(async () => {
    const p = new URLSearchParams({ type, scope, page: String(page) })
    for (const [k, v] of [['date', date], ['city', city], ['status', status], ['q', sp.get('q') ?? '']]) if (v) p.set(k, v)
    try { setData(await staffApi<JobPage>(`/api/staff/jobs?${p.toString()}`)); setError('') }
    catch (e) { setError(handleError(e)) }
  }, [type, scope, page, date, city, status, sp, handleError])

  useEffect(() => {
    setData(null); load()
    const t = setInterval(load, 60_000)
    const vis = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', vis)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis) }
  }, [load])

  const noun = JOB[type].noun
  const plural = JOB[type].plural
  const title = scope === 'date' ? `${plural} · ${fmtDate(date)}` : `${TITLE[scope] ?? ''} ${plural.toLowerCase()}`.trim()
  const switcher = scope === 'all' || scope === 'completed'
  const statuses = JOB[type].steps.concat([JOB[type].failed, 'rescheduled_issue'])

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold text-[#0F2040]">{title}</h1>
        {city && <p className="text-sm text-gray-500">Location filter on · <Link className="font-semibold text-[#FF6300]" href={qs({ city: '' })}>show all locations</Link></p>}
      </div>

      {switcher && (
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-white p-1 shadow-sm">
          {(['pickup', 'delivery'] as const).map(t => (
            <Link key={t} href={qs({ type: t, page: '' })}
              className={`rounded-lg py-2.5 text-center text-sm font-bold ${type === t ? 'bg-[#0F2040] text-white' : 'text-gray-600'}`}>
              {JOB[t].plural}
            </Link>
          ))}
        </div>
      )}

      <form onSubmit={e => { e.preventDefault(); router.push(qs({ q: q.trim(), page: '' })) }} className="flex gap-2">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search booking ID, name or address"
          className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-4 py-3 text-base focus:border-[#FF6300] focus:outline-none" />
        <button className="rounded-xl bg-[#0F2040] px-5 text-sm font-bold text-white">Search</button>
      </form>

      <div className="flex flex-wrap gap-2">
        {(scope === 'all' || scope === 'date' || scope === 'pending') && (
          <select value={status} onChange={e => router.push(qs({ status: e.target.value, page: '' }))}
            className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-semibold">
            <option value="">All statuses</option>
            {statuses.map(s => <option key={s} value={s}>{LABEL[s]}</option>)}
          </select>
        )}
        {scope === 'date' && (
          <input type="date" value={date} onChange={e => e.target.value && router.push(qs({ date: e.target.value, page: '' }))}
            className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-semibold" />
        )}
      </div>

      {error && <ErrorBox message={error} onRetry={load} />}
      {!data && !error && <Spinner />}
      {data && data.jobs.length === 0 && (
        <div className="rounded-2xl bg-white p-8 text-center text-sm text-gray-600 shadow-sm">No {plural.toLowerCase()} here.</div>
      )}
      {data && (
        <>
          <p className="text-xs font-semibold text-gray-500">{data.total} job{data.total === 1 ? '' : 's'} · earliest first</p>
          <div className="space-y-3">{data.jobs.map(j => <JobCard key={j.id} job={j} showDate={scope !== 'today' && scope !== 'tomorrow' && scope !== 'date'} />)}</div>
          {data.pages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <Link aria-disabled={data.page <= 1} href={qs({ page: String(data.page - 1) })}
                className={`rounded-xl bg-white px-5 py-3 text-sm font-bold shadow-sm ${data.page <= 1 ? 'pointer-events-none opacity-40' : ''}`}>← Prev</Link>
              <span className="text-sm text-gray-500">Page {data.page} of {data.pages}</span>
              <Link aria-disabled={data.page >= data.pages} href={qs({ page: String(data.page + 1) })}
                className={`rounded-xl bg-white px-5 py-3 text-sm font-bold shadow-sm ${data.page >= data.pages ? 'pointer-events-none opacity-40' : ''}`}>Next →</Link>
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default function JobsPage() {
  return <Suspense fallback={<Spinner />}><JobsInner /></Suspense>
}
