'use client'
// BAGDROP — Field task lists: today / tomorrow / pending / completed / all / one date / one location.
import { Suspense, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { staffApi } from '@/lib/staff-client'
import { useStaff } from '@/components/staff/StaffShell'
import { Search } from 'lucide-react'
import { ErrorBox, Spinner, card, fmtDate } from '@/components/staff/ui'
import TaskRow from '@/components/staff/TaskRow'
import { LABEL, JOB } from '@/lib/staff-jobs'
import type { JobPage } from '@/lib/field-ops'

const TITLE: Record<string, string> = {
  today: "Today's", tomorrow: "Tomorrow's", pending: 'Pending', completed: 'Completed', all: 'All my', date: '',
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
  const statuses = JOB[type].steps.concat([JOB[type].failed, 'rescheduled_issue'])

  const chips: { scope: string; label: string }[] = [
    { scope: 'today', label: 'Today' }, { scope: 'tomorrow', label: 'Tomorrow' },
    { scope: 'pending', label: 'Pending' }, { scope: 'completed', label: 'Done' },
  ]

  return (
    <div className="space-y-3.5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
        {scope === 'completed' && <p className="text-[13px] text-slate-500">Last 14 days</p>}
        {city && <p className="text-[13px] text-slate-500">One city only · <Link className="font-semibold text-[#FF6300]" href={qs({ city: '' })}>show all cities</Link></p>}
      </div>

      <div className="grid grid-cols-2 rounded-xl bg-slate-200 p-1">
        {(['pickup', 'delivery'] as const).map(t => (
          <Link key={t} href={qs({ type: t, page: '', status: '' })} aria-current={type === t ? 'page' : undefined}
            className={`flex h-10 items-center justify-center rounded-[9px] text-sm ${type === t ? 'bg-white font-bold text-[#0B1426] shadow-sm' : 'font-semibold text-slate-600'}`}>
            {JOB[t].plural}
          </Link>
        ))}
      </div>

      <div className="flex gap-2 overflow-x-auto">
        {chips.map(c => {
          const on = scope === c.scope
          return (
            <Link key={c.scope} href={qs({ scope: c.scope, page: '', date: '', status: '' })}
              className={`flex h-9 shrink-0 items-center rounded-full border px-4 text-[13px] font-semibold ${on ? 'border-[#0B1426] bg-[#0B1426] text-white' : 'border-slate-300 bg-white text-[#0B1426]'}`}>
              {c.label}
            </Link>
          )
        })}
      </div>

      <form onSubmit={e => { e.preventDefault(); router.push(qs({ q: q.trim(), page: '' })) }}
        className="flex h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 focus-within:border-[#FF6300]">
        <Search size={18} className="text-slate-500" aria-hidden="true" />
        <input value={q} onChange={e => setQ(e.target.value)} aria-label="Search" placeholder="Search booking ID, name or address"
          className="min-w-0 flex-1 bg-transparent text-[15px] outline-none" />
      </form>

      {(scope === 'all' || scope === 'date' || scope === 'pending') && (
        <div className="flex flex-wrap gap-2">
          <select value={status} onChange={e => router.push(qs({ status: e.target.value, page: '' }))} aria-label="Status"
            className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold">
            <option value="">All statuses</option>
            {statuses.map(s => <option key={s} value={s}>{s === 'assigned' ? 'To do' : LABEL[s]}</option>)}
          </select>
          {scope === 'date' && (
            <input type="date" value={date} aria-label="Date" onChange={e => e.target.value && router.push(qs({ date: e.target.value, page: '' }))}
              className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold" />
          )}
        </div>
      )}

      {error && <ErrorBox message={error} onRetry={load} />}
      {!data && !error && <Spinner />}
      {data && data.jobs.length === 0 && (
        <div className={`${card} p-8 text-center text-sm text-slate-600`}>No {plural.toLowerCase()} here.</div>
      )}
      {data && data.jobs.length > 0 && (
        <>
          <p className="text-xs font-semibold text-slate-500">{data.total} {data.total === 1 ? noun.toLowerCase() : plural.toLowerCase()} · earliest first</p>
          <div className="space-y-2">{data.jobs.map(j => <TaskRow key={j.id} job={j} showDate={scope !== 'today' && scope !== 'tomorrow' && scope !== 'date'} />)}</div>
          {data.pages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <Link aria-disabled={data.page <= 1} href={qs({ page: String(data.page - 1) })}
                className={`flex h-11 items-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-bold ${data.page <= 1 ? 'pointer-events-none opacity-40' : ''}`}>Previous</Link>
              <span className="text-sm text-slate-500">Page {data.page} of {data.pages}</span>
              <Link aria-disabled={data.page >= data.pages} href={qs({ page: String(data.page + 1) })}
                className={`flex h-11 items-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-bold ${data.page >= data.pages ? 'pointer-events-none opacity-40' : ''}`}>Next</Link>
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
