'use client'
// BAGDROP — Location-wise pickups / deliveries. Groups by the booking's own city
// (matched to the branches master). Nothing is guessed from address text.
import { Suspense, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { staffApi } from '@/lib/staff-client'
import { useStaff } from '@/components/staff/StaffShell'
import { ErrorBox, Spinner, fmtDate } from '@/components/staff/ui'
import { JOB, istDate } from '@/lib/staff-jobs'
import type { LocationRow } from '@/lib/field-ops'

function LocationsInner() {
  const { handleError } = useStaff()
  const router = useRouter()
  const sp = useSearchParams()
  const type = sp.get('type') === 'delivery' ? 'delivery' : 'pickup'
  const date = sp.get('date') || istDate(0)
  const [rows, setRows] = useState<LocationRow[] | null>(null)
  const [error, setError] = useState('')

  const to = (over: Record<string, string>) => {
    const p = new URLSearchParams({ type, date, ...over })
    return `/team-dashboard/locations?${p.toString()}`
  }

  const load = useCallback(async () => {
    try {
      const r = await staffApi<{ locations: LocationRow[] }>(`/api/staff/locations?type=${type}&date=${date}`)
      setRows(r.locations); setError('')
    } catch (e) { setError(handleError(e)) }
  }, [type, date, handleError])

  useEffect(() => { setRows(null); load() }, [load])

  const noun = JOB[type].noun
  const plural = JOB[type].plural
  const total = (rows ?? []).reduce((n, r) => n + r.total, 0)

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold text-[#0B1426]">{plural} by city</h1>
        <p className="text-sm text-gray-500">{fmtDate(date)} · {total} {total === 1 ? noun.toLowerCase() : plural.toLowerCase()}</p>
      </div>

      <div className="grid grid-cols-2 gap-2 rounded-xl bg-white p-1 shadow-sm">
        {(['pickup', 'delivery'] as const).map(t => (
          <Link key={t} href={to({ type: t })}
            className={`rounded-lg py-2.5 text-center text-sm font-bold ${type === t ? 'bg-[#0B1426] text-white' : 'text-gray-600'}`}>
            {JOB[t].plural}
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <Link href={to({ date: istDate(0) })} className={`rounded-xl px-4 py-2.5 text-sm font-bold shadow-sm ${date === istDate(0) ? 'bg-[#FF6300] text-white' : 'bg-white'}`}>Today</Link>
        <Link href={to({ date: istDate(1) })} className={`rounded-xl px-4 py-2.5 text-sm font-bold shadow-sm ${date === istDate(1) ? 'bg-[#FF6300] text-white' : 'bg-white'}`}>Tomorrow</Link>
        <input type="date" value={date} onChange={e => e.target.value && router.push(to({ date: e.target.value }))}
          className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-semibold" />
      </div>

      {error && <ErrorBox message={error} onRetry={load} />}
      {!rows && !error && <Spinner />}
      {rows && rows.length === 0 && <div className="rounded-2xl border border-[#EAEAEA] bg-white p-8 text-center text-sm text-slate-600">No {plural.toLowerCase()} on this date.</div>}

      {rows && rows.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-[#EAEAEA] bg-white">
          <div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-4 border-b border-gray-100 px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-gray-500">
            <span>City</span><span className="text-right">{plural}</span><span className="text-right">Pending</span><span className="text-right">Done</span>
          </div>
          {rows.map(r => (
            <Link key={r.key} href={`/team-dashboard/jobs?type=${type}&scope=date&date=${date}&city=${encodeURIComponent(r.key)}`}
              className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-4 border-b border-gray-50 px-4 py-4 last:border-0 active:bg-gray-50">
              <span>
                <span className="block text-base font-bold text-[#0B1426]">{r.label}</span>
                {r.branch && <span className="block text-xs text-gray-500">{r.branch}</span>}
                {r.issues > 0 && <span className="block text-xs font-semibold text-purple-700">{r.issues} with issue</span>}
              </span>
              <span className="text-right text-lg font-extrabold">{r.total}</span>
              <span className="text-right text-lg font-extrabold text-[#FF6300]">{r.pending}</span>
              <span className="text-right text-lg font-extrabold text-green-700">{r.completed}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

export default function LocationsPage() {
  return <Suspense fallback={<Spinner />}><LocationsInner /></Suspense>
}
